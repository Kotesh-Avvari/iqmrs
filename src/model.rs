use crate::control::Plan;
use crate::mail::{Config, Job};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::sync::LazyLock;
pub static MODES: LazyLock<Value> =
    LazyLock::new(|| serde_json::from_str(include_str!("catalog.json")).unwrap());
pub static LAYOUT: LazyLock<Value> =
    LazyLock::new(|| serde_json::from_str(include_str!("lines.json")).unwrap());
impl Station {
    pub fn label(&self) -> String {
        format!(
            "{} OP{}",
            self.trace["lineName"].as_str().unwrap_or("Line"),
            self.op
        )
    }
}
pub(crate) static RECIPE: LazyLock<Value> =
    LazyLock::new(|| serde_json::from_str(include_str!("../plc/scenario.json")).unwrap());
pub type Result<T> = std::result::Result<T, &'static str>;
pub fn now() -> i64 {
    time::OffsetDateTime::now_utc().unix_timestamp()
}
pub fn field<'a>(v: &'a Value, key: &str) -> Result<&'a str> {
    v[key]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 3000)
        .ok_or("Complete the required fields. Each entry can have up to 3,000 bytes.")
}
fn number(v: &Value, k: &str) -> Result<u32> {
    v[k].as_u64()
        .filter(|n| *n <= 1_000_000)
        .map(|n| n as u32)
        .ok_or("Enter whole numbers up to 1,000,000.")
}
fn counts(v: &Value, a: &str, b: &str) -> Result<(u32, u32)> {
    let n = number(v, a)?;
    let r = number(v, b)?;
    if n == 0 || r > n {
        return Err("Check the inspection and reject counts.");
    }
    Ok((n, r))
}
#[derive(Default, Clone, Serialize, Deserialize)]
pub struct Rule {
    pub to: String,
    pub cc: String,
    pub manager: String,
    pub enabled: bool,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Sample {
    #[serde(default)]
    pub trace: Value,
    #[serde(default)]
    pub record: String,
    #[serde(default)]
    pub engine: String,
    pub n: u32,
    pub r: u32,
    pub at: i64,
    pub status: String,
    pub source: String,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Station {
    #[serde(default)]
    pub trace: Value,
    pub id: String,
    pub mode: usize,
    pub line: usize,
    #[serde(default)]
    pub op: usize,
    pub samples: Vec<Sample>,
    pub rule: Rule,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Incident {
    #[serde(default)]
    pub tree: Value,
    pub id: usize,
    pub station: usize,
    pub stage: usize,
    pub due: i64,
    pub escalated: bool,
    pub severity: String,
    pub signals: Vec<Sample>,
    pub events: Vec<Value>,
    pub work: Value,
    pub attempts: Vec<Value>,
    pub route: Rule,
    pub transport: String,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Run {
    #[serde(default)]
    pub mqtt: Option<String>,
    #[serde(default)]
    pub problem: Option<String>,
    pub station: usize,
    pub step: usize,
    pub n: u64,
    pub r: u64,
    pub rejected: u32,
    pub running: bool,
    pub last: i64,
    pub incident: Option<usize>,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct State {
    #[serde(default)]
    pub plan: Plan,
    #[serde(skip)]
    pub pending: Vec<(String, Sample, Option<Vec<u8>>)>,
    #[serde(skip)]
    pub events: Vec<Value>,
    pub stations: Vec<Station>,
    pub cases: Vec<Incident>,
    pub jobs: Vec<Job>,
    pub run: Option<Run>,
    pub audit: Vec<Value>,
    pub revision: u64,
}
pub fn classify(mode: usize, n: u32, r: u32) -> String {
    decide(MODES[mode]["base"].as_f64().unwrap(), 2., n, r)
}
fn decide(b: f64, critical: f64, n: u32, r: u32) -> String {
    let p = 100. * r as f64 / n as f64;
    if p >= critical {
        "Critical"
    } else if p > b + 3. * (b * (100. - b) / n as f64).sqrt() {
        "Warning"
    } else {
        "Normal"
    }
    .into()
}
impl Incident {
    pub fn record(&mut self, text: &str) {
        self.events.push(json!({"at":now(),"label":text}));
    }
}
pub struct Measured {
    raw: Vec<u8>,
    n: u32,
    r: u32,
    engine: &'static str,
}
// Compute without holding the plant database lock. apply_checked checks the
// plan revision, contact confirmation and station state again at commit.
pub fn measure(cmd: &Value, p: &crate::control::Parameter) -> Result<Measured> {
    let rows = cmd["values"]
        .as_array()
        .filter(|v| !v.is_empty() && v.len() <= 1_000_000)
        .ok_or("Enter between 1 and 1,000,000 measurements.")?;

    let (Some(lo), Some(hi)) = (p.low, p.high) else {
        return Err("Define both tolerance bounds before importing readings.");
    };
    let values: Vec<f64> = rows
        .iter()
        .map(|a| {
            a.as_f64()
                .filter(|x| x.is_finite() && x.abs() <= 1e12)
                .ok_or("Invalid measurement.")
        })
        .collect::<Result<_>>()?;
    let raw = values.iter().flat_map(|v| v.to_le_bytes()).collect();
    let n = values.len() as u32;
    let (r, engine) = crate::compute::inspect(values, lo, hi);
    Ok(Measured { raw, n, r, engine })
}
impl State {
    pub fn initial() -> Self {
        let plan = Plan::default();
        let mut stations = vec![];
        let end = now();
        for (i, slot) in LAYOUT["points"].as_array().unwrap().iter().enumerate() {
            let mode = slot["mode"].as_u64().unwrap() as usize;
            let line = slot["line"].as_u64().unwrap() as usize;
            let op = slot["op"].as_u64().unwrap() as usize;
            let code = MODES[mode]["code"].as_str().unwrap();
            let samples = (0..24)
                .map(|k| {
                    let t = k as f64;
                    let a = i as f64;
                    let r = (6.0
                        + 2.15 * (0.62 * t + a * 2.6).sin()
                        + 1.35 * (t * 1.4 + 0.4 * a).sin()
                        + 0.85 * (a * 3.7 + 2.7 * t).cos())
                    .round() as u32;
                    let r = r.min(9);
                    Sample {
                        trace: plan.trace(i),
                        record: uuid::Uuid::new_v4().to_string(),
                        engine: "Example".into(),
                        n: 1000,
                        r,
                        at: end - (24 - k as i64) * 300,
                        status: classify(mode, 1000, r),
                        source: "Example history".into(),
                    }
                })
                .collect();
            let rule = Rule {
                to: format!("line{line}@example.invalid"),
                cc: format!("{}@example.invalid", MODES[mode]["key"].as_str().unwrap()),
                manager: "quality.manager@example.invalid".into(),
                enabled: false,
            };
            stations.push(Station {
                trace: plan.trace(i),
                id: format!("{code}-0{line}"),
                mode,
                line,
                op,
                samples,
                rule,
            })
        }
        Self {
            plan,
            pending: vec![],
            events: vec![],
            stations,
            cases: vec![],
            jobs: vec![],
            run: None,
            audit: vec![],
            revision: 0,
        }
    }
    // Indices identify existing incidents, subscriptions and routes. Never reorder them.
    pub fn upgrade_layout(&mut self) {
        let template = Self::initial();
        if self.stations.len() >= template.stations.len() && self.stations.iter().all(|s| s.op != 0)
        {
            return;
        }
        for (i, new) in template.stations.into_iter().enumerate() {
            if let Some(s) = self.stations.get_mut(i) {
                assert_eq!(s.id, new.id);
                if s.op == 0 {
                    s.op = new.op;
                    let last = s.samples.last().map_or(0, |p| p.at);
                    let idle = !self.cases.iter().any(|c| c.station == i && c.stage < 6);
                    if idle && last < now() - 7200 {
                        // Retain genuine samples and case evidence. Re-seed only the training period.
                        s.samples.retain(|p| p.source != "Example history");
                        s.samples.extend(new.samples);
                        s.samples.drain(..s.samples.len().saturating_sub(144));
                    }
                }
            } else {
                self.stations.push(new);
            }
        }
    }
    pub fn migrate_records(&mut self) {
        for (i, s) in self.stations.iter_mut().enumerate() {
            s.trace = self.plan.trace(i);
            for a in &mut s.samples {
                if a.record.is_empty() {
                    a.record = uuid::Uuid::new_v4().to_string();
                    a.trace = s.trace.clone();
                    a.engine = "Legacy import".into();
                }
                self.pending.push((s.id.clone(), a.clone(), None));
            }
        }
        for c in &mut self.cases {
            let s = &self.stations[c.station];
            if c.tree.is_null() {
                c.tree = MODES[s.mode].clone()
            }
            for a in &mut c.signals {
                if a.record.is_empty() {
                    if let Some(found) = s.samples.iter().find(|b| {
                        b.at == a.at
                            && b.n == a.n
                            && b.r == a.r
                            && b.status == a.status
                            && b.source == a.source
                    }) {
                        *a = found.clone()
                    } else {
                        a.record = uuid::Uuid::new_v4().to_string();
                        a.trace = s.trace.clone();
                        a.engine = "Legacy import".into();
                        self.pending.push((s.id.clone(), a.clone(), None));
                    }
                }
            }
        }
    }
    fn enqueue(&mut self, j: usize, event: &str) {
        self.events
            .push(json!({"kind":event,"incident":self.cases[j].id,"stage":self.cases[j].stage}));
        let c = &self.cases[j];
        let station = &self.stations[c.station];
        self.jobs.push(Job::new(self.jobs.len(), station, c, event))
    }
    fn sample(&mut self, i: usize, n: u32, r: u32, source: &str, config: &Config) -> Option<usize> {
        let s = &mut self.stations[i];
        let p = &self.plan.points[i];
        let status = decide(p.base, p.critical, n, r);
        let at = now();
        let x = Sample {
            trace: s.trace.clone(),
            record: uuid::Uuid::new_v4().to_string(),
            engine: "Counters".into(),
            at,
            n,
            r,
            status: status.clone(),
            source: source.into(),
        };
        self.pending.push((s.id.clone(), x.clone(), None));
        s.samples.push(x.clone());
        if s.samples.len() > 144 {
            s.samples.remove(0);
        }
        if status == "Normal" {
            return None;
        }
        if let Some(j) = self
            .cases
            .iter()
            .position(|c| c.station == i && c.stage < 6)
        {
            let c = &mut self.cases[j];
            c.signals.push(x);
            c.record("Repeat signal linked to this incident");
            let upgraded = c.severity == "Warning" && status == "Critical";
            if upgraded {
                c.severity = status;
                c.due = c.due.min(at + config.delay(false));
            }
            if c.stage >= 4 {
                c.attempts.push(c.work.clone());
                c.stage = 2;
                c.record("Repeat signal reopened investigation");
                self.enqueue(j, "Investigation reopened");
            } else if upgraded {
                self.enqueue(j, "Critical upgrade");
            }
            return Some(j);
        }
        let j = self.cases.len();
        let mut c = Incident {
            tree: MODES[s.mode].clone(),
            id: j + 45,
            station: i,
            stage: 0,
            due: at + config.delay(status == "Warning"),
            escalated: false,
            severity: status,
            signals: vec![x],
            events: vec![],
            work: json!({}),
            attempts: vec![],
            route: s.rule.clone(),
            transport: config.mode(&s.rule),
        };
        c.record("Rejection limit exceeded");
        self.cases.push(c);
        self.enqueue(j, "Quality alert");
        Some(j)
    }
    pub fn tick(&mut self, config: &Config) -> bool {
        let t = now();
        let mut changed = false;
        for j in 0..self.cases.len() {
            let c = &mut self.cases[j];
            if c.stage == 0 && !c.escalated && c.due <= t {
                c.escalated = true;
                c.record("Acknowledgement overdue. Manager added");
                self.enqueue(j, "Escalation");
                changed = true;
            }
        }
        if let Some(run) = self.run.as_mut()
            && run.running
        {
            if run.mqtt.is_some() {
                if t - run.last > 25 {
                    run.running = false;
                    run.problem =
                        Some("MQTTS timed out. Check broker connectivity and start again.".into());
                    self.events
                        .push(json!({"kind":"MQTTS timeout","run":run.mqtt}));
                    changed = true;
                }
            } else if run.last < t {
                self.simulator_step(config);
                changed = true;
            }
        }
        changed
    }
    pub(crate) fn simulator_step(&mut self, config: &Config) {
        if let Some(mut run) = self.run.take() {
            run.last = now();
            let ticks = RECIPE["windowSeconds"].as_u64().unwrap() as usize;
            let inc = RECIPE["inspectionsPerTick"].as_u64().unwrap();
            let d = RECIPE["rejectsPerTick"][run.step].as_u64().unwrap();
            run.n += inc;
            run.r += d;
            run.rejected += d as u32;
            run.step += 1;
            if run.step % ticks == 0 {
                run.incident = self
                    .sample(
                        run.station,
                        (inc * ticks as u64) as u32,
                        run.rejected,
                        if run.mqtt.is_some() {
                            "PLC simulator · MQTTS"
                        } else {
                            "PLC simulator"
                        },
                        config,
                    )
                    .map(|j| j + 45);
                run.rejected = 0;
                if run.incident.is_some()
                    || run.step >= RECIPE["rejectsPerTick"].as_array().unwrap().len()
                {
                    run.running = false
                }
            }

            self.run = Some(run);
        }
    }
    #[cfg(test)]
    pub fn apply(&mut self, cmd: &Value, admin: bool, config: &Config) -> Result<Value> {
        self.apply_checked(cmd, admin, config, None)
    }
    pub fn apply_checked(
        &mut self,
        cmd: &Value,
        admin: bool,
        config: &Config,
        measured: Option<Measured>,
    ) -> Result<Value> {
        let kind = field(cmd, "op")?;
        let index = || {
            number(cmd, "station").and_then(|n| {
                if self
                    .plan
                    .points
                    .get(n as usize)
                    .is_some_and(|p| !p.archived)
                {
                    Ok(n as usize)
                } else {
                    Err("Unknown station.")
                }
            })
        };
        let mut out = json!({});
        match kind {
            "configure" if admin => {
                self.configure(cmd)?;
                out = json!({"label":"Configuration published","version":self.plan.version})
            }
            "start" | "sample" | "measure" => {
                if (cmd.get("version").is_some() || self.plan.version > 1)
                    && cmd["version"] != self.plan.version
                {
                    return Err("Configuration changed. Recheck the current limits.");
                }
                let i = index()?;
                if self.run.as_ref().is_some_and(|r| r.running) {
                    return Err("Stop the current simulator first.");
                }
                let live = self.stations[i].rule.enabled
                    || self
                        .cases
                        .iter()
                        .any(|c| c.station == i && c.stage < 6 && c.route.enabled);
                if live && (!admin || cmd["confirm"] != true) {
                    return Err("An administrator must confirm this email-enabled sample.");
                }
                if kind == "start" {
                    self.run = Some(Run {
                        mqtt: (cmd["mqtt"] == true)
                            .then(|| uuid::Uuid::new_v4().simple().to_string()),
                        problem: None,
                        station: i,
                        step: 0,
                        n: RECIPE["initialInspected"].as_u64().unwrap(),
                        r: RECIPE["initialRejected"].as_u64().unwrap(),
                        rejected: 0,
                        running: true,
                        last: now(),
                        incident: None,
                    });
                } else if kind == "measure" {
                    let Measured { raw, n, r, engine } =
                        measured.ok_or("Re-submit the batch for inspection.")?;
                    let j = self.sample(i, n, r, "Measurement batch", config);
                    let (_, sample, blob) = self.pending.last_mut().unwrap();
                    *blob = Some(raw);
                    sample.engine = engine.into();
                    self.stations[i].samples.last_mut().unwrap().engine = engine.into();
                    if let Some(k) = j {
                        self.cases[k].signals.last_mut().unwrap().engine = engine.into();
                    }
                    out = json!({"id":j.map(|k|k+45),"n":n,"r":r,"engine":engine,"label":format!("{r} of {n} rejected · {engine}")});
                } else {
                    let (n, r) = counts(cmd, "n", "r")?;
                    out = json!({"id":self.sample(i,n,r,"Manual sample",config).map(|j|j+45)});
                }
            }
            "stop" => self.run = None,
            "route" | "test" if admin => {
                let i = index()?;
                if self.run.as_ref().is_some_and(|r| r.running) {
                    return Err("Wait for the current simulation to finish.");
                }
                let station = &mut self.stations[i];
                if kind == "route" {
                    if cmd["revision"] != self.revision {
                        return Err("Routes have changed. Refresh and try again.");
                    }
                    let rule: Rule =
                        serde_json::from_value(cmd["rule"].clone()).map_err(|_| "Invalid rule.")?;
                    config.validate(&rule)?;
                    self.events.push(json!({"kind":"Route changed","station":station.id,"previous":station.rule,"rule":rule,"version":self.plan.version}));
                    self.audit.push(json!({"at":now(),"station":station.id,"previous":station.rule,"rule":rule}));
                    station.rule = rule;
                    self.revision += 1;
                } else {
                    config.validate(&station.rule)?;
                    self.jobs.push(Job::test(
                        self.jobs.len(),
                        station,
                        config.mode(&station.rule),
                    ));
                }
            }
            "retry" if admin => {
                let job = self
                    .jobs
                    .get_mut(number(cmd, "job")? as usize)
                    .ok_or("Unknown message.")?;
                if job.status != "Failed" && job.status != "Unconfirmed" {
                    return Err("Only failed or unconfirmed messages can be retried.");
                }
                job.status = "Queued".into();
                job.error.clear();
            }
            "advance" => {
                let j = (number(cmd, "id")? as usize)
                    .checked_sub(45)
                    .ok_or("Unknown case.")?;
                let c = self.cases.get_mut(j).ok_or("Unknown case.")?;
                if c.stage != number(cmd, "stage")? as usize || c.stage >= 6 {
                    return Err("Case already changed. Refresh before recording another step.");
                }
                let v = &cmd["fields"];
                let mut notify = None;
                let stage = c.stage;
                let mut next = stage + 1;
                let mut label = [
                    "Owner acknowledged the alert",
                    "Suspect material contained",
                    "Cause confirmed with evidence",
                    "Corrective action recorded",
                    "Validation passed",
                    "Quality approved the lesson",
                ][stage];
                match stage {
                    0 => {
                        c.work["owner"] = json!(field(v, "owner")?);
                        notify = Some("Acknowledged");
                    }
                    1 => {
                        c.work["hold"] = json!(field(v, "hold")?);
                    }
                    2 => {
                        let b = number(v, "branch")? as usize;
                        if b > 2 {
                            return Err("Select a diagnostic branch.");
                        }
                        let cause = if b == 2 {
                            field(v, "cause")?
                        } else {
                            c.tree["paths"][b][2].as_str().unwrap()
                        };
                        c.work = json!({"owner":c.work["owner"],"hold":c.work["hold"],"cause":cause,"branch":b,"evidence":field(v,"evidence")?});
                    }
                    3 => {
                        c.work["action"] = json!(field(v, "action")?);
                        c.work["check"] = json!(field(v, "check")?);
                    }
                    4 => {
                        let (n, r) = counts(v, "n", "r")?;
                        let (f, g) = counts(v, "follow", "rejects")?;
                        let checks = v["checks"]
                            .as_array()
                            .filter(|a| a.len() == 4 && a.iter().all(Value::is_boolean))
                            .ok_or("Check the validation plan.")?;
                        c.work["trial"] = json!({"n":n,"r":r,"follow":f,"rejects":g,"checks":checks,"notes":field(v,"notes")?});
                        self.events.push(json!({"kind":"Validation trial","case":c.id,"trial":c.work["trial"],"trace":c.signals[0].trace}));
                        if n < 200 || f < 200 || r + g != 0 || checks.iter().any(|x| x != true) {
                            c.attempts.push(c.work.clone());
                            label = "Validation failed. Investigation reopened";
                            next = 2;
                            notify = Some("Validation failed");
                        } else {
                            let s = &mut self.stations[c.station];
                            let point = Sample {
                                trace: c.signals[0].trace.clone(),
                                record: uuid::Uuid::new_v4().to_string(),
                                engine: "Counters".into(),
                                n: f,
                                r: g,
                                at: now(),
                                status: "Normal".to_string(),
                                source: "Validation follow-up".into(),
                            };
                            self.pending.push((s.id.clone(), point.clone(), None));
                            s.samples.push(point);
                        }
                    }
                    5 if admin => {
                        if v["return"] == true {
                            c.attempts.push(c.work.clone());
                            next = 2;
                            label = "Quality returned the case for investigation";
                            notify = Some("Investigation reopened");
                        } else {
                            if v["approved"] != true {
                                return Err("Confirm Quality approval first.");
                            }
                            c.work["lesson"] = json!(field(v, "lesson")?);
                            c.work["reviewer"] = json!(field(v, "reviewer")?);
                            notify = Some("Closed");
                        }
                    }
                    _ => return Err("Administrator sign-off required."),
                }
                self.events.push(json!({"kind":"Case step","case":c.id,"from":stage,"to":next,"work":c.work,"trace":c.signals[0].trace}));
                c.stage = next;
                c.record(label);
                if let Some(event) = notify {
                    self.enqueue(j, event)
                }
                out = json!({"label":label});
            }
            _ => return Err("Unknown action or insufficient permissions."),
        }
        Ok(out)
    }
}
