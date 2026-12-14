use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

use serde::Serialize;
use serde_json::Value;
use tokio::sync::Notify;

/// A notice older than this leaves the list on its own.
const NOTICE_TTL_MS: i64 = 10 * 60 * 1000;
/// Sessions remembered for their last prompt and reply; past this the memory starts over.
const SESSIONS_MAX: usize = 500;
/// Longest "You asked" line kept.
const ASKED_MAX: usize = 160;
/// Longest message text kept on a card.
const TEXT_MAX: usize = 1200;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Permission,
    Question,
    Waiting,
    Done,
    Error,
}

/// One card for the person: a prompt a hook is holding open, or a notice.
#[derive(Clone, Debug, Serialize)]
pub struct Prompt {
    pub id: u64,
    pub at: i64,
    pub machine: String,
    pub session: String,
    pub project: String,
    pub kind: Kind,
    pub text: String,
    /// The tool asking for permission.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool: Option<String>,
    /// The session's folder, for opening a terminal there.
    pub cwd: String,
    /// The WezTerm pane the session runs in, for bringing it to the front.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pane: Option<String>,
    /// The person's last prompt in that session, so the card says what it is about.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub asked: Option<String>,
    /// AskUserQuestion's input, for the options.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub question: Option<Value>,
}

impl Prompt {
    pub fn waits(&self) -> bool {
        matches!(self.kind, Kind::Permission | Kind::Question)
    }
}

#[derive(Default)]
struct Inner {
    next: u64,
    items: Vec<Prompt>,
    decided: HashMap<u64, Value>,
    /// Each session's last prompt and last reply.
    context: HashMap<String, (String, String)>,
    /// Sessions whose last reply was dismissed or opened, so its idle notice adds no card.
    seen: HashSet<String>,
    /// Bumped by each wait from the hook, so a prompt nobody waits on any more can be dropped.
    lease: HashMap<u64, u64>,
}

/// Where a waiting hook stands.
#[derive(Debug, PartialEq)]
pub enum Waited {
    Decided(Value),
    Pending,
    Gone,
}

/// Cards live in memory: a restart drops them, and the hooks waiting on them fall back to the terminal.
#[derive(Default)]
pub struct Prompts {
    inner: Mutex<Inner>,
    pub answered: Notify,
}

fn str_of<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or_default()
}

fn clip(text: &str) -> String {
    clip_to(text, TEXT_MAX)
}

fn clip_to(text: &str, max: usize) -> String {
    let text = text.trim();
    match text.char_indices().nth(max) {
        Some((cut, _)) => format!("{}…", &text[..cut]),
        None => text.to_string(),
    }
}

/// A reply's Markdown as a short plain line: no rules, fences, box drawing, heading marks or backticks.
fn plain(text: &str) -> String {
    let mut fenced = false;
    let mut words = Vec::new();
    for line in text.lines() {
        let line = line.trim();
        if line.starts_with("```") {
            fenced = !fenced;
            continue;
        }
        let line = line.trim_start_matches(['#', '>', '*', '-', '│', '┌', '└', '─', ' ']).trim();
        if fenced || line.is_empty() || line.chars().all(|c| "-=_*─".contains(c)) {
            continue;
        }
        words.push(line.replace(['`', '*'], ""));
    }
    clip(&words.join(" "))
}

fn tool_text(input: &Value) -> String {
    ["command", "file_path", "url", "pattern", "description"]
        .iter()
        .find_map(|k| input.get(*k).and_then(Value::as_str))
        .map(clip)
        .unwrap_or_default()
}

/// What a hook event shows, if anything.
pub fn card_of(event: &Value) -> Option<(Kind, String, Option<String>, Option<Value>)> {
    let tool = str_of(event, "tool_name");
    match str_of(event, "hook_event_name") {
        "PermissionRequest" => {
            let input = event.get("tool_input").cloned().unwrap_or(Value::Null);
            Some((Kind::Permission, tool_text(&input), Some(tool.to_string()), None))
        }
        "PreToolUse" if tool == "AskUserQuestion" => {
            let input = event.get("tool_input").cloned()?;
            let first = input.pointer("/questions/0/question").and_then(Value::as_str).unwrap_or_default();
            Some((Kind::Question, clip(first), None, Some(input)))
        }
        "Notification" => match str_of(event, "notification_type") {
            "idle_prompt" | "elicitation_dialog" | "agent_needs_input" => Some((Kind::Waiting, clip(str_of(event, "message")), None, None)),
            _ => None,
        },
        "Stop" => Some((Kind::Done, plain(str_of(event, "last_assistant_message")), None, None)),
        "StopFailure" => Some((Kind::Error, clip(str_of(event, "error")), None, None)),
        _ => None,
    }
}

