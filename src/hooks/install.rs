//! `token-of-time hooks install|remove|status`: adds the relay to the settings of each Claude Code profile in
//! the home directory (`~/.claude*/settings.json` beside a `projects` folder) and leaves everything else in those files as it was.

use std::path::{Path, PathBuf};

use serde_json::{Map, Value, json};

/// Claude Code's own limit for a hook that waits for an answer.
const WAITING_TIMEOUT_S: u64 = 120;
const NOTICE_TIMEOUT_S: u64 = 5;
/// Event, matcher, and whether the hook waits for an answer.
const EVENTS: &[(&str, Option<&str>, bool)] = &[
    ("PermissionRequest", None, true),
    ("PreToolUse", Some("AskUserQuestion"), true),
    ("Notification", None, false),
    ("Stop", None, false),
    ("StopFailure", None, false),
    ("UserPromptSubmit", None, false),
    ("SessionEnd", None, false),
];
/// How a command of ours is told apart from the user's own hooks.
const MARK: &str = " hook --config ";

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Action {
    Install,
    Remove,
    Status,
}

/// Profiles with a settings file and transcripts: `~/.claude`, `~/.claude-work` and the like, but not
/// other tools' folders that share the prefix.
fn settings_files() -> Vec<PathBuf> {
    let Some(home) = std::env::var_os("HOME") else { return vec![] };
    let mut files: Vec<PathBuf> = std::fs::read_dir(&home)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().starts_with(".claude"))
        .filter(|e| e.path().join("projects").is_dir())
        .map(|e| e.path().join("settings.json"))
        .filter(|p| p.is_file())
        .collect();
    files.sort();
    files
}

fn ours(group: &Value) -> bool {
    group["hooks"].as_array().is_some_and(|hooks| hooks.iter().any(|h| h["command"].as_str().is_some_and(|c| c.contains(MARK))))
}

fn installed(settings: &Value) -> bool {
    EVENTS.iter().all(|(event, _, _)| settings["hooks"][event].as_array().is_some_and(|groups| groups.iter().any(ours)))
}

/// The settings without our hooks, dropping events left empty.
fn without(mut settings: Value) -> Value {
    let Some(hooks) = settings.get_mut("hooks").and_then(Value::as_object_mut) else { return settings };
    for groups in hooks.values_mut() {
        if let Some(list) = groups.as_array_mut() {
            list.retain(|g| !ours(g));
        }
    }
    hooks.retain(|_, groups| groups.as_array().is_none_or(|l| !l.is_empty()));
    if hooks.is_empty() {
        settings.as_object_mut().map(|o| o.remove("hooks"));
    }
    settings
}

fn with(settings: Value, command: &str) -> Value {
    let mut settings = without(settings);
    let Some(root) = settings.as_object_mut() else { return settings };
    let hooks = root.entry("hooks").or_insert_with(|| Value::Object(Map::new()));
    let Some(hooks) = hooks.as_object_mut() else { return settings };
    for (event, matcher, waits) in EVENTS {
        let timeout = if *waits { WAITING_TIMEOUT_S } else { NOTICE_TIMEOUT_S };
        let mut group = json!({ "hooks": [{ "type": "command", "command": command, "timeout": timeout }] });
        if let Some(m) = matcher {
            group["matcher"] = json!(m);
        }
        let list = hooks.entry(*event).or_insert_with(|| json!([]));
        if let Some(list) = list.as_array_mut() {
            list.push(group);
        }
    }
    settings
}

/// Writes through a symlink to the file it points at, by way of a temporary file beside it.
fn write(path: &Path, settings: &Value) -> Result<(), String> {
    let target = std::fs::canonicalize(path).map_err(|e| format!("Cannot resolve {}: {e}", path.display()))?;
    let tmp = target.with_extension("json.token-of-time");
    let text = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())? + "\n";
    std::fs::write(&tmp, text).map_err(|e| format!("Cannot write {}: {e}", tmp.display()))?;
    std::fs::rename(&tmp, &target).map_err(|e| format!("Cannot replace {}: {e}", target.display()))
}

fn quote(path: &Path) -> String {
    format!("'{}'", path.display().to_string().replace('\'', r"'\''"))
}

/// Runs the action on each profile and prints one JSON line per profile: `{"profile", "installed"}`.
pub fn run(action: Action, config: &Path) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| format!("Cannot find this program: {e}"))?;
    let config = std::fs::canonicalize(config).map_err(|e| format!("Cannot find {}: {e}", config.display()))?;
    let command = format!("{}{MARK}{}", quote(&exe), quote(&config));
    for path in settings_files() {
        let text = std::fs::read_to_string(&path).map_err(|e| format!("Cannot read {}: {e}", path.display()))?;
        let settings: Value = serde_json::from_str(&text).map_err(|e| format!("Bad JSON in {}: {e}", path.display()))?;
        let next = match action {
            Action::Install => with(settings.clone(), &command),
            Action::Remove => without(settings.clone()),
            Action::Status => settings.clone(),
        };
        if next != settings {
            write(&path, &next)?;
        }
        let profile = path.parent().and_then(Path::file_name).map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        println!("{}", json!({ "profile": profile, "installed": installed(&next) }));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const CMD: &str = "'/bin/token-of-time' hook --config '/c.toml'";

    fn mine() -> Value {
        json!({ "model": "opus", "hooks": { "Stop": [{ "hooks": [{ "type": "command", "command": "say done" }] }] } })
    }

    #[test]
    fn install_adds_ours_once_and_keeps_the_rest() {
        let once = with(mine(), CMD);
        assert!(installed(&once));
        assert_eq!(with(once.clone(), CMD), once, "installing twice changes nothing");
        assert_eq!(once["model"], "opus");
        assert_eq!(once["hooks"]["Stop"][0]["hooks"][0]["command"], "say done");
        assert_eq!(once["hooks"]["PreToolUse"][0]["matcher"], "AskUserQuestion");
        assert_eq!(once["hooks"]["PermissionRequest"][0]["hooks"][0]["timeout"], WAITING_TIMEOUT_S);
    }

    #[test]
    fn remove_takes_only_ours() {
        let back = without(with(mine(), CMD));
        assert_eq!(back, mine());
        assert!(!installed(&back));
        assert_eq!(without(with(json!({}), CMD)), json!({}));
    }
}
