//! `token-of-time hook`: Claude Code runs it on each hook event. It never blocks a session: with no server, no
//! answer or any error it prints nothing, and Claude Code asks in the terminal as usual.

use std::io::Read;
use std::path::Path;
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use super::reply;
use crate::config::{self, CollectorConfig};

/// A notice is fire and forget.
const SEND_TIMEOUT: Duration = Duration::from_secs(2);
/// Under the 120 s hook timeout that `hooks install` sets.
const ANSWER_BUDGET: Duration = Duration::from_secs(110);
const WAIT_TIMEOUT: Duration = Duration::from_secs(5);
const RETRY_AFTER: Duration = Duration::from_secs(1);

pub fn run(config_path: &Path) -> Result<(), String> {
    let mut raw = String::new();
    let _ = std::io::stdin().read_to_string(&mut raw);
    let Ok(mut event) = serde_json::from_str::<Value>(&raw) else { return Ok(()) };
    // Lets the widget bring this session's terminal pane to the front.
    let pane =
        std::env::var("WEZTERM_PANE").ok().filter(|s| !s.is_empty()).or_else(|| std::env::var("TMUX_PANE").ok().filter(|s| !s.is_empty()));
    if let (Some(pane), Some(map)) = (pane, event.as_object_mut()) {
        map.insert("wezterm_pane".into(), Value::String(pane));
    }
    let Ok(cfg) = config::load::<CollectorConfig>(config_path) else { return Ok(()) };
    if let Some(line) = relay(&cfg, &event) {
        println!("{line}");
    }
    Ok(())
}

fn agent(timeout: Duration) -> ureq::Agent {
    ureq::Agent::config_builder().timeout_global(Some(timeout)).build().into()
}

fn post(cfg: &CollectorConfig, path: &str, body: &Value, timeout: Duration) -> Option<Value> {
    let url = format!("{}{path}", cfg.server.trim_end_matches('/'));
    let mut res = agent(timeout).post(&url).header("Authorization", &format!("Bearer {}", cfg.token)).send_json(body).ok()?;
    res.body_mut().read_json::<Value>().ok()
}

fn relay(cfg: &CollectorConfig, event: &Value) -> Option<String> {
    let posted = post(cfg, "/api/hooks", &json!({ "machine": cfg.machine, "event": event }), SEND_TIMEOUT)?;
    let id = posted.get("id")?.as_u64()?;
    let deadline = Instant::now() + ANSWER_BUDGET;
    while Instant::now() < deadline {
        let Some(waited) = post(cfg, &format!("/api/hooks/{id}/wait"), &Value::Null, WAIT_TIMEOUT) else {
            std::thread::sleep(RETRY_AFTER);
            continue;
        };
        if waited.get("gone").is_some() {
            return None;
        }
        if let Some(decision) = waited.get("decision") {
            return reply::stdout(event, Some(decision));
        }
    }
    None
}
