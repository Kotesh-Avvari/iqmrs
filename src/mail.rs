#[cfg(test)]
mod tests;
use crate::model::{Incident, MODES, Result, Rule, Station, now};
use lettre::{
    Message, SmtpTransport, Transport,
    message::{Attachment, MultiPart, SinglePart, header::ContentType},
    transport::smtp::authentication::Credentials,
};
use serde::{Deserialize, Serialize};
use std::{env, fs, time::Duration};
#[derive(Clone, Serialize, Deserialize)]
pub struct Gmail {
    pub sender: String,
    pub password: String,
    pub allow: Vec<String>,
}
#[derive(Clone)]
pub struct Config {
    pub managed: bool,
    pub locked: bool,
    pub oauth: bool,
    pub revision: i64,
    pub gmail: Option<Gmail>,
    pub local: Option<u16>,
    delay: Option<i64>,
}
fn list(s: &str) -> impl Iterator<Item = &str> {
    s.split(',').map(str::trim).filter(|x| !x.is_empty())
}
impl Config {
    #[cfg(test)]
    pub(crate) fn test_config() -> Self {
        Self {
            locked: false,
            managed: false,
            oauth: false,
            revision: 0,
            gmail: None,
            local: None,
            delay: Some(10),
        }
    }

    fn legacy_sender() -> Option<Gmail> {
        match fs::read("var/gmail.json") {
            Ok(b) => {
                Some(serde_json::from_slice::<Gmail>(&b).expect("Check var/gmail.json formatting"))
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(_) => panic!("Cannot read Gmail settings"),
        }
    }
    pub fn load(managed: bool) -> Self {
        // A managed row (including a disconnect) fully supersedes the host file.
        let gmail = if managed { None } else { Self::legacy_sender() };
        let local = env::var("IQMRS_LOCAL_SMTP_PORT")
            .ok()
            .map(|s| s.parse().expect("Invalid local SMTP port"));
        let delay = env::var("IQMRS_SECONDS")
            .ok()
            .and_then(|s| s.parse().ok())
            .map(|v: i64| v.clamp(5, 86400));
        Self {
            locked: false,
            managed,
            oauth: false,
            revision: 0,
            gmail,
            local,
            delay,
        }
    }
    pub fn allowed(&self, address: &str) -> bool {
        self.gmail
            .as_ref()
            .is_some_and(|g| g.allow.iter().any(|a| a.eq_ignore_ascii_case(address)))
    }
    pub fn send_pin(&self, to: &str, pin: &str) -> Result<()> {
        self.account_mail(
            to,
            "IQMRS sign-in code",
            format!(
                "Your IQMRS sign-in code is {pin}. It expires in five minutes. Do not share it."
            ),
        )
    }
    pub fn account_mail(&self, to: &str, subject: &str, body: String) -> Result<()> {
        if self.locked {
            return Err("Sender locked");
        }
        let sender = self.sender().unwrap_or("iqmrs@example.invalid");
        let msg = Message::builder()
            .from(sender.parse().map_err(|_| "Address")?)
            .to(to.parse().map_err(|_| "Address")?)
            .subject(subject)
            .body(body)
            .map_err(|_| "Message")?;
        let relay = if let Some(g) = &self.gmail {
            if !g.allow.iter().any(|a| a.eq_ignore_ascii_case(to)) {
                return Err("Not approved");
            }
            if self.oauth {
                return crate::sender::deliver(g, &msg);
            }
            SmtpTransport::relay("smtp.gmail.com")
                .map_err(|_| "TLS")?
                .port(465)
                .credentials(Credentials::new(g.sender.clone(), g.password.clone()))
        } else if let Some(port) = self.local {
            SmtpTransport::builder_dangerous("127.0.0.1").port(port)
        } else {
            return Err("No sender");
        };
        relay
            .timeout(Some(Duration::from_secs(12)))
            .build()
            .send(&msg)
            .map_err(|_| "Delivery")?;
        Ok(())
    }
    pub fn public_origin() -> Option<reqwest::Url> {
        env::var("IQMRS_PUBLIC_URL")
            .ok()
            .and_then(|v| reqwest::Url::parse(&v).ok())
            .filter(|u| {
                u.scheme() == "https"
                    && u.host_str().is_some_and(|h| {
                        !h.trim_end_matches('.').ends_with("preview.chatgpt.site")
                            && !h.trim_end_matches('.').eq_ignore_ascii_case("localhost")
                            && !h.starts_with("127.")
                            && h != "[::1]"
                    })
                    && u.username().is_empty()
                    && u.password().is_none()
                    && u.path() == "/"
                    && u.query().is_none()
                    && u.fragment().is_none()
            })
    }
    // Never derive a link from request headers. Only a private loopback
    // SMTP test sink may use the explicitly configured rehearsal origin.
    pub fn reset_origin(&self) -> Option<reqwest::Url> {
        if self.locked {
            return None;
        }
        if self.gmail.is_some() {
            return Self::public_origin();
        }
        self.local?;
        let url = reqwest::Url::parse(&env::var("IQMRS_TRAINING_URL").ok()?).ok()?;
        let host = url.host_str()?;
        let allowed = (url.scheme() == "http" && matches!(host, "127.0.0.1" | "localhost"))
            || (url.scheme() == "https" && host.ends_with("--preview.chatgpt.site"));
        (allowed
            && url.username().is_empty()
            && url.password().is_none()
            && url.path() == "/"
            && url.query().is_none()
            && url.fragment().is_none())
        .then_some(url)
    }
    pub fn send_reset(&self, to: &str, token: &str) -> Result<()> {
        let mut url = self.reset_origin().ok_or("No approved link origin")?;
        url.set_fragment(Some(&format!("reset={token}")));
        self.account_mail(to,"Reset your IQMRS password",format!("Use this link to choose a new password for your IQMRS profile. It expires in 15 minutes and works once.\n\n{url}\n\nKeep this link private. If you did not request a password reset, ignore this message and contact your administrator."))
    }
    pub fn invite(&self, to: &str, code: &str) -> &'static str {
        if self.locked {
            return "Sender locked · restore the server mail settings";
        }
        if self.gmail.is_none() && self.local.is_none() {
            return "Manual code only · no mail service configured";
        }
        if self.gmail.is_some() && !self.allowed(to) {
            return "Not sent · address is outside the approved recipient list";
        }
        let origin = Self::public_origin();
        let instructions = if let Some(url) = origin {
            let fields = reqwest::Url::parse_with_params(
                "https://example.invalid/",
                [("invite", code), ("email", to)],
            )
            .unwrap();
            format!(
                "Open this single-use link to set your password.\n{url}#{}",
                fields.query().unwrap()
            )
        } else {
            if self.gmail.is_some() {
                return "Not sent · configure IQMRS_PUBLIC_URL with your shared HTTPS address";
            }
            format!("Choose Accept invitation on your training server and enter this code.\n{code}")
        };
        let body = format!(
            "An administrator created an IQMRS profile for {to}.\n\n{instructions}\n\nThis invitation expires in 24 hours. Do not forward it. If unexpected, ignore it and contact your administrator."
        );
        if self
            .account_mail(to, "Activate your IQMRS account", body)
            .is_err()
        {
            return "Unconfirmed · check the sender before resending";
        }
        if self.gmail.is_some() {
            "Accepted by Gmail"
        } else {
            "Test inbox only · no external email"
        }
    }
    pub fn mode(&self, r: &Rule) -> String {
        if r.enabled {
            "Gmail"
        } else if self.local.is_some() {
            "Local SMTP"
        } else {
            "Local file"
        }
        .into()
    }
    pub fn sender(&self) -> Option<&str> {
        self.gmail.as_ref().map(|g| g.sender.as_str())
    }
    pub fn delay(&self, warning: bool) -> i64 {
        let delay = self
            .delay
            .unwrap_or(if self.gmail.is_some() { 600 } else { 10 });
        if warning { delay * 3 / 2 } else { delay }
    }
    pub fn validate(&self, r: &Rule) -> Result<()> {
        if list(&r.to).next().is_none() || list(&r.manager).next().is_none() {
            return Err("Enter a line owner and an escalation contact.");
        }
        let mut seen = std::collections::HashSet::new();
        for address in list(&r.to).chain(list(&r.cc)).chain(list(&r.manager)) {
            if address.len() > 254
                || address.parse::<lettre::Address>().is_err()
                || !seen.insert(address.to_lowercase())
                || seen.len() > 20
            {
                return Err("Use up to 20 distinct valid addresses separated by commas.");
            }
            if r.enabled {
                let g = self
                    .gmail
                    .as_ref()
                    .ok_or("Set up Gmail on the server before enabling external mail.")?;
                if !g.allow.iter().any(|s| s.eq_ignore_ascii_case(address)) {
                    return Err(
                        "Every recipient must appear on the server’s approved address list.",
                    );
                }
            }
        }
        Ok(())
    }
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Job {
    pub id: usize,
    pub case: usize,
    pub station: String,
    pub event: String,
    pub at: i64,
    pub to: String,
    pub cc: String,
    pub transport: String,
    pub status: String,
    pub error: String,
    pub subject: String,
    pub body: String,
    pub tree: String,
    pub attempts: u32,
}
fn tree(station: &Station) -> String {
    tree_at(&station.id, &station.trace, &MODES[station.mode])
}
fn tree_at(id: &str, trace: &serde_json::Value, m: &serde_json::Value) -> String {
    let p = &trace["point"];
    let bounds = if p["low"].is_number() {
        format!(
            " · {} to {} {}",
            p["low"],
            p["high"],
            p["unit"].as_str().unwrap_or("")
        )
    } else {
        String::new()
    };
    let mut txt = format!(
        "IQMRS | {} | {}\n{}\n\n{}\n",
        format_args!(
            "{} OP{} · {} · {} · {} · revision {} · critical {}%{} · tree {} v1",
            trace["lineName"].as_str().unwrap_or(""),
            p["op"],
            id,
            p["checkpoint"].as_str().unwrap_or(""),
            p["name"].as_str().unwrap_or(""),
            trace["version"],
            p["critical"],
            bounds,
            m["key"].as_str().unwrap_or("")
        ),
        m["defect"].as_str().unwrap(),
        m["instruction"].as_str().unwrap(),
        m["question"].as_str().unwrap()
    );
    for p in m["paths"].as_array().unwrap() {
        txt.push_str(&format!("|-- {} / {}\n|   Possible cause: {}\n|   Evidence: {}\n|   Action: {}\n|   Check: {}\n",p[0].as_str().unwrap(),p[1].as_str().unwrap(),p[2].as_str().unwrap(),p[3].as_str().unwrap(),p[5].as_str().unwrap(),p[6].as_str().unwrap()))
    }
    txt + "|-- Neither fits: record a new cause and evidence for review.\n\nTraining example. Follow the approved control plan. No material release."
}
impl Job {
    pub fn test(id: usize, s: &Station, transport: String) -> Self {
        Self{id,case:0,station:s.id.clone(),event:"Routing test".into(),at:now(),to:s.rule.to.clone(),cc:copy(&s.rule,true),transport,status:"Queued".into(),error:String::new(),subject:format!("[IQMRS TEST] {} / {} / Routing test",s.label(),s.id),body:"This is a routing test for the line owner, specialist and escalation contact. No action is required.".into(),tree:tree(s),attempts:0}
    }
    pub fn new(id: usize, s: &Station, c: &Incident, event: &str) -> Self {
        let mut job = Self::test(id, s, c.transport.clone());
        job.case = c.id;
        job.to = c.route.to.clone();
        job.cc = copy(&c.route, c.escalated);
        job.event = event.into();
        let x = c.signals.last().unwrap();
        let name = c.tree["defect"].as_str().unwrap();
        job.tree = tree_at(&s.id, &x.trace, &c.tree);
        job.subject = format!(
            "[IQMRS DEMO] INC-{:04} / {} / {} / {} / {}",
            c.id,
            format_args!(
                "{} OP{}",
                x.trace["lineName"].as_str().unwrap_or(""),
                x.trace["point"]["op"]
            ),
            s.id,
            format_args!(
                "{} · {}",
                x.trace["point"]["name"].as_str().unwrap_or(""),
                name
            ),
            event
        );
        let status = match c.stage {
            0 if c.escalated => "Acknowledgement overdue. The manager has joined this thread.",
            0 => "Please acknowledge the alert and follow the approved containment plan.",
            1 => "The owner acknowledged the alert. Record containment.",
            6 => "Quality approved closure and saved a lesson.",
            _ => "Return to investigation and review the evidence.",
        };
        job.body = format!(
            "{} · {} · {}\n{} of {} inspections rejected ({:.2}%).\n\n{}\n{}\n\nThe attached failure tree lists hypotheses and checks. This exercise does not authorize any material release.",
            x.source,
            name,
            c.severity,
            x.r,
            x.n,
            100. * x.r as f64 / x.n as f64,
            status,
            c.work["owner"]
                .as_str()
                .map(|s| format!("Owner: {s}"))
                .unwrap_or_default()
        );
        job
    }
    pub fn message(&self, config: &Config) -> Result<Message> {
        let from = if self.transport == "Gmail" {
            config.sender().ok_or("Gmail is not configured.")?
        } else {
            "iqmrs@example.invalid"
        };
        let mut b = Message::builder()
            .from(from.parse().map_err(|_| "Invalid sender.")?)
            .subject(&self.subject);
        let domain = from.split('@').next_back().unwrap();
        let root = format!("<iqmrs-{}-{}@{}>", self.case, self.station, domain);
        if self.case != 0 {
            if self.event == "Quality alert" {
                b = b.message_id(Some(root));
            } else {
                b = b.in_reply_to(root.clone()).references(root);
            }
        }
        for addr in list(&self.to) {
            b = b.to(addr.parse().map_err(|_| "Invalid recipient.")?)
        }
        for addr in list(&self.cc) {
            b = b.cc(addr.parse().map_err(|_| "Invalid copy address.")?)
        }
        b.multipart(
            MultiPart::mixed()
                .singlepart(SinglePart::plain(self.body.clone()))
                .singlepart(
                    Attachment::new(format!("{}-failure-tree.txt", self.station))
                        .body(self.tree.clone(), ContentType::TEXT_PLAIN),
                ),
        )
        .map_err(|_| "Unable to build email.")
    }
    pub fn send(&self, config: &Config) -> Result<&'static str> {
        let msg = self.message(config)?;
        let relay = match self.transport.as_str() {
            "Local file" => {
                fs::create_dir_all("var/inbox")
                    .and_then(|_| {
                        fs::write(format!("var/inbox/{:06}.eml", self.id), msg.formatted())
                    })
                    .map_err(|_| "Cannot save the local message.")?;
                return Ok("Filed");
            }
            "Local SMTP" => SmtpTransport::builder_dangerous("127.0.0.1")
                .port(config.local.ok_or("Local SMTP is offline.")?),
            "Gmail" => {
                let g = config.gmail.as_ref().ok_or("Google sender unavailable.")?;
                if !list(&self.to)
                    .chain(list(&self.cc))
                    .all(|a| g.allow.iter().any(|s| s.eq_ignore_ascii_case(a)))
                {
                    return Err("A recipient is no longer approved.");
                }
                if config.oauth {
                    crate::sender::deliver(g, &msg)?;
                    return Ok("Accepted");
                }
                SmtpTransport::relay("smtp.gmail.com")
                    .map_err(|_| "Gmail TLS setup failed.")?
                    .port(465)
                    .credentials(Credentials::new(g.sender.clone(), g.password.clone()))
            }
            _ => return Err("Unknown transport."),
        };
        relay.timeout(Some(Duration::from_secs(12))).build().send(&msg).map_err(|_|"SMTP did not confirm acceptance. Check the relay, credentials and Sent folder before retrying.")?;
        Ok("Accepted")
    }
}
fn copy(r: &Rule, include: bool) -> String {
    list(&r.cc)
        .chain(list(if include { &r.manager } else { "" }))
        .collect::<Vec<_>>()
        .join(", ")
}
