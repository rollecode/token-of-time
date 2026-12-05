use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use crate::config::{CollectorConfig, expand_home};
use crate::model::Snapshot;

pub const KIND: &str = "discover";
pub const POLL_MS: i64 = 30 * 60_000;

/// Scans common local AI tool paths and reports any that are not yet configured in `cfg`.
pub fn scan(cfg: &CollectorConfig, now: i64) -> Snapshot {
    let home = expand_home("~");
    let configured = configured_paths(cfg);
    let found = find_in_home(&home, &configured);
    Snapshot {
        at: now,
        kind: KIND.into(),
        name: cfg.machine.clone(),
        team: "personal".into(),
        data: json!({
            "machine": cfg.machine,
            "unconfigured": found,
        }),
    }
}

fn canonical_or_raw(p: &Path) -> PathBuf {
    std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf())
}

fn configured_paths(cfg: &CollectorConfig) -> HashSet<PathBuf> {
    let mut set = HashSet::new();
    for p in &cfg.profiles {
        set.insert(canonical_or_raw(&expand_home(&p.dir)));
    }
    for l in &cfg.usage_logs {
        set.insert(canonical_or_raw(&expand_home(&l.path)));
    }
    for o in &cfg.openwebui {
        set.insert(canonical_or_raw(&expand_home(&o.database)));
    }
    for a in &cfg.antigravity {
        set.insert(canonical_or_raw(&expand_home(&a.dir)));
    }
    set
}

fn find_in_home(home: &Path, configured: &HashSet<PathBuf>) -> Vec<Value> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let mut check = |kind: &str, path: PathBuf| {
        if !path.exists() {
            return;
        }
        let canon = canonical_or_raw(&path);
        if configured.contains(&canon) || !seen.insert(canon) {
            return;
        }
        out.push(json!({
            "kind": kind,
            "path": path.to_string_lossy(),
        }));
    };

    // Any ~/.claude* folder containing a projects/ directory.
    if let Ok(entries) = std::fs::read_dir(home) {
        for entry in entries.flatten() {
            let name = entry.file_name();
            let s = name.to_string_lossy();
            if s.starts_with(".claude") && entry.path().join("projects").is_dir() {
                check("claude-code", entry.path());
            }
        }
    }

    // Known local AI tools and logs.
    let candidates: &[(&str, &str)] = &[
        ("codex", ".codex/sessions"),
        ("opencode", ".local/share/opencode"),
        ("cursor", ".cursor"),
        ("continue", ".continue"),
        ("antigravity", ".gemini/antigravity-cli"),
        ("lobby", ".config/lobby/ai-usage.jsonl"),
        ("aider", ".aider.chat.history.md"),
    ];
    for (kind, rel) in candidates {
        check(kind, home.join(rel));
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_unconfigured_claude_and_skips_configured() {
        let base = std::env::temp_dir().join(format!("tot-discover-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let c1 = base.join(".claude");
        let c2 = base.join(".claude-extra");
        std::fs::create_dir_all(c1.join("projects")).unwrap();
        std::fs::create_dir_all(c2.join("projects")).unwrap();

        let mut configured = HashSet::new();
        configured.insert(canonical_or_raw(&c1));

        let found = find_in_home(&base, &configured);
        let _ = std::fs::remove_dir_all(&base);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0]["kind"], "claude-code");
        assert!(found[0]["path"].as_str().unwrap().ends_with(".claude-extra"));
    }
}
