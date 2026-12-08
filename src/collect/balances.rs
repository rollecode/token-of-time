use std::time::Duration;

use chrono::NaiveDate;
use serde_json::{Value, json};

use crate::config::{Balance, expand_home};
use crate::model::{Event, Snapshot, Who};

const OPENROUTER_KEY: &str = "https://openrouter.ai/api/v1/key";
const OPENROUTER_KEYS: &str = "https://openrouter.ai/api/v1/keys";
const OPENROUTER_ACTIVITY: &str = "https://openrouter.ai/api/v1/activity";
const TIMEOUT: Duration = Duration::from_secs(20);
/// How often a provider is asked; its numbers move slowly and the endpoints are rate limited.
pub const POLL_MS: i64 = 10 * 60_000;
pub const ACTIVITY_POLL_MS: i64 = 60 * 60_000;
pub const KIND: &str = "spend";
pub const ACTIVITY_SOURCE: &str = "openrouter-api";

fn fetch_json(url: &str, key_file: &str, label: &str) -> Result<Value, String> {
    let path = expand_home(key_file);
    let key = std::fs::read_to_string(&path).map_err(|e| format!("Cannot read {}: {e}", path.display()))?;
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(TIMEOUT)).build().into();
    agent
        .get(url)
        .header("Authorization", &format!("Bearer {}", key.trim()))
        .call()
        .map_err(|e| format!("Cannot read {label}: {e}"))?
        .body_mut()
        .read_json()
        .map_err(|e| format!("Bad answer for {label}: {e}"))
}

/// Reads one account's spend from its provider. Only OpenRouter has an endpoint for it.
pub fn read(balance: &Balance, now: i64) -> Result<Option<Snapshot>, String> {
    if balance.provider != "openrouter" {
        return Ok(None);
    }
    let body = fetch_json(OPENROUTER_KEY, &balance.key_file, &balance.name)?;
    Ok(Some(openrouter_reading(balance, &body["data"], now)))
}

/// Reads all OpenRouter API keys via a management key into per-key spend snapshots.
pub fn read_management_keys(balance: &Balance, now: i64) -> Result<Vec<Snapshot>, String> {
    let body = fetch_json(OPENROUTER_KEYS, &balance.key_file, &balance.name)?;
    Ok(parse_management_keys(&body["data"], &balance.team, &balance.company_keys, now))
}

/// A key whose name contains one of `company_keys`, in any case, counts as company use.
pub fn parse_management_keys(data: &Value, default_team: &str, company_keys: &[String], now: i64) -> Vec<Snapshot> {
    let Some(list) = data.as_array() else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for k in list {
        let name = k["name"].as_str().unwrap_or("").trim();
        let total = k["usage"].as_f64().unwrap_or(0.0);
        if name.is_empty() || total <= 0.0 {
            continue;
        }
        let lower = name.to_lowercase();
        let company = company_keys.iter().any(|k| lower.contains(&k.to_lowercase()));
        let team = if company { "company" } else { default_team };
        out.push(Snapshot {
            at: now,
            kind: KIND.into(),
            name: format!("OpenRouter, {name}"),
            team: team.to_string(),
            data: json!({
                "provider": "openrouter",
                "currency": "USD",
                "month": k["usage_monthly"].as_f64().unwrap_or(0.0),
                "week": k["usage_weekly"].as_f64().unwrap_or(0.0),
                "today": k["usage_daily"].as_f64().unwrap_or(0.0),
                "total": total,
                "limit": k["limit"],
                "left": k["limit_remaining"],
            }),
        });
    }
    out
}

/// Reads the last 30 completed UTC days of per-model OpenRouter activity via a management key.
pub fn read_management_activity(balance: &Balance) -> Result<Vec<Event>, String> {
    let body = fetch_json(OPENROUTER_ACTIVITY, &balance.key_file, &balance.name)?;
    Ok(parse_management_activity(&body["data"], &balance.team))
}

