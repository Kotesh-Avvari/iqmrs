//! Server-side Gmail authorization. No token or SMTP secret is returned to the browser.
use super::*;
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD as B64};
use mail::Gmail;
use rand_core::RngCore;
use ring::{aead, digest};
use rusqlite::{OptionalExtension, params};
use std::env;

const TOKEN: &str = "https://oauth2.googleapis.com/token";
const SCOPE: &str = "https://www.googleapis.com/auth/gmail.send";
const UPSTREAM: ErrResp = (
    StatusCode::BAD_GATEWAY,
    "Google did not authorize this sender. Check consent, the web client and Gmail API access, then reconnect.",
);
const SETUP: ErrResp = (
    StatusCode::SERVICE_UNAVAILABLE,
    "Set the server encryption key, secure cookies and the shared HTTPS address. Use the regular server outside training mode.",
);
const STALE: ErrResp = (
    StatusCode::CONFLICT,
    "The sender changed. Reload the settings before continuing.",
);
const FORBIDDEN: ErrResp = (
    StatusCode::FORBIDDEN,
    "Only a super admin can manage the server sender.",
);
pub struct Grant {
    session: String,
    verifier: String,
    expires: i64,
    revision: i64,
    allow: Vec<String>,
    sender: String,
}
fn env_value(k: &str) -> Option<String> {
    env::var(k).ok().filter(|s| !s.trim().is_empty())
}
fn oauth_client() -> Option<(String, String)> {
    Some((
        env_value("IQMRS_GOOGLE_CLIENT_ID")?,
        env_value("IQMRS_GOOGLE_CLIENT_SECRET")?,
    ))
}
fn key() -> Option<aead::LessSafeKey> {
    let raw = env_value("IQMRS_MAIL_KEY")?;
    let bytes = B64.decode(raw).ok()?;
    Some(aead::LessSafeKey::new(
        aead::UnboundKey::new(&aead::AES_256_GCM, &bytes).ok()?,
    ))
}
fn seal(
    cipher: &aead::LessSafeKey,
    g: &Gmail,
    oauth: bool,
    revision: i64,
) -> Result<Vec<u8>, ErrResp> {
    let mut nonce = [0u8; 12];
    rand_core::OsRng.fill_bytes(&mut nonce);
    let mut buf = serde_json::to_vec(g).map_err(|_| DB_ERROR)?;
    cipher
        .seal_in_place_append_tag(
            aead::Nonce::assume_unique_for_key(nonce),
            aead::Aad::from(format!("iqmrs/mail/{oauth}/{revision}")),
            &mut buf,
        )
        .map_err(|_| DB_ERROR)?;
    let mut value = nonce.to_vec();
    value.extend(buf);
    Ok(value)
}
fn open(cipher: &aead::LessSafeKey, buf: &[u8], oauth: bool, revision: i64) -> Option<Gmail> {
    let nonce = aead::Nonce::try_assume_unique_for_key(buf.get(..12)?).ok()?;
    let mut data = buf[12..].to_vec();
    let raw = cipher
        .open_in_place(
            nonce,
            aead::Aad::from(format!("iqmrs/mail/{oauth}/{revision}")),
            &mut data,
        )
        .ok()?;
    serde_json::from_slice(raw).ok()
}
fn ready(c: &Config) -> bool {
    c.local.is_none()
        && Config::public_origin().is_some()
        && env_value("IQMRS_SECURE").as_deref() == Some("1")
        && key().is_some()
}
pub fn restore(db: &Connection) -> Config {
    db.execute_batch("CREATE TABLE IF NOT EXISTS mail_sender(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,oauth INTEGER NOT NULL,secret BLOB);").expect("Sender schema");
    let row = db
        .query_row(
            "SELECT revision,oauth,secret FROM mail_sender WHERE id=1",
            [],
            |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, bool>(1)?,
                    r.get::<_, Option<Vec<u8>>>(2)?,
                ))
            },
        )
        .optional()
        .expect("Sender status");
    let mut c = Config::load(row.is_some());
    if let Some((rev, oauth, secret)) = row {
        c.revision = rev;
        c.oauth = oauth;
        if let Some(raw) = secret {
            // Fail closed. Losing a key must not silently switch delivery to another inbox.
            if ready(&c) && (!oauth || oauth_client().is_some()) {
                c.gmail = key().and_then(|k| open(&k, &raw, oauth, rev));
            }
            if c.gmail.is_none() {
                c.locked = true;
                eprintln!(
                    "Gmail sender is locked. Restore the original key and shared HTTPS settings on the regular server."
                );
            }
        }
    }
    c
}