fn remember(context: &mut HashMap<String, (String, String)>, session: &str, event: &Value) {
    if context.len() > SESSIONS_MAX {
        context.clear();
    }
    match str_of(event, "hook_event_name") {
        "UserPromptSubmit" => {
            let entry = context.entry(session.to_string()).or_default();
            *entry = (clip_to(&plain(str_of(event, "prompt")), ASKED_MAX), String::new());
        }
        "Stop" => context.entry(session.to_string()).or_default().1 = plain(str_of(event, "last_assistant_message")),
        "SessionEnd" => {
            context.remove(session);
        }
        _ => {}
    }
}

fn project_of(cwd: &str) -> String {
    cwd.trim_end_matches('/').rsplit('/').next().unwrap_or_default().to_string()
}

impl Prompts {
    /// Records a hook event. Any event from a session clears that session's notices: it has moved on.
    pub fn add(&self, machine: &str, event: &Value, now: i64) -> Option<Prompt> {
        let session = str_of(event, "session_id");
        let mut inner = self.inner.lock().unwrap();
        inner.items.retain(|p| p.waits() || (p.session != session && now - p.at < NOTICE_TTL_MS));
        remember(&mut inner.context, session, event);
        if matches!(str_of(event, "hook_event_name"), "UserPromptSubmit" | "Stop" | "SessionEnd") {
            inner.seen.remove(session);
        }
        let (kind, mut text, tool, question) = card_of(event)?;
        if kind == Kind::Waiting && inner.seen.contains(session) {
            return None;
        }
        let (asked, reply) = inner.context.get(session).cloned().unwrap_or_default();
        // Claude Code's own wait message says nothing; the reply it waits after does.
        if kind == Kind::Waiting && !reply.is_empty() {
            text = reply;
        }
        inner.next += 1;
        let prompt = Prompt {
            id: inner.next,
            at: now,
            machine: machine.to_string(),
            session: session.to_string(),
            project: project_of(str_of(event, "cwd")),
            kind,
            text,
            tool,
            asked: (!asked.is_empty()).then_some(asked),
            cwd: str_of(event, "cwd").to_string(),
            pane: Some(str_of(event, "wezterm_pane").to_string()).filter(|p| !p.is_empty()),
            question,
        };
        inner.items.push(prompt.clone());
        Some(prompt)
    }

    pub fn list(&self, now: i64) -> Vec<Prompt> {
        let inner = self.inner.lock().unwrap();
        inner.items.iter().filter(|p| p.waits() || now - p.at < NOTICE_TTL_MS).cloned().collect()
    }

    /// Keeps the answer for the waiting hook. False when no prompt waits on that card or it has one.
    pub fn answer(&self, id: u64, decision: Value) -> bool {
        let mut inner = self.inner.lock().unwrap();
        let waits = inner.items.iter().any(|p| p.id == id && p.waits());
        if !waits || inner.decided.contains_key(&id) {
            return false;
        }
        inner.decided.insert(id, decision);
        drop(inner);
        self.answered.notify_waiters();
        true
    }

    /// The answer, once there is one; the card then goes.
    pub fn take(&self, id: u64) -> Waited {
        let mut inner = self.inner.lock().unwrap();
        if let Some(decision) = inner.decided.remove(&id) {
            inner.items.retain(|p| p.id != id);
            inner.lease.remove(&id);
            return Waited::Decided(decision);
        }
        if inner.items.iter().any(|p| p.id == id) { Waited::Pending } else { Waited::Gone }
    }

    pub fn renew(&self, id: u64) -> u64 {
        let mut inner = self.inner.lock().unwrap();
        let lease = inner.lease.entry(id).or_default();
        *lease += 1;
        *lease
    }

    /// Drops the prompt when no wait came after `lease`: its hook is gone, answered in the terminal.
    pub fn expire(&self, id: u64, lease: u64) -> bool {
        let current = self.inner.lock().unwrap().lease.get(&id).copied();
        current == Some(lease) && self.remove(id)
    }

