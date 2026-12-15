use std::path::{Path, PathBuf};

use chrono::DateTime;
use serde_json::Value;

use crate::config::{ClaudeAi, expand_home, login_of};
use crate::model::{Event, Who};
use crate::pricing::{self, Usage};

pub const SOURCE: &str = "claude-ai";
/// Short, so a reply fetched from a live chat reaches the live rate within seconds.
pub const POLL_MS: i64 = 5_000;
const PROVIDER: &str = "claude";

/// Lists backed-up Claude.ai conversation JSON files in `dir` (or `dir/chat_conversations`).
pub fn conversation_files(dir: &Path) -> Vec<PathBuf> {
    let target = if dir.join("chat_conversations").is_dir() { dir.join("chat_conversations") } else { dir.to_path_buf() };
    let Ok(entries) = std::fs::read_dir(&target) else {
        return Vec::new();
    };
    let mut files: Vec<PathBuf> =
        entries.flatten().map(|e| e.path()).filter(|p| p.is_file() && p.extension().and_then(|e| e.to_str()) == Some("json")).collect();
    files.sort();
    files
}

fn est_tokens(chars: usize) -> i64 {
    if chars == 0 { 0 } else { (chars / 4).max(1) as i64 }
}

fn content_chars(msg: &Value) -> usize {
    let mut total = 0usize;
    let mut saw_content_text = false;
    if let Some(arr) = msg["content"].as_array() {
        for block in arr {
            if let Some(s) = block["text"].as_str() {
                total += s.chars().count();
                saw_content_text = true;
            }
            if let Some(s) = block["thinking"].as_str() {
                total += s.chars().count();
            }
            if block["type"] == "tool_use" && !block["input"].is_null() {
                total += block["input"].to_string().chars().count();
            }
        }
    }
    if !saw_content_text && let Some(s) = msg["text"].as_str() {
        total += s.chars().count();
    }
    if let Some(atts) = msg["attachments"].as_array() {
        for att in atts {
            if let Some(s) = att["extracted_content"].as_str() {
                total += s.chars().count();
            }
        }
    }
    total
}

/// Parses one Claude.ai conversation JSON export into per-reply events with estimated token counts.
pub fn parse_conversation(text: &str, cfg: &ClaudeAi, default_machine: &str) -> Vec<Event> {
    let Ok(v) = serde_json::from_str::<Value>(text) else {
        return Vec::new();
    };
    let Some(messages) = v["chat_messages"].as_array() else {
        return Vec::new();
    };
    let conv_uuid = v["uuid"].as_str().unwrap_or("").to_string();
    let title = v["name"].as_str().unwrap_or("").trim().to_string();
    let conv_model = v["model"].as_str().unwrap_or("").trim();
    let machine = cfg.machine.as_deref().unwrap_or(default_machine).to_string();
    let user = login_of(&cfg.user, &expand_home(&cfg.dir).to_string_lossy());
    let project = cfg.project.clone().unwrap_or_else(|| "claude.ai".into());

    let mut out = Vec::new();
    let mut context_tokens: i64 = 0;
    let mut pending_input: i64 = 0;

    for m in messages {
        let sender = m["sender"].as_str().unwrap_or("");
        let toks = est_tokens(content_chars(m));
        if sender == "human" {
            pending_input += toks;
            continue;
        }
        if sender != "assistant" {
            continue;
        }
        let Some(msg_uuid) = m["uuid"].as_str().filter(|s| !s.is_empty()) else {
            context_tokens += pending_input + toks;
            pending_input = 0;
            continue;
        };
        let Some(ts) = m["created_at"].as_str().and_then(|s| DateTime::parse_from_rfc3339(s).ok()).map(|d| d.timestamp_millis()) else {
            context_tokens += pending_input + toks;
            pending_input = 0;
            continue;
        };
        let model = m["model"].as_str().filter(|s| !s.is_empty()).unwrap_or(conv_model);
        let input = pending_input;
        let cache_read = context_tokens;
        let output = toks;
        let usd = if model.is_empty() { 0.0 } else { pricing::cost(model, &Usage { input, output, cache_read, ..Default::default() }) };
        out.push(Event {
            ts,
            machine: machine.clone(),
            user: user.clone(),
            source: SOURCE.into(),
            provider: PROVIDER.into(),
            account: cfg.account.clone(),
            team: cfg.team.clone(),
            model: model.to_string(),
            job: title.clone(),
            project: project.clone(),
            repo: String::new(),
            who: Who::You,
            input,
            output,
            cache_read,
            cache_write: 0,
            usd,
            requests: 1,
            dedupe: format!("claude-ai:{msg_uuid}"),
            session: conv_uuid.clone(),
            title: title.clone(),
            tmux: String::new(),
        });
        context_tokens += pending_input + output;
        pending_input = 0;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn estimates_tokens_and_context_across_turns() {
        let sample = r#"{
            "uuid": "conv-1",
            "name": "Architecture chat",
            "model": "claude-opus-5-5",
            "chat_messages": [
                {
                    "uuid": "m-1",
                    "sender": "human",
                    "created_at": "2026-12-07T08:57:45Z",
                    "content": [{"type": "text", "text": "Hello world, explain Rust ownership please."}],
                    "attachments": [{"extracted_content": "fn main() { println!(\"hi\"); }"}]
                },
                {
                    "uuid": "m-2",
                    "sender": "assistant",
                    "created_at": "2026-12-07T08:58:07Z",
                    "content": [
                        {"type": "thinking", "thinking": "Let me break down ownership clearly."},
                        {"type": "text", "text": "Every value in Rust has a single owner."}
                    ]
                },
                {
                    "uuid": "m-3",
                    "sender": "human",
                    "created_at": "2026-12-07T08:58:22Z",
                    "content": [{"type": "text", "text": "Thanks, what about borrowing?"}]
                },
                {
                    "uuid": "m-4",
                    "sender": "assistant",
                    "created_at": "2026-12-07T08:58:40Z",
                    "content": [{"type": "text", "text": "Borrowing lets you reference a value without moving it."}]
                }
            ]
        }"#;
        let cfg = ClaudeAi {
            name: "personal".into(),
            dir: "/home/alex/.local/share/claude-backup".into(),
            team: "personal".into(),
            account: "Ultra".into(),
            machine: Some("claude.ai".into()),
            project: None,
            user: Some("alex".into()),
        };
        let events = parse_conversation(sample, &cfg, "workstation");
        assert_eq!(events.len(), 2);
        assert_eq!(events[0].dedupe, "claude-ai:m-2");
        assert_eq!(events[0].source, "claude-ai");
        assert_eq!(events[0].provider, "claude");
        assert_eq!(events[0].title, "Architecture chat");
        assert_eq!(events[0].cache_read, 0);
        assert!(events[0].input > 0 && events[0].output > 0 && events[0].usd > 0.0);

        assert_eq!(events[1].dedupe, "claude-ai:m-4");
        assert_eq!(events[1].cache_read, events[0].input + events[0].output);
        assert!(events[1].input > 0 && events[1].output > 0);
    }
}
