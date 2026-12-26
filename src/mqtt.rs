//! Optional simulator round trip. The broker may echo only this run's exact next frame.
//! It cannot inject inspections or issue machine commands.
use super::*;
use model::RECIPE;
use rumqttc::{AsyncClient, Event, Incoming, MqttOptions, QoS, SubscribeReasonCode, Transport};
use std::env;
use tokio::time::{Instant, timeout_at};
const NETWORK: &str =
    "MQTTS unavailable. Check TLS trust, broker credentials and topic permissions.";
const TIMEOUT: &str = "MQTTS timed out. No new reading was recorded for the missing frame.";
const STORAGE: &str = "Could not record the MQTTS simulation.";
fn setting(k: &str) -> Option<String> {
    env::var(format!("IQMRS_MQTT_{k}"))
        .ok()
        .filter(|s| !s.trim().is_empty())
}
pub fn available() -> bool {
    setting("HOST").is_some()
        && setting("CA").is_some()
        && (setting("USER").is_some() && setting("PASSWORD").is_some()
            || setting("CERT").is_some() && setting("KEY").is_some())
}
fn options(id: &str) -> Result<MqttOptions, &'static str> {
    let host = setting("HOST").ok_or(NETWORK)?;
    let port = setting("PORT")
        .unwrap_or_else(|| "8883".into())
        .parse::<u16>()
        .ok()
        .filter(|p| *p > 0)
        .ok_or(NETWORK)?;
    let mut opts = MqttOptions::new(format!("iqmrs-{}", &id[..16]), host, port);
    let read = |name| fs::read(setting(name).ok_or(NETWORK)?).map_err(|_| NETWORK);
    let pair = if setting("CERT").is_some() || setting("KEY").is_some() {
        Some((read("CERT")?, read("KEY")?))
    } else {
        None
    };
    if setting("USER").is_some() || setting("PASSWORD").is_some() {
        opts.set_credentials(
            setting("USER").ok_or(NETWORK)?,
            setting("PASSWORD").ok_or(NETWORK)?,
        );
    } else if pair.is_none() {
        return Err(NETWORK);
    }
    opts.set_transport(Transport::tls(read("CA")?, pair, None))
        .set_keep_alive(Duration::from_secs(10))
        .set_max_packet_size(4096, 4096);
    Ok(opts)
}
fn frame(p: &Plant, id: &str) -> Option<Vec<u8>> {
    let r = p
        .run
        .as_ref()
        .filter(|r| r.running && r.mqtt.as_deref() == Some(id))?;
    let station = &p.stations[r.station];
    Some(
        json!({"source":"IQMRS simulator","run":id,"sequence":r.step+1,
        "parameter":station.id,"version":p.plan.version,
        "inspected":r.n+RECIPE["inspectionsPerTick"].as_u64()?,
        "rejected":r.r+RECIPE["rejectsPerTick"][r.step].as_u64()?})
        .to_string()
        .into_bytes(),
    )
}
fn accept(app: &App, id: &str, frame_bytes: &[u8]) -> Result<bool, &'static str> {
    app.transaction("MQTTS simulator",|p,_|{
        if frame(p,id).as_deref()!=Some(frame_bytes){return Ok((false,false));}
        p.simulator_step(&app.mail());
        let run=p.run.as_ref().unwrap();
        let records:Vec<_>=p.pending.iter().map(|(_,s,_)|s.record.clone()).collect();
        p.events.push(json!({"kind":"MQTTS echo","run":id,"sequence":run.step,"parameter":p.stations[run.station].id,"records":records}));
        Ok((run.running,true))
    }).map_err(|_|STORAGE)
}
async fn drive(app: &App, id: &str) -> Result<(), &'static str> {
    let topic = format!("iqmrs/simulator/{id}/counters");
    let (client, mut events) = AsyncClient::new(options(id)?, 8);
    let qos = QoS::AtLeastOnce;
    client.try_subscribe(&topic, qos).map_err(|_| NETWORK)?;
    let mut deadline = Instant::now() + Duration::from_secs(12);
    let mut sent = None::<Vec<u8>>;
    let mut next = None;
    loop {
        tokio::select! {
            result=timeout_at(deadline,events.poll())=>{
                match result.map_err(|_|TIMEOUT)?.map_err(|_|NETWORK)?{
                    Event::Incoming(Incoming::SubAck(ack))=>{
                        if ack.return_codes!=[SubscribeReasonCode::Success(qos)]{return Err(NETWORK)}
                        next=Some(Instant::now()+Duration::from_secs(1));
                    }
                    Event::Incoming(Incoming::Publish(msg)) if !msg.retain && msg.topic==topic && msg.qos==qos && sent.as_deref()==Some(&msg.payload[..])=>{
                        if !accept(app,id,&msg.payload)? {return Ok(())}
                        sent=None;
                        next=Some(Instant::now()+Duration::from_secs(1));
                        deadline=Instant::now()+Duration::from_secs(12);
                    }
                    _=>{}
                }
            },
            _=tokio::time::sleep_until(next.unwrap_or(deadline)), if next.is_some()=>{
                let bytes=app.update(|p|Ok((frame(p,id),false))).map_err(|_|STORAGE)?;
                let Some(bytes)=bytes else {return Ok(())};
                client.try_publish(&topic,qos,false,bytes.clone()).map_err(|_|NETWORK)?;
                sent=Some(bytes);
                next=None;
                deadline=Instant::now()+Duration::from_secs(10);
            }
        }
    }
}
pub async fn simulate(app: Shared, id: String) {
    if let Err(problem) = drive(&app, &id).await {
        let _ = app.update(|p| {
            if let Some(r) = p
                .run
                .as_mut()
                .filter(|r| r.running && r.mqtt.as_ref() == Some(&id))
            {
                r.running = false;
                r.problem = Some(problem.into());
                p.events
                    .push(json!({"kind":"MQTTS stopped","run":id,"error":problem}));
                return Ok(((), true));
            }
            Ok(((), false))
        });
    }
}
