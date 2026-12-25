use serde_json::{Value, json};

use super::claude::Context;
use crate::model::Snapshot;

/// Plan limit samples a statusline hook appends beside each profile: weekly and 5-hour use in percent.
pub const LEDGER: &str = "usage-pace.jsonl";
const MS: i64 = 1000;

/// One ledger line to a plan reading, named after the account so profiles sharing it share a reading.
pub fn parse_pace(line: &str, ctx: &Context) -> Option<Snapshot> {
    let v: Value = serde_json::from_str(line).ok()?;
    let at = v["ts"].as_i64()? * MS;
    let weekly = v["w"].as_f64()?;
    let ms = |key: &str| v[key].as_i64().map(|s| s * MS);
    Some(Snapshot {
        at,
        kind: "plan".into(),
        name: format!("Claude {}", ctx.profile.account),
        team: ctx.profile.team.clone(),
        data: json!({
            "provider": "claude",
            "used": weekly.round(),
            "five_hour": v["h5"].as_f64().map(f64::round),
            "weekly_reset": ms("wr"),
            "five_hour_reset": ms("hr"),
            "model": v["model"],
            "fresh": v["fresh"],
            "profile": ctx.profile.name,
            "machine": ctx.machine,
        }),
    })
}
