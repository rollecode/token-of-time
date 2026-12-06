use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;

use chrono::DateTime;
use serde_json::{Value, json};

use super::project::Projects;
use crate::config::{Antigravity, expand_home, login_of};
use crate::model::{Event, Snapshot, Who};
use crate::pricing::{self, Usage};

pub const SOURCE: &str = "antigravity";
pub const PACE_POLL_MS: i64 = 5 * 60_000;
const PROVIDER: &str = "gemini";

/// The per-conversation transcripts agy keeps: `brain/<conversation>/.system_generated/logs/transcript.jsonl`.
pub fn transcripts(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir.join("brain")) else {
        return Vec::new();
    };
    let mut files: Vec<PathBuf> =
        entries.flatten().map(|e| e.path().join(".system_generated/logs/transcript.jsonl")).filter(|p| p.is_file()).collect();
    files.sort();
    files
}

/// The folder each conversation was started in, from agy's prompt history.
pub fn workspaces(dir: &Path) -> HashMap<String, String> {
    let Ok(text) = std::fs::read_to_string(dir.join("history.jsonl")) else {
        return HashMap::new();
    };
    text.lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter_map(|v| Some((v["conversationId"].as_str()?.to_string(), v["workspace"].as_str()?.to_string())))
        .collect()
}

/// The conversation id is the transcript's folder under `brain`.
pub fn conversation_of(transcript: &Path) -> String {
    transcript.ancestors().nth(3).and_then(Path::file_name).map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

pub struct Step<'a> {
    pub agy: &'a Antigravity,
    pub machine: &'a str,
    pub conversation: &'a str,
    pub workspace: &'a str,
    pub projects: &'a Projects,
}

/// One transcript line to an event, if it is a model step with token counts.
pub fn parse_step(line: &str, s: &Step) -> Option<Event> {
    if !line.contains("\"input_tokens\"") {
        return None;
    }
    let v: Value = serde_json::from_str(line).ok()?;
    if v["source"] != "MODEL" {
        return None;
    }
    let n = |key: &str| v[key].as_i64().unwrap_or(0).max(0);
    let project = s.projects.of(s.workspace);
    let model = v["model"].as_str().unwrap_or("").to_string();
    let input = n("input_tokens");
    let output = n("output_tokens");
    let cache_read = n("cache_read_tokens");
    let usd = pricing::cost(&model, &Usage { input, output, cache_read, ..Default::default() });

    Some(Event {
        ts: DateTime::parse_from_rfc3339(v["created_at"].as_str()?).ok()?.timestamp_millis(),
        machine: s.machine.to_string(),
        user: login_of(&s.agy.user, &expand_home(&s.agy.dir).to_string_lossy()),
        source: SOURCE.into(),
        provider: PROVIDER.into(),
        account: s.agy.account.clone(),
        team: s.agy.team.clone(),
        model,
        job: String::new(),
        project: project.name,
        repo: project.repo,
        who: Who::You,
        input,
        output,
        cache_read,
        cache_write: 0,
        usd,
        requests: 1,
        dedupe: format!("agy:{}:{}", s.conversation, v["step_index"].as_i64()?),
        session: s.conversation.to_string(),
        title: String::new(),
        tmux: String::new(),
    })
}

/// Parses `agy usage --json` into a weekly plan snapshot matching Claude's pace schema.
pub fn parse_usage_snapshot(text: &str, agy: &Antigravity, machine: &str, now_ms: i64) -> Option<Snapshot> {
    let v: Value = serde_json::from_str(text).ok()?;
    let groups = v["command"]["data"]["groups"].as_array()?;
    let mut weekly_used = None;
    let mut weekly_reset = None;
    let mut five_hour_used = None;
    let mut five_hour_reset = None;

    for group in groups {
        let Some(buckets) = group["buckets"].as_array() else {
            continue;
        };
        for b in buckets {
            let id = b["id"].as_str().unwrap_or("");
            let Some(frac) = b["remaining_fraction"].as_f64() else {
                continue;
            };
            let used = ((1.0 - frac) * 100.0).clamp(0.0, 100.0).round();
            let reset = b["reset_time"]
                .as_str()
                .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
                .map(|dt| dt.timestamp_millis())
                .filter(|&ms| ms > 0);
            if id == "gemini-weekly" {
                weekly_used = Some(used);
                weekly_reset = reset;
            } else if id == "gemini-5h" {
                five_hour_used = Some(used);
                five_hour_reset = reset;
            }
        }
    }

    let used = weekly_used?;
    let name = if agy.account.is_empty() { "Google AI Pro".to_string() } else { agy.account.clone() };
    Some(Snapshot {
        at: now_ms,
        kind: "plan".into(),
        name,
        team: agy.team.clone(),
        data: json!({
            "provider": PROVIDER,
            "used": used,
            "five_hour": five_hour_used,
            "weekly_reset": weekly_reset,
            "five_hour_reset": five_hour_reset,
            "machine": machine,
        }),
    })
}

fn agy_bin() -> PathBuf {
    for candidate in ["~/.local/bin/agy", "~/.gemini/antigravity-cli/bin/agy"] {
        let p = expand_home(candidate);
        if p.is_file() {
            return p;
        }
    }
    PathBuf::from("agy")
}

/// Polls the local `agy` CLI for Google AI Pro weekly quota.
pub fn poll_usage(agy: &Antigravity, machine: &str, now_ms: i64) -> Option<Snapshot> {
    let out = Command::new(agy_bin()).args(["usage", "--json"]).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    parse_usage_snapshot(&text, agy, machine, now_ms)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_agy_usage_json_into_plan_snapshot() {
        let sample = r#"{"status":"SUCCESS","command":{"name":"usage","data":{"groups":[{"name":"Gemini Models","buckets":[{"id":"gemini-weekly","remaining_fraction":0.8875,"reset_time":"2026-12-12T12:50:01Z"},{"id":"gemini-5h","remaining_fraction":0.7205,"reset_time":"2026-12-05T23:22:21Z"}]}]}}}"#;
        let agy = Antigravity {
            dir: "~/.gemini/antigravity-cli".into(),
            account: "Google AI Pro".into(),
            team: "company".into(),
            machine: None,
            user: None,
        };
        let snap = parse_usage_snapshot(sample, &agy, "workstation", 1_796_498_000_000).unwrap();
        assert_eq!(snap.kind, "plan");
        assert_eq!(snap.name, "Google AI Pro");
        assert_eq!(snap.data["provider"], "gemini");
        assert_eq!(snap.data["used"], 11.0);
        assert_eq!(snap.data["five_hour"], 28.0);
        assert!(snap.data["weekly_reset"].as_i64().unwrap() > 0);
    }
}
