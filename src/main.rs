mod mail;
mod model;
use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier, password_hash::SaltString};
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Path, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use mail::Config;
use model::{MODES, State as Plant, now};
use rusqlite::Connection;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs,
    sync::{Arc, Mutex},
    time::Duration,
};
use tower_http::{services::ServeDir, set_header::SetResponseHeaderLayer};
use uuid::Uuid;

type Shared = Arc<App>;
type ErrResp = (StatusCode, &'static str);
type Resp = Result<Response, ErrResp>;
struct App {
    db: Mutex<Connection>,
    auth: Mutex<Auth>,
    config: Config,
    passwords: [String; 2],
}
#[derive(Default)]
struct Auth {
    sessions: HashMap<String, (bool, i64)>,
    tries: Vec<i64>,
}
const DB_ERROR: ErrResp = (
    StatusCode::INTERNAL_SERVER_ERROR,
    "Cannot access the local database.",
);
const DENIED: ErrResp = (StatusCode::UNAUTHORIZED, "Sign in with a valid account.");
fn invalid(msg: &'static str) -> ErrResp {
    (StatusCode::BAD_REQUEST, msg)
}
fn token(h: &HeaderMap) -> &str {
    h.get(header::COOKIE)
        .and_then(|x| x.to_str().ok())
        .unwrap_or("")
        .split(';')
        .find_map(|s| s.trim().strip_prefix("iqmrs="))
        .unwrap_or("")
}
fn check(h: &HeaderMap) -> Result<(), ErrResp> {
    if h.get("x-iqmrs").is_some_and(|v| v == "1") {
        Ok(())
    } else {
        Err((StatusCode::FORBIDDEN, "Invalid request."))
    }
}
impl App {
    fn role(&self, h: &HeaderMap) -> Result<bool, ErrResp> {
        check(h)?;
        let mut auth = self.auth.lock().unwrap();
        auth.sessions.retain(|_, v| v.1 > now());
        auth.sessions.get(token(h)).map(|s| s.0).ok_or(DENIED)
    }
    fn update<R>(
        &self,
        f: impl FnOnce(&mut Plant) -> Result<(R, bool), ErrResp>,
    ) -> Result<R, ErrResp> {
        let mut db = self.db.lock().unwrap();
        let tx = db.transaction().map_err(|_| DB_ERROR)?;
        let raw: String = tx
            .query_row("SELECT data FROM plant WHERE id=1", [], |r| r.get(0))
            .map_err(|_| DB_ERROR)?;
        let mut plant: Plant = serde_json::from_str(&raw).map_err(|_| DB_ERROR)?;
        let (result, modified) = f(&mut plant)?;
        if modified {
            tx.execute(
                "UPDATE plant SET data=? WHERE id=1",
                [serde_json::to_string(&plant).unwrap()],
            )
            .map_err(|_| DB_ERROR)?;
        }
        tx.commit().map_err(|_| DB_ERROR)?;
        Ok(result)
    }
}
async fn login(State(app): State<Shared>, h: HeaderMap, Json(v): Json<Value>) -> Resp {
    check(&h)?;
    {
        let mut auth = app.auth.lock().unwrap();
        auth.tries.retain(|t| *t > now() - 60);
        if auth.tries.len() >= 12 {
            return Err((StatusCode::TOO_MANY_REQUESTS, "Try again in a minute."));
        }
        auth.tries.push(now());
    }
    let admin = v["role"] == "admin";
    let pass = v["password"].as_str().unwrap_or("").to_owned();
    let hash = app.passwords[admin as usize].clone();
    if !tokio::task::spawn_blocking(move || {
        Argon2::default()
            .verify_password(pass.as_bytes(), &PasswordHash::new(&hash).unwrap())
            .is_ok()
    })
    .await
    .unwrap_or(false)
    {
        return Err(DENIED);
    }
    let key = Uuid::new_v4().simple().to_string();
    let mut auth = app.auth.lock().unwrap();
    auth.sessions.remove(token(&h));
    auth.sessions.insert(key.clone(), (admin, now() + 8 * 3600));
    let secure = if std::env::var_os("IQMRS_SECURE").is_some() {
        "; Secure"
    } else {
        ""
    };
    Ok((
        [(
            header::SET_COOKIE,
            format!("iqmrs={key}; HttpOnly; Path=/; Max-Age=28800; SameSite=Strict{secure}"),
        )],
        Json(json!({"ok":true})),
    )
        .into_response())
}
async fn logout(State(app): State<Shared>, h: HeaderMap) -> Resp {
    check(&h)?;
    app.auth.lock().unwrap().sessions.remove(token(&h));
    Ok((
        [(
            header::SET_COOKIE,
            "iqmrs=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict",
        )],
        Json(json!({})),
    )
        .into_response())
}
async fn snapshot(State(app): State<Shared>, h: HeaderMap) -> Resp {
    let admin = app.role(&h)?;
    app.update(|p| {
        let mut value = json!({
            "plant": p, "modes": &*MODES, "admin": admin,
            "now": now(), "delay": app.config.delay(false),
            "sandbox": app.config.mode(&Default::default())
        });
        if admin {
            value["sender"] = json!(app.config.sender());
        } else {
            value["plant"]["audit"] = json!([]);
            for j in value["plant"]["jobs"].as_array_mut().unwrap() {
                j["to"] = json!("Line owner");
                j["cc"] = json!("Assigned contacts");
            }
            for s in value["plant"]["stations"].as_array_mut().unwrap() {
                s["rule"] = json!({"enabled": s["rule"]["enabled"]});
            }
            for c in value["plant"]["cases"].as_array_mut().unwrap() {
                c["route"] = json!({"enabled": c["route"]["enabled"]});
            }
        }
        Ok((Json(value).into_response(), false))
    })
}
async fn action(State(app): State<Shared>, h: HeaderMap, Json(cmd): Json<Value>) -> Resp {
    let admin = app.role(&h)?;
    app.update(|p| {
        let out = p.apply(&cmd, admin, &app.config).map_err(invalid)?;
        Ok((Json(out).into_response(), true))
    })
}
async fn eml(State(app): State<Shared>, h: HeaderMap, Path(id): Path<usize>) -> Resp {
    if !app.role(&h)? {
        return Err((StatusCode::FORBIDDEN, "Admin access required."));
    }
    app.update(|p| {
        let message = p
            .jobs
            .get(id)
            .ok_or(invalid("Unknown message."))?
            .message(&app.config)
            .map_err(invalid)?;
        Ok((
            (
                [
                    (header::CONTENT_TYPE, "message/rfc822"),
                    (
                        header::CONTENT_DISPOSITION,
                        "attachment; filename=iqmrs.eml",
                    ),
                ],
                message.formatted(),
            )
                .into_response(),
            false,
        ))
    })
}
async fn worker(app: Shared) {
    loop {
        let pending = app.update(|p| {
            if let Some(job) = p.jobs.iter_mut().find(|j| j.status == "Queued") {
                job.status = "Sending".into();
                job.attempts += 1;
                Ok((Some(job.clone()), true))
            } else {
                Ok((None, false))
            }
        });
        if let Ok(Some(job)) = pending {
            let context = app.clone();
            let id = job.id;
            let result = tokio::task::spawn_blocking(move || job.send(&context.config))
                .await
                .unwrap_or(Err("Worker interrupted."));
            if app
                .update(|p| {
                    let j = &mut p.jobs[id];
                    match result {
                        Ok(status) => j.status = status.into(),
                        Err(e) => {
                            j.status = "Failed".into();
                            j.error = e.into()
                        }
                    }
                    Ok(((), true))
                })
                .is_err()
            {
                eprintln!("Could not record SMTP result. Verify before retrying.")
            }
        } else {
            tokio::time::sleep(Duration::from_millis(500)).await;
        }
    }
}
fn password(role: &str) -> String {
    let key = format!("IQMRS_{}_PASSWORD", role.to_uppercase());
    let value = std::env::var(key).unwrap_or_else(|_| {
        let path = format!("var/{role}.txt");
        if !std::path::Path::new(&path).exists() {
            let mut opts = fs::OpenOptions::new();
            opts.create_new(true).write(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                opts.mode(0o600);
            }
            use std::io::Write;
            writeln!(opts.open(&path).unwrap(), "{}", Uuid::new_v4().simple()).unwrap();
        }
        println!("Private {role} password stored in {path}");
        fs::read_to_string(path).unwrap().trim().to_owned()
    });
    assert!(
        value.len() >= 14,
        "Use at least 14 characters per password."
    );
    Argon2::default()
        .hash_password(
            value.as_bytes(),
            &SaltString::generate(&mut rand_core::OsRng),
        )
        .unwrap()
        .to_string()
}
#[tokio::main]
async fn main() {
    let bind = std::env::var("IQMRS_BIND").unwrap_or_else(|_| "127.0.0.1:3100".into());
    let socket = tokio::net::TcpListener::bind(&bind)
        .await
        .expect("Select an unused IQMRS_BIND address");
    fs::create_dir_all("var").unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions("var", fs::Permissions::from_mode(0o700)).unwrap();
    }
    let db = Connection::open("var/quality.sqlite").unwrap();
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS plant(id INTEGER PRIMARY KEY,data TEXT NOT NULL);",
    )
    .unwrap();
    db.execute(
        "INSERT OR IGNORE INTO plant VALUES(1,?)",
        [serde_json::to_string(&Plant::initial()).unwrap()],
    )
    .unwrap();
    let app = Arc::new(App {
        db: Mutex::new(db),
        auth: Mutex::new(Auth::default()),
        config: Config::load(),
        passwords: [password("operator"), password("admin")],
    });
    app.update(|p| {
        for j in &mut p.jobs {
            if j.status == "Sending" {
                j.status = "Unconfirmed".into();
                j.error = "Check Sent before retrying an interrupted submission.".into()
            }
        }
        if let Some(r) = &mut p.run {
            r.running = false
        }
        Ok(((), true))
    })
    .unwrap();
    let clock = app.clone();
    tokio::spawn(async move {
        loop {
            if clock.update(|p| Ok(((), p.tick(&clock.config)))).is_err() {
                eprintln!("Timer database error.")
            }
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    });
    tokio::spawn(worker(app.clone()));
    let csp = "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'";
    let router = Router::new()
        .route("/api/state", get(snapshot))
        .route("/api/login", post(login))
        .route("/api/logout", post(logout))
        .route("/api/action", post(action))
        .route("/api/mail/{id}", get(eml))
        .fallback_service(ServeDir::new("dist"))
        .layer(DefaultBodyLimit::max(32768))
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            header::HeaderValue::from_static("no-store"),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            header::CONTENT_SECURITY_POLICY,
            header::HeaderValue::from_static(csp),
        ))
        .with_state(app);
    println!("IQMRS listening on {bind}");
    axum::serve(socket, router).await.unwrap();
}