    /// Drops a card. True when there was one.
    pub fn remove(&self, id: u64) -> bool {
        let mut inner = self.inner.lock().unwrap();
        inner.decided.remove(&id);
        inner.lease.remove(&id);
        if let Some(session) = inner.items.iter().find(|p| p.id == id).map(|p| p.session.clone()) {
            if inner.seen.len() > SESSIONS_MAX {
                inner.seen.clear();
            }
            inner.seen.insert(session);
        }
        let before = inner.items.len();
        inner.items.retain(|p| p.id != id);
        inner.items.len() != before
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_session_moving_on_clears_its_notices_but_not_its_prompts() {
        let p = Prompts::default();
        p.add("m", &json!({"hook_event_name": "Stop", "session_id": "a", "last_assistant_message": "Done"}), 0);
        let asked = p
            .add(
                "m",
                &json!({"hook_event_name": "PermissionRequest", "session_id": "a", "tool_name": "Bash", "tool_input": {"command": "ls"}}),
                1,
            )
            .unwrap();
        p.add("m", &json!({"hook_event_name": "Stop", "session_id": "b", "cwd": "/x/proj"}), 2);
        assert_eq!(p.list(3).len(), 2, "the permission request moved session a on");
        p.add("m", &json!({"hook_event_name": "UserPromptSubmit", "session_id": "a"}), 4);
        let left: Vec<_> = p.list(5).into_iter().map(|c| c.id).collect();
        assert_eq!(left, vec![asked.id, 3]);
        assert_eq!(p.list(5)[1].project, "proj");
        assert!(p.list(NOTICE_TTL_MS + 3).iter().all(Prompt::waits));
    }

    #[test]
    fn an_answer_reaches_the_waiting_hook_once() {
        let p = Prompts::default();
        let card = p.add("m", &json!({"hook_event_name": "PermissionRequest", "session_id": "a", "tool_name": "Bash"}), 0).unwrap();
        assert_eq!(p.take(card.id), Waited::Pending);
        assert!(p.answer(card.id, json!("allow")));
        assert!(!p.answer(card.id, json!("deny")));
        assert_eq!(p.take(card.id), Waited::Decided(json!("allow")));
        assert_eq!(p.take(card.id), Waited::Gone);
    }

    #[test]
    fn a_prompt_without_a_waiting_hook_expires() {
        let p = Prompts::default();
        let card = p.add("m", &json!({"hook_event_name": "PermissionRequest", "session_id": "a"}), 0).unwrap();
        let first = p.renew(card.id);
        let second = p.renew(card.id);
        assert!(!p.expire(card.id, first));
        assert!(p.expire(card.id, second));
        assert!(p.list(1).is_empty());
    }

    #[test]
    fn notices_take_no_answer() {
        let p = Prompts::default();
        let card = p.add("m", &json!({"hook_event_name": "Stop", "session_id": "a"}), 0).unwrap();
        assert!(!p.answer(card.id, json!("allow")));
    }

    #[test]
    fn cards_carry_the_session_context() {
        let p = Prompts::default();
        p.add("m", &json!({"hook_event_name": "UserPromptSubmit", "session_id": "a", "prompt": "Fix the **login** page"}), 0);
        p.add("m", &json!({"hook_event_name": "Stop", "session_id": "a", "last_assistant_message": "Fixed it."}), 1);
        let waiting = p.add("m", &json!({"hook_event_name": "Notification", "session_id": "a", "notification_type": "idle_prompt", "message": "Claude is waiting for your input"}), 2).unwrap();
        assert_eq!(waiting.asked.as_deref(), Some("Fix the login page"));
        assert_eq!(waiting.text, "Fixed it.");
    }

    #[test]
    fn a_dismissed_reply_does_not_come_back_as_waiting() {
        let p = Prompts::default();
        let done =
            p.add("m", &json!({"hook_event_name": "Stop", "session_id": "a", "last_assistant_message": "Nothing urgent."}), 0).unwrap();
        assert!(p.remove(done.id));
        let idle = json!({"hook_event_name": "Notification", "session_id": "a", "notification_type": "idle_prompt", "message": "Claude is waiting for your input"});
        assert!(p.add("m", &idle, 1).is_none());
        p.add("m", &json!({"hook_event_name": "Stop", "session_id": "a", "last_assistant_message": "Deploy failed."}), 2);
        assert!(p.add("m", &idle, 3).is_some());
    }

    #[test]
    fn a_reply_shows_as_plain_text() {
        let reply = "---\n\n## Changes\n\nBoth are **built**.\n\n```\n┌─ Tasks\n│ #9 pending\n└─\n```\n\nRun `make`.";
        assert_eq!(plain(reply), "Changes Both are built. Run make.");
    }

    #[test]
    fn only_questions_and_permission_wait() {
        let ask =
            json!({"hook_event_name": "PreToolUse", "tool_name": "AskUserQuestion", "tool_input": {"questions": [{"question": "Which?"}]}});
        assert_eq!(card_of(&ask).unwrap().0, Kind::Question);
        assert!(card_of(&json!({"hook_event_name": "PreToolUse", "tool_name": "Bash"})).is_none());
        assert!(card_of(&json!({"hook_event_name": "Notification", "notification_type": "permission_prompt"})).is_none());
        assert_eq!(card_of(&json!({"hook_event_name": "StopFailure", "error": "overloaded"})).unwrap().0, Kind::Error);
    }
}
