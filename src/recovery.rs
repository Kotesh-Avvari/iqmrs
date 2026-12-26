//! Short-lived email credentials. No raw reset token is stored in SQLite or returned by the API.
use super::*;
use accounts::{Challenge, hash_password};
use rand_core::RngCore;
use rusqlite::{OptionalExtension, params};

pub struct Ticket {
    email: String,
    expires: i64,
    credential: String,
}
const INVALID: ErrResp = (
    StatusCode::UNAUTHORIZED,
    "This reset link is invalid, expired or already used. Request a new link.",
);
const SETUP: ErrResp = (
    StatusCode::SERVICE_UNAVAILABLE,
    "This server needs email setup. Contact your administrator.",
);

impl Auth {
    pub fn revoke(&mut self, email: &str) {
        self.sessions.retain(|_, (p, _)| p.email != email);
        self.challenges.retain(|_, c| c.email != email);
        self.recoveries.retain(|_, t| t.email != email);
    }
}

fn log(db: &Connection, addr: &str, event: &str) -> Result<(), ErrResp> {
    db.execute(
        "INSERT INTO access_log(at,actor,action,account) VALUES(?,?,?,?)",
        params![now(), "Mail service", event, addr],
    )
    .map_err(|_| DB_ERROR)?;
    Ok(())
}

// Respond before doing account lookup or delivery. Unknown, inactive, pending and
// unapproved destinations must never produce an account-specific reply.
pub fn request(app: Shared, v: &Value, reset: bool) -> Resp {
    let dest = model::field(v, "email").map_err(invalid)?.to_lowercase();
    if dest.len() > 254 || dest.parse::<lettre::Address>().is_err() {
        return Err(invalid("Enter a valid email address."));
    }
    let config = app.mail();
    if config.locked
        || (reset && config.reset_origin().is_none())
        || (config.gmail.is_none() && config.local.is_none())
    {
        return Err(SETUP);
    }
    let purpose = if reset { "Reset" } else { "OTP" };
    let id = Uuid::new_v4().simple().to_string();
    {
        let at = now();
        let mut auth = app.auth.lock().unwrap();
        auth.email_requests.retain(|t| *t > at - 60);
        auth.recent.retain(|_, t| *t > at - 60);
        let key = format!("{purpose}:{dest}");
        if auth.recent.contains_key(&key) || auth.email_requests.len() >= 20 {
            return Err((
                StatusCode::TOO_MANY_REQUESTS,
                "Wait one minute before requesting another email.",
            ));
        }
        auth.recent.insert(key, at);
        auth.email_requests.push(at);
    }
    let challenge = id.clone();
    tokio::task::spawn_blocking(move || {
        if issue(&app, &dest, &id, reset, purpose).is_err() {
            eprintln!("Could not complete account mail processing. Check the service database.");
        }
    });
    let reply = if reset {
        json!({"ok":true})
    } else {
        json!({"challenge":challenge})
    };
    Ok(Json(reply).into_response())
}

fn issue(app: &App, dest: &str, id: &str, reset: bool, purpose: &str) -> Result<(), ErrResp> {
    let config = app.mail();
    let secret = if reset {
        let mut bytes = [0u8; 32];
        rand_core::OsRng.fill_bytes(&mut bytes);
        bytes.iter().map(|b| format!("{b:02x}")).collect::<String>()
    } else {
        format!("{:06}", rand_core::OsRng.next_u32() % 1_000_000)
    };
    let digest = if reset {
        control::hash(secret.as_bytes())
    } else {
        hash_password(&secret)?
    };
    let credential;
    {
        let mut auth = app.auth.lock().unwrap();
        let db = app.db.lock().unwrap();
        let Some(hash) = db
            .query_row(
                "SELECT hash FROM accounts WHERE active=1 AND hash IS NOT NULL AND email=?",
                [dest],
                |r| r.get::<_, String>(0),
            )
            .optional()
            .map_err(|_| DB_ERROR)?
        else {
            return Ok(());
        };
        credential = control::hash(hash.as_bytes());
        if config.gmail.is_some() && !config.allowed(dest) {
            return log(&db, dest, &format!("{purpose} · recipient not approved"));
        }
        let at = now();
        if reset {
            auth.recoveries
                .retain(|_, t| t.expires > at && t.email != dest);
            auth.recoveries.insert(
                digest.clone(),
                Ticket {
                    email: dest.to_owned(),
                    expires: at + 900,
                    credential: credential.clone(),
                },
            );
        } else {
            auth.challenges
                .retain(|_, c| c.expires > at && c.to != dest);
            auth.challenges.insert(
                id.to_owned(),
                Challenge::email(dest, digest.clone(), credential, at + 300),
            );
        }
    }
    let sent = if reset {
        config.send_reset(dest, &secret)
    } else {
        config.send_pin(dest, &secret)
    };
    let status = if sent.is_err() {
        let mut auth = app.auth.lock().unwrap();
        auth.recoveries.remove(&digest);
        auth.challenges.remove(id);
        "send failed, check Gmail authorization or SMTP"
    } else if config.gmail.is_some() {
        "accepted by Gmail"
    } else {
        "private test inbox only"
    };
    log(
        &app.db.lock().unwrap(),
        dest,
        &format!("{purpose} · {status}"),
    )
}

