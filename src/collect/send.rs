use std::time::Duration;

use serde_json::json;

use crate::config::CollectorConfig;
use crate::model::{Event, Snapshot};

const SOURCE: &str = "claude-code";
const TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, serde::Deserialize)]
pub struct Receipt {
    pub added: usize,
}

pub fn events(cfg: &CollectorConfig, events: &[Event]) -> Result<Receipt, String> {
    let url = format!("{}/api/ingest", cfg.server.trim_end_matches('/'));
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(TIMEOUT)).build().into();
    let body = json!({ "machine": cfg.machine, "source": SOURCE, "events": events });
    let mut res = agent
        .post(&url)
        .header("Authorization", &format!("Bearer {}", cfg.token))
        .send_json(&body)
        .map_err(|e| format!("Cannot send to {url}: {e}"))?;
    res.body_mut().read_json::<Receipt>().map_err(|e| format!("Bad answer from {url}: {e}"))
}

pub fn snapshots(cfg: &CollectorConfig, readings: &[Snapshot]) -> Result<(), String> {
    let url = format!("{}/api/snapshot", cfg.server.trim_end_matches('/'));
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(TIMEOUT)).build().into();
    agent
        .post(&url)
        .header("Authorization", &format!("Bearer {}", cfg.token))
        .send_json(json!({ "snapshots": readings }))
        .map_err(|e| format!("Cannot send to {url}: {e}"))?;
    Ok(())
}