pub fn parse_management_activity(data: &Value, team: &str) -> Vec<Event> {
    let Some(rows) = data.as_array() else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for row in rows {
        let date_str = row["date"].as_str().unwrap_or("").get(..10).unwrap_or("");
        let Ok(date) = NaiveDate::parse_from_str(date_str, "%Y-%m-%d") else {
            continue;
        };
        let Some(dt) = date.and_hms_opt(12, 0, 0) else {
            continue;
        };
        let ts = dt.and_utc().timestamp_millis();
        let prompt = row["prompt_tokens"].as_i64().unwrap_or(0).max(0);
        let cached = row["cached_tokens"].as_i64().unwrap_or(0).max(0).min(prompt);
        let output = row["completion_tokens"].as_i64().unwrap_or(0).max(0) + row["reasoning_tokens"].as_i64().unwrap_or(0).max(0);
        let usd = row["usage"].as_f64().unwrap_or(0.0).max(0.0);
        if prompt == 0 && output == 0 && usd == 0.0 {
            continue;
        }
        let model = row["model"].as_str().or_else(|| row["model_permaslug"].as_str()).unwrap_or("").to_string();
        let ep = row["endpoint_id"].as_str().filter(|s| !s.is_empty()).unwrap_or(&model);
        let dedupe = format!("or-act:{date_str}:{ep}");
        out.push(Event {
            ts,
            machine: "openrouter".into(),
            user: String::new(),
            source: ACTIVITY_SOURCE.into(),
            provider: "openrouter".into(),
            account: "OpenRouter".into(),
            team: team.to_string(),
            model,
            job: row["provider_name"].as_str().unwrap_or("").to_string(),
            project: "openrouter".into(),
            repo: String::new(),
            who: Who::You,
            input: prompt - cached,
            output,
            cache_read: cached,
            cache_write: 0,
            usd,
            requests: row["requests"].as_i64().unwrap_or(1).max(1),
            dedupe,
            session: String::new(),
            title: String::new(),
            tmux: String::new(),
        });
    }
    out
}

/// The key endpoint's usage fields are US dollars per UTC day, week and month.
pub fn openrouter_reading(balance: &Balance, d: &Value, now: i64) -> Snapshot {
    Snapshot {
        at: now,
        kind: KIND.into(),
        name: balance.name.clone(),
        team: balance.team.clone(),
        data: json!({
            "provider": balance.provider,
            "currency": "USD",
            "month": d["usage_monthly"].as_f64().unwrap_or(0.0),
            "week": d["usage_weekly"].as_f64().unwrap_or(0.0),
            "today": d["usage_daily"].as_f64().unwrap_or(0.0),
            "total": d["usage"].as_f64().unwrap_or(0.0),
            "limit": d["limit"],
            "left": d["limit_remaining"],
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_openrouter_management_activity_and_keys() {
        let act = json!([{
            "date": "2026-12-04 00:00:00",
            "model": "qwen/qwen3-vl-235b-a22b-instruct",
            "endpoint_id": "ep-1",
            "provider_name": "venice/fp8",
            "prompt_tokens": 15000,
            "cached_tokens": 1000,
            "completion_tokens": 500,
            "reasoning_tokens": 100,
            "usage": 0.05
        }]);
        let evs = parse_management_activity(&act, "personal");
        assert_eq!(evs.len(), 1);
        assert_eq!(evs[0].input, 14000);
        assert_eq!(evs[0].output, 600);
        assert_eq!(evs[0].cache_read, 1000);
        assert_eq!(evs[0].dedupe, "or-act:2026-12-04:ep-1");

        let keys = json!([
            {"name": "Invoice Bot (acme.example)", "usage": 41.55, "usage_weekly": 20.15, "usage_monthly": 20.15, "usage_daily": 0.0},
            {"name": "hobby-chat-app", "usage": 0.77, "usage_weekly": 0.16, "usage_monthly": 0.14, "usage_daily": 0.01},
            {"name": "unused", "usage": 0.0}
        ]);
        let snaps = parse_management_keys(&keys, "personal", &["ACME.example".into()], 1000);
        assert_eq!(snaps.len(), 2);
        assert_eq!(snaps[0].team, "company");
        assert_eq!(snaps[1].team, "personal");
        assert!(parse_management_keys(&keys, "personal", &[], 1000).iter().all(|s| s.team == "personal"));
    }
}
