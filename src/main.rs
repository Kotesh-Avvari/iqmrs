mod accounts;
mod compute;
mod control;
mod mail;
mod model;
mod mqtt;
mod recovery;
mod sender;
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
    config: std::sync::RwLock<Config>,
    passwords: [String; 2],
}
#[derive(Default)]
struct Auth {
    sessions: HashMap<String, (accounts::Person, i64)>,
    challenges: HashMap<String, accounts::Challenge>,
    recent: HashMap<String, i64>,
    tries: Vec<i64>,
    recoveries: HashMap<String, recovery::Ticket>,
    email_requests: Vec<i64>,
    grants: HashMap<String, sender::Grant>,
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
    fn mail(&self) -> Config {
        self.config.read().unwrap().clone()
    }
    fn role(&self, h: &HeaderMap) -> Result<bool, ErrResp> {
        Ok(self.person(h)?.admin())
    }
    fn update<R>(
        &self,
        f: impl FnOnce(&mut Plant) -> Result<(R, bool), ErrResp>,
    ) -> Result<R, ErrResp> {
        self.transaction("System", |p, _| f(p))
    }
    fn transaction<R>(
        &self,
        actor: &str,
        f: impl FnOnce(&mut Plant, &Connection) -> Result<(R, bool), ErrResp>,
    ) -> Result<R, ErrResp> {
        let mut db = self.db.lock().unwrap();
        let tx = db.transaction().map_err(|_| DB_ERROR)?;
        let raw: String = tx
            .query_row("SELECT data FROM plant WHERE id=1", [], |r| r.get(0))
            .map_err(|_| DB_ERROR)?;
        let mut plant: Plant = serde_json::from_str(&raw).map_err(|_| DB_ERROR)?;
        let (result, modified) = f(&mut plant, &tx)?;
        if modified {
            control::journal(&tx, &mut plant, actor).map_err(|_| DB_ERROR)?;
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
    accounts::throttle(&app)?;
    accounts::password_login(app, h, v).await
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
    let user = app.person(&h)?;
    let admin = user.admin();
    let config = app.mail();
    app.update(|p| {
        let mut value = json!({
            "user":{"email":user.email,"role":user.role},"plant": p, "modes": &*MODES, "admin": admin,
            "now": now(), "delay": config.delay(false),
            "mqtt": mqtt::available(),
            "sandbox": config.mode(&Default::default())
        });
        if admin {
            value["sender"] = json!(config.sender());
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
    let actor = app.person(&h)?;
    let admin = actor.admin();
    let mqtt = cmd["op"] == "start" && cmd["mqtt"] == true;
    if mqtt && !admin {
        return Err((
            StatusCode::FORBIDDEN,
            "Only administrators can publish simulator data.",
        ));
    }
    if mqtt && !mqtt::available() {
        return Err(invalid("Configure the MQTTS broker on this server first."));
    }
    let source = app.clone();
    let (response,run_id)=tokio::task::spawn_blocking(move || {
        let measured=if cmd["op"]=="measure" {
            let i=cmd["station"].as_u64().ok_or_else(||invalid("Select a parameter."))? as usize;
            let p=app.update(|state|{
                let point=state.plan.points.get(i).filter(|p|!p.archived)
                    .ok_or_else(||invalid("Select an active parameter."))?;
                if cmd["version"]!=state.plan.version {
                    return Err(invalid("Configuration changed. Check the latest limits."));
                }
                Ok((point.clone(),false))
            })?;
            Some(model::measure(&cmd,&p).map_err(invalid)?)
        }else{None};
        app.transaction(&actor.email, |p, db| {
            if cmd["op"] == "configure" && !admin {
                return Err((StatusCode::FORBIDDEN, "Administrator required."));
            }
            let out = p.apply_checked(&cmd, admin, &app.mail(), measured).map_err(invalid)?;
            if cmd["op"] == "configure" {
                let reason = model::field(&cmd, "reason").map_err(invalid)?;
                if !(5..=500).contains(&reason.len()) {
                    return Err(invalid("Give a reason of 5 to 500 bytes."));
                }
                control::publish(db,&p.plan,&actor.email,reason).map_err(|_|DB_ERROR)?;
            }
            let records:Vec<_>=p.pending.iter().map(|(_,s,_)|&s.record).collect();
            p.events.push(json!({"kind":cmd["op"],"station":cmd["station"],"records":records,"result":out,"version":p.plan.version}));
            let run_id=p.run.as_ref().and_then(|r|r.mqtt.clone()).filter(|_|mqtt);
            if let Some(id)=&run_id {p.events.push(json!({"kind":"MQTTS start","run":id,"station":cmd["station"]}));}
            Ok(((Json(out).into_response(),run_id),true))
        })
    }).await.map_err(|_|DB_ERROR)??;
    if let Some(id) = run_id {
        tokio::spawn(mqtt::simulate(source, id));
    }
    Ok(response)
}
async fn revisions(State(app): State<Shared>, h: HeaderMap) -> Resp {
    if !app.role(&h)? {
        return Err((StatusCode::FORBIDDEN, "Administrator required."));
    }
    let result = control::history(&app.db.lock().unwrap()).map_err(|_| DB_ERROR)?;
    Ok(Json(result).into_response())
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
            .message(&app.mail())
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
            if job.transport == "Gmail" && job.case != 0 && job.attempts == 1 {
                let mobile = app.clone();
                let event = job.clone();
                tokio::spawn(async move {
                    accounts::mobile(mobile, event).await;
                });
            }
            let result = tokio::task::spawn_blocking(move || job.send(&context.mail()))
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
    accounts::initialize(&db);
    control::schema(&db).unwrap();
    let config = sender::restore(&db);
    let app = Arc::new(App {
        db: Mutex::new(db),
        auth: Mutex::new(Auth::default()),
        config: std::sync::RwLock::new(config),
        passwords: [password("operator"), password("admin")],
    });
    app.transaction("Migration", |p, db| {
        p.upgrade_layout();
        let history = control::history(db).map_err(|_| DB_ERROR)?;
        let entries = history["entries"].as_array().unwrap();
        if entries.is_empty() {
            control::publish(
                db,
                &p.plan,
                "System",
                "Initial layout and imported training records",
            )
            .map_err(|_| DB_ERROR)?;
            p.migrate_records();
        } else if history["valid"] != true || entries.last().unwrap()["plan"] != json!(p.plan) {
            return Err(invalid(
                "Configuration history failed verification. Restore an approved backup.",
            ));
        }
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
            if clock.update(|p| Ok(((), p.tick(&clock.mail())))).is_err() {
                eprintln!("Timer database error.")
            }
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    });
    tokio::spawn(worker(app.clone()));
    let csp = "default-src 'self'; script-src 'self' https://accounts.google.com; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com https://www.googleapis.com https://gmail.googleapis.com https://oauth2.googleapis.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'";
    let router = Router::new()
        .route(
            "/api/account",
            post(accounts::account).get(accounts::people),
        )
        .route("/api/sender", get(sender::status).post(sender::change))
        .route_service(
            "/gmail/callback",
            tower_http::services::ServeFile::new("dist/index.html"),
        )
        .route("/api/suggest", post(accounts::suggest))
        .route("/api/providers", get(accounts::providers))
        .route("/api/state", get(snapshot))
        .route("/api/revisions", get(revisions))
        .route("/api/login", post(login))
        .route("/api/logout", post(logout))
        .route(
            "/api/action",
            post(action).layer(DefaultBodyLimit::max(24_000_000)),
        )
        .route("/api/mail/{id}", get(eml))
        .fallback_service(ServeDir::new("dist"))
        .layer(DefaultBodyLimit::max(32768))
        .layer(SetResponseHeaderLayer::overriding(
            header::REFERRER_POLICY,
            // Google Identity Services checks the embedding origin. Never disclose a
            // callback path, query string or fragment to another request.
            header::HeaderValue::from_static(
                if std::env::var_os("IQMRS_GOOGLE_CLIENT_ID").is_some() {
                    "strict-origin"
                } else {
                    "no-referrer"
                },
            ),
        ))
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