pub fn complete(app: &App, v: &Value) -> Resp {
    let raw = v["token"]
        .as_str()
        .filter(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .ok_or(INVALID)?;
    let digest = control::hash(raw.as_bytes());
    let pass = accounts::new_password(v)?;
    {
        let mut auth = app.auth.lock().unwrap();
        auth.recoveries.retain(|_, t| t.expires > now());
        if !auth.recoveries.contains_key(&digest) {
            return Err(INVALID);
        }
    }
    let replacement = hash_password(pass)?;
    // Hold the authentication lock across commit and revocation so simultaneous
    // requests cannot consume the same link or retain sessions after the change.
    let mut auth = app.auth.lock().unwrap();
    let ticket = auth
        .recoveries
        .get(&digest)
        .filter(|t| t.expires > now())
        .ok_or(INVALID)?;
    let addr = ticket.email.clone();
    let mut db = app.db.lock().unwrap();
    let tx = db.transaction().map_err(|_| DB_ERROR)?;
    let hash = tx
        .query_row(
            "SELECT hash FROM accounts WHERE email=? AND active=1 AND hash IS NOT NULL",
            [&addr],
            |r| r.get::<_, String>(0),
        )
        .map_err(|_| INVALID)?;
    if control::hash(hash.as_bytes()) != ticket.credential {
        return Err(INVALID);
    }
    let changed = tx
        .execute(
            "UPDATE accounts SET hash=? WHERE email=? AND active=1 AND hash=?",
            params![replacement, addr, hash],
        )
        .map_err(|_| DB_ERROR)?;
    if changed != 1 {
        return Err(INVALID);
    }
    tx.execute(
        "INSERT INTO access_log(at,actor,action,account) VALUES(?,?,?,?)",
        params![now(), addr, "Password reset by email link", addr],
    )
    .map_err(|_| DB_ERROR)?;
    tx.commit().map_err(|_| DB_ERROR)?;
    auth.revoke(&addr);
    Ok(Json(json!({"ok":true})).into_response())
}

#[test]
fn expired_email_link_never_changes_a_password() {
    use crate::{App, Auth, recovery};
    let app = App {
        db: std::sync::Mutex::new(rusqlite::Connection::open_in_memory().unwrap()),
        auth: std::sync::Mutex::new(Auth::default()),
        config: std::sync::RwLock::new(crate::mail::Config::test_config()),
        passwords: Default::default(),
    };
    let token = "ab".repeat(32);
    let digest = crate::control::hash(token.as_bytes());
    app.auth.lock().unwrap().recoveries.insert(
        digest,
        recovery::Ticket {
            email: "test@example.invalid".into(),
            expires: now() - 1,
            credential: String::new(),
        },
    );
    let request = json!({"token":token,"password":"unit-test-only"});
    assert_eq!(
        recovery::complete(&app, &request).unwrap_err().0,
        axum::http::StatusCode::UNAUTHORIZED
    );
    assert!(app.auth.lock().unwrap().recoveries.is_empty());
}
