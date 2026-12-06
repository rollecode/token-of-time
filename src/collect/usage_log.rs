use serde_json::Value;

use crate::config::{UsageLog, expand_home, login_of};
use crate::model::{Event, Who};

pub const SOURCE: &str = "usage-log";

/// One line a program wrote for one model request:
/// `{"ts", "id", "provider", "model", "input", "output", "cache_read", "cache_write", "usd", "job", "project", "who"}`.
/// `ts` is milliseconds; `input` excludes what was read from cache.
pub fn parse_usage(line: &str, log: &UsageLog, machine: &str) -> Option<Event> {
    let v: Value = serde_json::from_str(line).ok()?;
    let n = |key: &str| v[key].as_i64().unwrap_or(0).max(0);
    let text = |key: &str| v[key].as_str().unwrap_or("").to_string();
    let project = v["project"].as_str().map(str::to_string).or_else(|| log.project.clone()).unwrap_or_default();
    let who = if v["who"] == "you" { Who::You } else { Who::Bot };

    Some(Event {
        ts: v["ts"].as_i64()?,
        machine: machine.to_string(),
        user: login_of(&log.user, &expand_home(&log.path).to_string_lossy()),
        source: SOURCE.into(),
        provider: v["provider"].as_str()?.to_string(),
        account: log.account.clone(),
        team: log.team.clone(),
        model: text("model"),
        job: text("job"),
        project,
        repo: String::new(),
        who,
        input: n("input"),
        output: n("output"),
        cache_read: n("cache_read"),
        cache_write: n("cache_write"),
        usd: v["usd"].as_f64().unwrap_or(0.0).max(0.0),
        requests: v["requests"].as_i64().unwrap_or(1).max(1),
        dedupe: format!("{}:{}", log.name, v["id"].as_str()?),
        session: String::new(),
        title: String::new(),
        tmux: String::new(),
    })
}
