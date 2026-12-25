use crate::model::{LAYOUT, MODES, Result, Rule, State, Station, now};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashSet;
#[derive(Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Line {
    pub name: String,
    pub count: usize,
    pub shape: String,
    pub archived: bool,
}
#[derive(Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Parameter {
    pub id: String,
    pub line: usize,
    pub op: usize,
    pub mode: usize,
    pub name: String,
    pub checkpoint: String,
    pub unit: String,
    pub low: Option<f64>,
    pub high: Option<f64>,
    pub critical: f64,
    pub base: f64,
    pub rank: usize,
    pub archived: bool,
}
#[derive(Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Plan {
    pub version: u64,
    pub lines: Vec<Line>,
    pub points: Vec<Parameter>,
}
impl Default for Plan {
    fn default() -> Self {
        let lines = LAYOUT["lines"]
            .as_array()
            .unwrap()
            .iter()
            .map(|l| Line {
                name: l["name"].as_str().unwrap().into(),
                count: l["count"].as_u64().unwrap() as usize,
                shape: "U".into(),
                archived: false,
            })
            .collect();
        let points = LAYOUT["points"]
            .as_array()
            .unwrap()
            .iter()
            .enumerate()
            .map(|(rank, p)| {
                let mode = p["mode"].as_u64().unwrap() as usize;
                let line = p["line"].as_u64().unwrap() as usize;
                let op = p["op"].as_u64().unwrap() as usize;
                Parameter {
                    id: format!("{}-0{line}", MODES[mode]["code"].as_str().unwrap()),
                    line,
                    op,
                    mode,
                    rank: op * 256 + rank,
                    name: MODES[mode]["name"].as_str().unwrap().into(),
                    checkpoint: format!("OP{op}"),
                    unit: String::new(),
                    low: None,
                    high: None,
                    critical: 2.,
                    base: MODES[mode]["base"].as_f64().unwrap(),
                    archived: false,
                }
            })
            .collect();
        Self {
            version: 1,
            lines,
            points,
        }
    }
}
fn good(v: &str) -> bool {
    !v.trim().is_empty()
        && v.trim() == v
        && v.len() <= 60
        && !v.chars().any(char::is_control)
        && !v.starts_with(['=', '+', '-', '@'])
}
impl Plan {
    pub fn trace(&self, i: usize) -> Value {
        let p = &self.points[i];
        json!({"version":self.version,"point":p,"lineName":self.lines[p.line-1].name,"treeKey":MODES[p.mode]["key"],"treeVersion":1})
    }
    pub fn valid(&self, old: &Self) -> Result<()> {
        if self.version != old.version {
            return Err("Another administrator published changes. Reload the latest version.");
        }
        if self == old {
            return Err("Change at least one setting before publishing.");
        }
        if !(old.lines.len()..=32).contains(&self.lines.len())
            || !(old.points.len()..=256).contains(&self.points.len())
        {
            return Err("Keep existing slots. Maximum 32 lines and 256 parameter records.");
        }
        let mut names = HashSet::new();
        for l in &self.lines {
            if !good(&l.name)
                || !names.insert(l.name.to_lowercase())
                || !(1..=64).contains(&l.count)
                || !matches!(l.shape.as_str(), "U" | "Straight" | "Reverse")
            {
                return Err("Check line names, layouts and station counts (1–64).");
            }
        }
        let mut ids = HashSet::new();
        let mut active = HashSet::new();
        let mut keys = HashSet::new();
        for (i, p) in self.points.iter().enumerate() {
            if old.points.get(i).is_some_and(|q| p.id != q.id)
                || p.id.is_empty()
                || p.id.len() > 48
                || !p.id.as_bytes()[0].is_ascii_alphanumeric()
                || !p.id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
                || !ids.insert(p.id.to_lowercase())
            {
                return Err("Parameter IDs must remain unique and stable.");
            }
            if !good(&p.name)
                || !good(&p.checkpoint)
                || p.line == 0
                || p.line > self.lines.len()
                || p.mode >= MODES.as_array().unwrap().len()
                || p.op == 0
                || p.op > 64
                || p.rank > 100000
            {
                return Err("Check the parameter name, checkpoint, station and tree.");
            }
            if !(p.base > 0. && p.base < p.critical && p.critical <= 100.)
                || p.unit.len() > 24
                || p.unit.chars().any(char::is_control)
                || !match (p.low, p.high) {
                    (None, None) => true,
                    (Some(a), Some(b)) => a >= -1e12 && b <= 1e12 && a < b && good(&p.unit),
                    _ => false,
                }
            {
                return Err(
                    "Use 0 < baseline < critical ≤ 100. Set both ordered tolerance bounds and a unit, or neither bound.",
                );
            }
            let l = &self.lines[p.line - 1];
            if !p.archived {
                if p.op > l.count || l.archived {
                    return Err("Move or archive checks outside the active layout.");
                }
                if !keys.insert((
                    p.line,
                    p.op,
                    p.checkpoint.to_lowercase(),
                    p.name.to_lowercase(),
                )) {
                    return Err("Duplicate parameter name at this checkpoint.");
                }
                active.insert(p.line);
            }
        }
        if active.is_empty()
            || self
                .lines
                .iter()
                .enumerate()
                .any(|(i, l)| !l.archived && !active.contains(&(i + 1)))
        {
            return Err("Keep at least one parameter on each active line.");
        }
        Ok(())
    }
}
impl State {
    pub fn configure(&mut self, cmd: &Value) -> Result<()> {
        let mut plan: Plan = serde_json::from_value(cmd["plan"].clone())
            .map_err(|_| "Invalid line configuration.")?;
        plan.valid(&self.plan)?;
        if self.run.as_ref().is_some_and(|r| r.running) {
            return Err("Stop the simulator before publishing.");
        }
        for c in self.cases.iter().filter(|c| c.stage < 6) {
            if self.plan.trace(c.station) != plan.trace(c.station) {
                return Err("Resolve the open incident before changing its checkpoint or limit.");
            }
        }
        plan.version += 1;
        for (i, p) in plan.points.iter().enumerate() {
            let trace = plan.trace(i);
            if let Some(s) = self.stations.get_mut(i) {
                s.line = p.line;
                s.op = p.op;
                s.mode = p.mode;
                s.trace = trace;
            } else {
                self.stations.push(Station {
                    id: p.id.clone(),
                    line: p.line,
                    op: p.op,
                    mode: p.mode,
                    trace,
                    samples: vec![],
                    rule: Rule {
                        to: format!("line{}@example.invalid", p.line),
                        cc: format!("{}@example.invalid", MODES[p.mode]["key"].as_str().unwrap()),
                        manager: "quality.manager@example.invalid".into(),
                        enabled: false,
                    },
                });
            }
        }
        self.plan = plan;
        Ok(())
    }
}
pub fn schema(db: &Connection) -> rusqlite::Result<()> {
    db.execute_batch("PRAGMA recursive_triggers=ON;
    CREATE TABLE IF NOT EXISTS revisions(version INTEGER PRIMARY KEY,at INTEGER NOT NULL,actor TEXT NOT NULL,reason TEXT NOT NULL,plan TEXT NOT NULL,trees TEXT NOT NULL,previous TEXT NOT NULL,digest TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS inspections(record TEXT PRIMARY KEY,parameter TEXT NOT NULL,version INTEGER NOT NULL,at INTEGER NOT NULL,sample TEXT NOT NULL,raw BLOB);
    CREATE TABLE IF NOT EXISTS quality_events(seq INTEGER PRIMARY KEY,at INTEGER NOT NULL,actor TEXT NOT NULL,kind TEXT NOT NULL,detail TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS sample_history ON inspections(parameter,at);")?;
    for table in ["revisions", "inspections", "quality_events", "access_log"] {
        for verb in ["UPDATE", "DELETE"] {
            db.execute_batch(&format!("CREATE TRIGGER IF NOT EXISTS lock_{table}_{verb} BEFORE {verb} ON {table} BEGIN SELECT RAISE(ABORT,'Protected quality record'); END;"))?;
        }
    }
    Ok(())
}
pub fn hash(data: &[u8]) -> String {
    ring::digest::digest(&ring::digest::SHA256, data)
        .as_ref()
        .iter()
        .map(|v| format!("{v:02x}"))
        .collect()
}
pub fn publish(db: &Connection, p: &Plan, actor: &str, reason: &str) -> rusqlite::Result<()> {
    let previous: String = db.query_row(
        "SELECT COALESCE((SELECT digest FROM revisions ORDER BY version DESC LIMIT 1),'')",
        [],
        |r| r.get(0),
    )?;
    let at = now();
    let plan = json!(p).to_string();
    let trees = MODES.to_string();
    let digest = hash(
        json!([p.version, at, actor, reason, plan, trees, previous])
            .to_string()
            .as_bytes(),
    );
    db.execute(
        "INSERT INTO revisions VALUES(?,?,?,?,?,?,?,?)",
        params![p.version, at, actor, reason, plan, trees, previous, digest],
    )?;
    Ok(())
}
pub fn journal(db: &Connection, p: &mut State, actor: &str) -> rusqlite::Result<()> {
    for (id, s, raw) in p.pending.drain(..) {
        db.execute(
            "INSERT INTO inspections VALUES(?,?,?,?,?,?)",
            params![
                s.record,
                id,
                s.trace["version"].as_u64(),
                s.at,
                json!(s).to_string(),
                raw
            ],
        )?;
    }
    for event in p.events.drain(..) {
        db.execute(
            "INSERT INTO quality_events(at,actor,kind,detail) VALUES(?,?,?,?)",
            params![now(), actor, event["kind"].as_str(), event.to_string()],
        )?;
    }
    Ok(())
}
pub fn history(db: &Connection) -> rusqlite::Result<Value> {
    let mut stmt = db.prepare(
        "SELECT version,at,actor,reason,plan,trees,previous,digest FROM revisions ORDER BY version",
    )?;
    let mut rows = stmt.query([])?;
    let mut prev = String::new();
    let mut entries = vec![];
    let mut valid = true;
    while let Some(r) = rows.next()? {
        let v: u64 = r.get(0)?;
        let at: i64 = r.get(1)?;
        let [actor, reason, plan, trees, previous, digest]: [String; 6] = [
            r.get(2)?,
            r.get(3)?,
            r.get(4)?,
            r.get(5)?,
            r.get(6)?,
            r.get(7)?,
        ];
        valid &= previous == prev
            && v as usize == entries.len() + 1
            && hash(
                json!([v, at, actor, reason, plan, trees, previous])
                    .to_string()
                    .as_bytes(),
            ) == digest;
        entries.push(json!({"version":v,"actor":actor,"at":at,"reason":reason,"plan":serde_json::from_str::<Value>(&plan).unwrap_or_default(),"digest":digest,"previous":previous,"trees":serde_json::from_str::<Value>(&trees).unwrap_or_default()}));
        prev = digest;
    }
    Ok(json!({"valid":valid,"entries":entries}))
}
