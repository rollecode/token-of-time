use std::collections::HashMap;
use std::path::{Path, PathBuf};

use chrono::DateTime;
use serde_json::Value;

use super::project::Projects;
use crate::config::{Antigravity, expand_home, login_of};
use crate::model::{Event, Who};

pub const SOURCE: &str = "antigravity";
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

    Some(Event {
        ts: DateTime::parse_from_rfc3339(v["created_at"].as_str()?).ok()?.timestamp_millis(),
        machine: s.machine.to_string(),
        user: login_of(&s.agy.user, &expand_home(&s.agy.dir).to_string_lossy()),
        source: SOURCE.into(),
        provider: PROVIDER.into(),
        account: s.agy.account.clone(),
        team: s.agy.team.clone(),
        model: v["model"].as_str().unwrap_or("").to_string(),
        job: String::new(),
        project: project.name,
        repo: project.repo,
        who: Who::You,
        input: n("input_tokens"),
        output: n("output_tokens"),
        cache_read: n("cache_read_tokens"),
        cache_write: 0,
        usd: 0.0,
        dedupe: format!("agy:{}:{}", s.conversation, v["step_index"].as_i64()?),
    })
}
