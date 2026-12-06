use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;

use chrono::DateTime;
use serde_json::{Value, json};

use super::names::{self, Window};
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

/// Each conversation's title, as agy lists it.
pub fn titles(dir: &Path) -> HashMap<String, String> {
    let flags = rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY;
    let Ok(db) = rusqlite::Connection::open_with_flags(dir.join("conversation_summaries.db"), flags) else {
        return HashMap::new();
    };
    let Ok(mut q) = db.prepare("SELECT conversation_id, title FROM conversation_summaries WHERE title != ''") else {
        return HashMap::new();
    };
    q.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map(|rows| rows.flatten().collect()).unwrap_or_default()
}

/// The tmux place of each agy conversation running now: the conversation is the one whose files a process under the pane holds open.
pub fn running(windows: &HashMap<String, Window>) -> HashMap<String, String> {
    let children = processes();
    let mut out = HashMap::new();
    for line in names::list_panes().lines() {
        let Some((pid, tmux)) = line.split_once('\t') else {
            continue;
        };
        let Ok(pid) = pid.parse() else {
            continue;
        };
        for p in descendants(pid, &children) {
            let Ok(fds) = std::fs::read_dir(format!("/proc/{p}/fd")) else {
                continue;
            };
            let open = fds.flatten().filter_map(|f| std::fs::read_link(f.path()).ok());
            if let Some(id) = open.filter_map(|t| conversation_in(&t.to_string_lossy())).next() {
                out.insert(id, names::place(tmux, windows));
            }
        }
    }
    out
}

/// The conversation an open file belongs to: `conversations/<id>.db*` or `presence/<id>.lock`.
fn conversation_in(path: &str) -> Option<String> {
    let rest = path.split_once("antigravity-cli/")?.1;
    let file = rest.strip_prefix("conversations/").or_else(|| rest.strip_prefix("presence/"))?;
    let id = file.split('.').next()?;
    (id.len() == 36 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')).then(|| id.to_string())
}

/// Parent pid to its children, from `/proc`; empty where there is no `/proc`.
fn processes() -> HashMap<u32, Vec<u32>> {
    let mut children: HashMap<u32, Vec<u32>> = HashMap::new();
    let Ok(entries) = std::fs::read_dir("/proc") else {
        return children;
    };
    for e in entries.flatten() {
        let Ok(pid) = e.file_name().to_string_lossy().parse::<u32>() else {
            continue;
        };
        let Ok(stat) = std::fs::read_to_string(e.path().join("stat")) else {
            continue;
        };
        if let Some(ppid) = stat.rsplit_once(')').and_then(|(_, rest)| rest.split_whitespace().nth(1)?.parse().ok()) {
            children.entry(ppid).or_default().push(pid);
        }
    }
    children
}

/// A process and everything started under it.
fn descendants(root: u32, children: &HashMap<u32, Vec<u32>>) -> Vec<u32> {
    let mut out = vec![root];
    let mut i = 0;
    while i < out.len() {
        out.extend(children.get(&out[i]).into_iter().flatten());
        i += 1;
    }
    out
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
    pub title: &'a str,
    pub tmux: &'a str,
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
        title: s.title.to_string(),
        tmux: s.tmux.to_string(),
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

    #[test]
    fn open_files_name_the_conversation() {
        let id = "2ed784f6-1f1b-49c4-b642-fb8b7bd68b3f";
        assert_eq!(conversation_in(&format!("/h/.gemini/antigravity-cli/conversations/{id}.db")), Some(id.into()));
        assert_eq!(conversation_in(&format!("/h/.gemini/antigravity-cli/conversations/{id}.db-wal")), Some(id.into()));
        assert_eq!(conversation_in(&format!("/h/.gemini/antigravity-cli/presence/{id}.lock")), Some(id.into()));
        assert_eq!(conversation_in("/h/.gemini/antigravity-cli/conversation_summaries.db"), None);
        assert_eq!(conversation_in("/h/.gemini/antigravity-cli/log/cli-20261205_230403.log"), None);
    }

    #[test]
    fn a_pane_owns_every_process_under_it() {
        let children = HashMap::from([(10, vec![11, 12]), (11, vec![13]), (20, vec![21])]);
        let mut found = descendants(10, &children);
        found.sort();
        assert_eq!(found, vec![10, 11, 12, 13]);
    }

    #[test]
    fn titles_come_from_the_summaries() {
        let dir = std::env::temp_dir().join(format!("tot-agy-titles-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = rusqlite::Connection::open(dir.join("conversation_summaries.db")).unwrap();
        db.execute_batch(
            "CREATE TABLE conversation_summaries (conversation_id text, title text NOT NULL DEFAULT '');
             INSERT INTO conversation_summaries VALUES ('c1', 'Newsbot'), ('c2', '');",
        )
        .unwrap();
        drop(db);
        let titles = titles(&dir);
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(titles, HashMap::from([("c1".to_string(), "Newsbot".to_string())]));
    }
}