fn http() -> Result<reqwest::blocking::Client, ErrResp> {
    reqwest::blocking::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|_| UPSTREAM)
}
fn response(req: reqwest::blocking::RequestBuilder) -> Result<Value, ErrResp> {
    req.send()
        .and_then(|r| r.error_for_status())
        .and_then(|r| r.json())
        .map_err(|_| UPSTREAM)
}
fn value<'a>(v: &'a Value, key: &str) -> Result<&'a str, ErrResp> {
    v[key].as_str().filter(|s| !s.is_empty()).ok_or(UPSTREAM)
}
fn refresh(client: &reqwest::blocking::Client, g: &Gmail) -> Result<String, ErrResp> {
    let (id, secret) = oauth_client().ok_or(UPSTREAM)?;
    let data = response(client.post(TOKEN).form(&[
        ("client_id", id.as_str()),
        ("client_secret", &secret),
        ("grant_type", "refresh_token"),
        ("refresh_token", &g.password),
    ]))?;
    Ok(value(&data, "access_token")?.into())
}
fn verify_profile(
    client: &reqwest::blocking::Client,
    access: &str,
    expected: &str,
) -> Result<(), ErrResp> {
    let profile = response(
        client
            .get("https://www.googleapis.com/oauth2/v3/userinfo")
            .bearer_auth(access),
    )?;
    if profile["email_verified"] != true
        || !value(&profile, "email")?.eq_ignore_ascii_case(expected)
    {
        return Err(invalid(
            "Select the verified Google account matching the sender address.",
        ));
    }
    Ok(())
}
pub fn deliver(g: &Gmail, msg: &lettre::Message) -> Result<(), &'static str> {
    let client = http().map_err(|_| "Gmail connection unavailable.")?;
    let access = refresh(&client, g)
        .map_err(|_| "Gmail authorization unavailable. Check the connection in Admin.")?;
    let data = response(
        client
            .post("https://gmail.googleapis.com/gmail/v1/users/me/messages/send")
            .bearer_auth(access)
            .json(&json!({"raw":B64.encode(msg.formatted())})),
    )
    .map_err(|_| "Gmail did not confirm acceptance. Check Sent before retrying.")?;
    value(&data, "id")
        .map(|_| ())
        .map_err(|_| "Gmail did not return a message ID. Check Sent before retrying.")
}
fn root(app: &App, h: &HeaderMap) -> Result<String, ErrResp> {
    let p = app.person(h)?;
    if p.role != "super" {
        return Err(FORBIDDEN);
    }
    Ok(p.email)
}
pub async fn status(State(app): State<Shared>, h: HeaderMap) -> Resp {
    root(&app, &h)?;
    let c = app.mail();
    let mut history = vec![];
    let db = app.db.lock().unwrap();
    let mut rows=db.prepare("SELECT at,actor,action,account FROM access_log WHERE action LIKE 'Sender · %' ORDER BY rowid DESC LIMIT 10").map_err(|_|DB_ERROR)?;
    for row in rows.query_map([],|r|Ok(json!({"at":r.get::<_,i64>(0)?,"actor":r.get::<_,String>(1)?,"action":r.get::<_,String>(2)?,"sender":r.get::<_,String>(3)?}))).map_err(|_|DB_ERROR)?{
        history.push(row.map_err(|_|DB_ERROR)?);
    }
    Ok(Json(json!({
        "revision":c.revision,"sender":c.sender(),"allow":c.gmail.as_ref().map(|g|&g.allow),
        "origin":Config::public_origin().map(|url|url.origin().ascii_serialization()),
        "managed":c.managed,"oauth":c.oauth,"ready":ready(&c),"locked":c.locked,
        "key":key().is_some(),"secure":env_value("IQMRS_SECURE").as_deref()==Some("1"),
        "sandbox":c.local.is_some(),"google":oauth_client().is_some(),"history":history
    }))
    .into_response())
}
fn address(raw: &str) -> Result<String, ErrResp> {
    let addr = raw.trim().to_lowercase();
    if addr.len() > 254 || !addr.is_ascii() || addr.parse::<lettre::Address>().is_err() {
        return Err(invalid(
            "Use complete email addresses, separated by commas or new lines.",
        ));
    }
    Ok(addr)
}
fn recipients(v: &Value) -> Result<Vec<String>, ErrResp> {
    let mut list = Vec::new();
    for addr in v["allow"]
        .as_str()
        .unwrap_or("")
        .split([',', '\n'])
        .filter(|s| !s.trim().is_empty())
    {
        let a = address(addr)?;
        if !list.contains(&a) {
            list.push(a);
        }
    }
    if list.is_empty() || list.len() > 200 {
        return Err(invalid("Approve between 1 and 200 individual addresses."));
    }
    Ok(list)
}
fn callback() -> Result<String, ErrResp> {
    Ok(Config::public_origin()
        .ok_or(SETUP)?
        .join("/gmail/callback")
        .map_err(|_| SETUP)?
        .to_string())
}
fn begin(app: &App, h: &HeaderMap, v: &Value, c: &Config) -> Resp {
    let (id, _) = oauth_client().ok_or(UPSTREAM)?;
    let state = Uuid::new_v4().simple().to_string();
    let mut bytes = [0; 32];
    rand_core::OsRng.fill_bytes(&mut bytes);
    let verifier = B64.encode(bytes);
    let challenge = B64.encode(digest::digest(&digest::SHA256, verifier.as_bytes()));
    let sender = address(v["sender"].as_str().unwrap_or(""))?;
    let allow = recipients(v)?;
    let url = reqwest::Url::parse_with_params(
        "https://accounts.google.com/o/oauth2/v2/auth",
        [
            ("client_id", id.as_str()),
            ("redirect_uri", &callback()?),
            ("response_type", "code"),
            ("access_type", "offline"),
            ("scope", &format!("openid email {SCOPE}")),
            ("prompt", "consent select_account"),
            ("state", &state),
            ("code_challenge_method", "S256"),
            ("code_challenge", &challenge),
            ("login_hint", &sender),
        ],
    )
    .map_err(|_| UPSTREAM)?;
    let mut auth = app.auth.lock().unwrap();
    auth.grants
        .retain(|_, g| g.expires > now() && g.session != token(h));
    auth.grants.insert(
        state,
        Grant {
            session: token(h).into(),
            revision: c.revision,
            expires: now() + 600,
            verifier,
            allow,
            sender,
        },
    );
    Ok(Json(json!({"url":url.as_str()})).into_response())
}
fn exchange(app: &App, h: &HeaderMap, v: &Value, c: &Config) -> Result<Gmail, ErrResp> {
    let state = value(v, "state")?;
    let mut auth = app.auth.lock().unwrap();
    if !auth
        .grants
        .get(state)
        .is_some_and(|g| g.expires > now() && g.session == token(h))
    {
        return Err(invalid(
            "Authorization expired or belongs to another session. Reconnect from Admin.",
        ));
    }
    let g = auth.grants.remove(state).ok_or(STALE)?;
    drop(auth);
    if g.revision != c.revision {
        return Err(STALE);
    }
    let (id, secret) = oauth_client().ok_or(UPSTREAM)?;
    let client = http()?;
    let code = value(v, "code")?;
    let data = response(client.post(TOKEN).form(&[
        ("client_id", id.as_str()),
        ("client_secret", &secret),
        ("code", code),
        ("grant_type", "authorization_code"),
        ("redirect_uri", &callback()?),
        ("code_verifier", &g.verifier),
    ]))?;
    if !value(&data, "scope")?
        .split_whitespace()
        .any(|s| s == SCOPE)
    {
        return Err(UPSTREAM);
    }
    let gmail = Gmail {
        sender: g.sender,
        password: value(&data, "refresh_token")?.into(),
        allow: g.allow,
    };
    let access = refresh(&client, &gmail)?;
    verify_profile(&client, &access, &gmail.sender)?;
    Ok(gmail)
}
fn persist(app: &App, h: &HeaderMap, mut c: Config, event: &str, account: &str) -> Resp {
    let actor = root(app, h)?;
    let rev = c.revision + 1;
    let secret = c
        .gmail
        .as_ref()
        .map(|g| seal(&key().ok_or(SETUP)?, g, c.oauth, rev))
        .transpose()?;
    let mut db = app.db.lock().unwrap();
    let mut current = app.config.write().unwrap();
    if current.revision != c.revision {
        return Err(STALE);
    }
    let tx = db.transaction().map_err(|_| DB_ERROR)?;
    tx.execute("INSERT INTO mail_sender VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,oauth=excluded.oauth,secret=excluded.secret",params![rev,c.oauth,secret]).map_err(|_|DB_ERROR)?;
    let mut changes = vec![format!("Sender · {event}")];
    let old = current
        .gmail
        .as_ref()
        .map(|g| g.allow.as_slice())
        .unwrap_or_default();
    let new = c
        .gmail
        .as_ref()
        .map(|g| g.allow.as_slice())
        .unwrap_or_default();
    for (addresses, other, verb) in [(new, old, "approved"), (old, new, "removed")] {
        for addr in addresses.iter().filter(|a| !other.contains(a)) {
            changes.push(format!("Sender · {verb} {addr}"));
        }
    }
    for change in changes.into_iter().rev() {
        tx.execute(
            "INSERT INTO access_log VALUES(?,?,?,?)",
            params![now(), actor, change, account],
        )
        .map_err(|_| DB_ERROR)?;
    }
    tx.commit().map_err(|_| DB_ERROR)?;
    c.managed = true;
    c.locked = false;
    c.revision = rev;
    *current = c;
    Ok(Json(json!({"ok":true})).into_response())
}
fn operation(app: &App, h: &HeaderMap, v: &Value) -> Resp {
    let actor = root(app, h)?;
    let mut c = app.mail();
    // Web clients send Origin on POST. Reject a sender change from an alias or proxy misroute.
    if let Some(origin) = h.get(header::ORIGIN)
        && let Some(public) = Config::public_origin()
        && origin.as_bytes() != public.origin().ascii_serialization().as_bytes()
    {
        return Err((
            StatusCode::FORBIDDEN,
            "Open the shared HTTPS address configured by IT.",
        ));
    }
    let op = v["op"].as_str().unwrap_or("");
    let before = c.sender().unwrap_or_default().to_owned();
    if op != "finish" && v["revision"] != c.revision {
        return Err(STALE);
    }
    if op == "disconnect" && c.gmail.is_some() {
        c.gmail = None;
        c.oauth = false;
        return persist(app, h, c, "disconnected", &before);
    }
    if op == "test" && c.gmail.is_some() {
        let delivered=c.account_mail(&before,"IQMRS sender test","This is the IQMRS server sender test requested by your administrator. No incident was created.".into()).is_ok();
        let event = if delivered {
            "Sender · test accepted"
        } else {
            "Sender · test unconfirmed"
        };
        app.db
            .lock()
            .unwrap()
            .execute(
                "INSERT INTO access_log VALUES(?,?,?,?)",
                params![now(), actor, event, before],
            )
            .map_err(|_| DB_ERROR)?;
        if !delivered {
            return Err(invalid(
                "Test unconfirmed. Approve the sender as a recipient and check authorization and Sent.",
            ));
        }
        return Ok(Json(json!({"ok":true})).into_response());
    }
    if !ready(&c) || c.locked {
        return Err(SETUP);
    }
    let event = match op {
        "begin" => return begin(app, h, v, &c),
        "finish" => {
            c.gmail = Some(exchange(app, h, v, &c)?);
            c.oauth = true;
            "Google connected"
        }
        "smtp" => {
            let sender = address(v["sender"].as_str().unwrap_or(""))?;
            let password = v["password"].as_str().unwrap_or("").replace(' ', "");
            if password.len() != 16 || !password.bytes().all(|b| b.is_ascii_alphanumeric()) {
                return Err(invalid("Use a Google app password of 16 characters."));
            }
            let g = Gmail {
                sender,
                password,
                allow: recipients(v)?,
            };
            let relay = lettre::SmtpTransport::relay("smtp.gmail.com")
                .map_err(|_| UPSTREAM)?
                .port(465)
                .credentials(lettre::transport::smtp::authentication::Credentials::new(
                    g.sender.clone(),
                    g.password.clone(),
                ))
                .timeout(Some(Duration::from_secs(12)))
                .build();
            if !relay.test_connection().unwrap_or(false) {
                return Err(invalid(
                    "Gmail could not verify the sender. Check app password policy and outbound TLS port 465.",
                ));
            }
            c.gmail = Some(g);
            c.oauth = false;
            "SMTP connected"
        }
        "allow" => {
            c.gmail.as_mut().ok_or(SETUP)?.allow = recipients(v)?;
            "recipients changed"
        }
        _ => return Err(invalid("Select a sender action.")),
    };
    let addr = c.sender().unwrap_or_default().to_owned();
    persist(app, h, c, event, &addr)
}
pub async fn change(State(app): State<Shared>, h: HeaderMap, Json(v): Json<Value>) -> Resp {
    tokio::task::spawn_blocking(move || operation(&app, &h, &v))
        .await
        .map_err(|_| DB_ERROR)?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sender_bound_to_key_revision_and_transport() {
        fn cipher(b: u8) -> aead::LessSafeKey {
            aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_256_GCM, &[b; 32]).unwrap())
        }
        let g = Gmail {
            sender: "training@example.invalid".into(),
            password: "test_secret".into(),
            allow: vec!["member@example.invalid".into()],
        };
        let mut sealed = seal(&cipher(1), &g, true, 5).unwrap();
        assert_eq!(open(&cipher(1), &sealed, true, 5).unwrap().allow, g.allow);
        assert!(open(&cipher(2), &sealed, true, 5).is_none());
        assert!(open(&cipher(1), &sealed, true, 6).is_none());
        assert!(open(&cipher(1), &sealed, false, 5).is_none());
        sealed[14] ^= 1;
        assert!(open(&cipher(1), &sealed, true, 5).is_none());
        assert!(open(&cipher(1), &[], true, 5).is_none());
    }
    #[test]
    fn restrict_recipient_changes_to_exact_addresses() {
        let list=recipients(&json!({"allow":" Person@example.invalid,person@example.invalid\nsecond@example.invalid"})).unwrap();
        assert_eq!(
            list,
            vec!["person@example.invalid", "second@example.invalid"]
        );
        for invalid in [
            "",
            "@",
            "*",
            "  ",
            "name <who@example.invalid>",
            "a@example.invalid\r\nBcc: fake@example.invalid",
        ] {
            assert!(recipients(&json!({"allow":invalid})).is_err());
        }
    }
}
