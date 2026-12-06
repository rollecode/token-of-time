//! What each running Claude Code session is called: its own name and where it runs in tmux.

use std::collections::HashMap;
use std::path::Path;
use std::process::Command;

use serde_json::Value;

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Names {
    pub title: String,
    pub tmux: String,
}

/// A tmux window: the session it is in, and its name when someone named it by hand.
#[derive(Debug, PartialEq)]
pub struct Window {
    session: String,
    name: Option<String>,
}

/// Every tmux window of this login, by id; empty when no tmux server runs.
pub fn tmux_windows() -> HashMap<String, Window> {
    windows(&list_windows())
}

/// Session id to names, from the record Claude Code keeps in `<dir>/sessions` for each running session.
/// One profile folder only: the same session can run under two profiles, each in its own window.
pub fn read(dir: &Path, windows: &HashMap<String, Window>) -> HashMap<String, Names> {
    let mut out = HashMap::new();
    for entry in std::fs::read_dir(dir.join("sessions")).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.extension().is_none_or(|x| x != "json") {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(&path) else {
            continue;
        };
        if let Some((id, names)) = parse(&text, windows) {
            out.insert(id, names);
        }
    }
    out
}

fn parse(text: &str, windows: &HashMap<String, Window>) -> Option<(String, Names)> {
    let v: Value = serde_json::from_str(text).ok()?;
    let id = v["sessionId"].as_str()?.to_string();
    // A derived name is the folder's, which the project column already shows.
    let title = if v["nameSource"] == "user" { v["name"].as_str().unwrap_or("").to_string() } else { String::new() };
    let tmux = v["tmux"].as_str().map(|t| place(t, windows)).unwrap_or_default();
    Some((id, Names { title, tmux }))
}

/// `usage:@30.%31` to `usage`, or to `usage:notes` when window @30 was named notes by hand.
pub(super) fn place(tmux: &str, windows: &HashMap<String, Window>) -> String {
    let (session, rest) = tmux.split_once(':').unwrap_or((tmux, ""));
    let id = rest.split('.').next().unwrap_or("");
    match windows.get(id) {
        Some(Window { session, name: Some(name) }) => format!("{session}:{name}"),
        Some(Window { session, name: None }) => session.clone(),
        None => session.to_string(),
    }
}

/// Every tmux pane of this login as `pid<TAB>session:@window.%pane`, or nothing when no tmux server runs.
pub(super) fn list_panes() -> String {
    tmux(&["list-panes", "-a", "-F", "#{pane_pid}\t#{session_name}:#{window_id}.#{pane_id}"])
}

const LIST_FORMAT: &str = "#{window_id}\t#{session_name}\t#{automatic-rename}\t#{window_name}";

/// Every tmux window of this login, or nothing when no tmux server runs.
fn list_windows() -> String {
    tmux(&["list-windows", "-a", "-F", LIST_FORMAT])
}

fn tmux(args: &[&str]) -> String {
    Command::new("tmux")
        .args(args)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default()
}

fn windows(listing: &str) -> HashMap<String, Window> {
    listing
        .lines()
        .filter_map(|line| {
            let mut parts = line.splitn(4, '\t');
            let (id, session, auto, name) = (parts.next()?, parts.next()?, parts.next()?, parts.next()?);
            let name = (auto == "0").then(|| name.to_string());
            Some((id.to_string(), Window { session: session.to_string(), name }))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_come_from_the_record_and_tmux() {
        let windows = windows("@30\tusage\t0\tclaude-personal\n@3\tbg3\t1\tclaude\n");
        let record = r#"{"sessionId":"s1","name":"usage","nameSource":"user","tmux":"usage:@30.%31"}"#;
        assert_eq!(parse(record, &windows), Some(("s1".into(), Names { title: "usage".into(), tmux: "usage:claude-personal".into() })));

        let auto = r#"{"sessionId":"s2","name":"bg3","nameSource":"user","tmux":"bg3:@3.%3"}"#;
        assert_eq!(parse(auto, &windows).unwrap().1.tmux, "bg3");

        let derived = r#"{"sessionId":"s3","name":"projects-00","nameSource":"derived"}"#;
        assert_eq!(parse(derived, &windows).unwrap().1, Names::default());
    }

    #[test]
    fn without_tmux_the_record_names_the_session() {
        assert_eq!(place("old:@9.%9", &HashMap::new()), "old");
    }
}
