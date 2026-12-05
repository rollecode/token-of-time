use std::time::Duration;

use serde_json::{Value, json};

use crate::config::{Balance, expand_home};
use crate::model::Snapshot;

const OPENROUTER_KEY: &str = "https://openrouter.ai/api/v1/key";
const TIMEOUT: Duration = Duration::from_secs(20);
/// How often a provider is asked; its numbers move slowly and the endpoints are rate limited.
pub const POLL_MS: i64 = 10 * 60_000;
pub const KIND: &str = "spend";

/// Reads one account's spend from its provider. Only OpenRouter has an endpoint for it.
pub fn read(balance: &Balance, now: i64) -> Result<Option<Snapshot>, String> {
    if balance.provider != "openrouter" {
        return Ok(None);
    }
    let path = expand_home(&balance.key_file);
    let key = std::fs::read_to_string(&path).map_err(|e| format!("Cannot read {}: {e}", path.display()))?;
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(TIMEOUT)).build().into();
    let body: Value = agent
        .get(OPENROUTER_KEY)
        .header("Authorization", &format!("Bearer {}", key.trim()))
        .call()
        .map_err(|e| format!("Cannot read {} spend: {e}", balance.name))?
        .body_mut()
        .read_json()
        .map_err(|e| format!("Bad answer for {}: {e}", balance.name))?;
    Ok(Some(openrouter_reading(balance, &body["data"], now)))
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
