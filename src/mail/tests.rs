use super::{Config, Gmail};
use crate::model::{State, classify, now};
use serde_json::json;

fn sandbox() -> Config {
    Config {
        gmail: None,
        local: None,
        delay: 10,
    }
}

#[test]
fn detection_and_single_escalation() {
    let mut p = State::initial();
    let cfg = sandbox();
    assert_eq!(classify(0, 400, 2), "Normal");
    assert_eq!(classify(0, 400, 7), "Warning");
    assert_eq!(classify(0, 400, 8), "Critical");
    assert!(
        p.apply(
            &json!({"op":"sample","station":0,"n":100,"r":101}),
            true,
            &cfg
        )
        .is_err()
    );
    for r in [2, 16, 16] {
        p.apply(
            &json!({"op":"sample","station":0,"n":400,"r":r}),
            false,
            &cfg,
        )
        .unwrap();
    }
    assert_eq!(p.cases.len(), 1);
    assert_eq!(p.jobs.len(), 1);
    p.cases[0].due = now() - 1;
    p.tick(&cfg);
    p.tick(&cfg);
    assert_eq!(p.jobs.len(), 2);
    assert!(!p.jobs[0].cc.contains("manager"));
    assert!(p.jobs[1].cc.contains("manager"));
}

#[test]
fn gmail_allowlist_role_and_confirmation() {
    let mut p = State::initial();
    let mut cfg = sandbox();
    let mut rule = json!({"op":"route","station":3,"revision":0,"rule":{"to":"owner@example.org","cc":"expert@example.org","manager":"lead@example.org","enabled":true}});
    assert!(p.apply(&rule, true, &cfg).is_err());
    cfg.gmail = Some(Gmail {
        sender: "sender@example.org".into(),
        password: "test-only".into(),
        allow: vec![
            "owner@example.org".into(),
            "expert@example.org".into(),
            "lead@example.org".into(),
        ],
    });
    assert!(p.apply(&rule, false, &cfg).is_err());
    p.apply(&rule, true, &cfg).unwrap();
    assert!(p.apply(&rule, true, &cfg).is_err());
    rule["revision"] = json!(1);
    rule["rule"]["cc"] = json!("other@example.org");
    assert!(p.apply(&rule, true, &cfg).is_err());
    let mut cmd = json!({"op":"sample","station":3,"n":400,"r":16});
    assert!(p.apply(&cmd, true, &cfg).is_err());
    cmd["confirm"] = json!(true);
    assert!(p.apply(&cmd, false, &cfg).is_err());
    p.apply(&cmd, true, &cfg).unwrap();
    let j = &p.jobs[0];
    assert_eq!(j.transport, "Gmail");
    assert_eq!(j.to, "owner@example.org");
    assert_eq!(j.cc, "expert@example.org");
    assert!(j.message(&cfg).is_ok());
    // Never connect to Google. Removing an approved address must reject a queued job before SMTP.
    cfg.gmail.as_mut().unwrap().allow.clear();
    assert!(j.send(&cfg).is_err());
}

#[test]
fn invalid_or_duplicate_addresses_are_rejected() {
    let cfg = sandbox();
    let mut rule = State::initial().stations[0].rule.clone();
    for cc in [
        "not-an-email",
        "a@x.org\r\nBcc: other@x.org",
        "line1@example.invalid",
    ] {
        rule.cc = cc.into();
        assert!(cfg.validate(&rule).is_err());
    }
}

#[test]
fn line_mapping_and_legacy_routes_survive_restart() {
    let mut p = State::initial();
    assert_eq!(p.stations.len(), 19);
    assert!(
        p.stations
            .iter()
            .all(|s| s.samples.iter().all(|a| a.status == "Normal"))
    );
    p.stations.truncate(12);
    for s in &mut p.stations {
        s.op = 0
    }
    p.stations[0].rule.to = "fixture@example.invalid".into();
    p.apply(
        &json!({"op":"sample","station":0,"n":400,"r":16}),
        true,
        &sandbox(),
    )
    .unwrap();
    p.upgrade_layout();
    p.upgrade_layout();
    assert_eq!(p.stations[0].rule.to, "fixture@example.invalid");
    assert_eq!(p.stations[p.cases[0].station].label(), "SPR4.1 OP11");
    assert_eq!(p.stations.len(), 19);
    assert_eq!(p.stations[14].label(), "SPR4.1 OP7");
    p.apply(
        &json!({"op":"sample","station":14,"n":400,"r":16}),
        true,
        &sandbox(),
    )
    .unwrap();
    assert!(p.jobs[1].subject.contains("SPR4.1 OP7"));
    assert!(p.jobs[1].tree.contains("WS"));
}
