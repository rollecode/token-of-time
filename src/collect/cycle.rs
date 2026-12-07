use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::config::{Antigravity, ClaudeAi, CollectorConfig, OpenWebUi, UsageLog, expand_home};
use crate::model::{Event, Snapshot};

use super::antigravity::{self, Step, parse_step};
use super::balances;
use super::claude::{Context, parse_line};
use super::claude_ai;
use super::cursor::Cursor;
use super::discover;
use super::files::jsonl_files;
use super::names;
use super::openwebui;
use super::pace::{LEDGER, parse_pace};
use super::project::Projects;
use super::send;
use super::tail::read_new;
use super::usage_log::{self, parse_usage};

/// Open WebUI is polled, not tailed: a database scan every pass would be wasted work.
const OPENWEBUI_POLL_MS: i64 = 60_000;
/// Bytes read from one file per pass, so a large backlog goes in steps.
const CHUNK: u64 = 8 * 1024 * 1024;
/// Bytes of transcript read in one pass. Past it the backlog waits, so live files are read again within seconds.
const PASS_BUDGET: u64 = 4 * CHUNK;
pub const BATCH: usize = 2000;
const SOURCE: &str = "claude-code";

#[derive(Debug, Default)]
pub struct Progress {
    pub events: usize,
    pub added: usize,
    pub readings: usize,
    /// A file still had unread bytes when the pass ended.
    pub more: bool,
}

/// One pass over every profile. A file's place moves on only after its events are sent.
pub fn run(cfg: &CollectorConfig, cursor: &mut Cursor, projects: &Projects) -> Result<Progress, String> {
    let mut progress = Progress::default();
    poll_balances(cfg, cursor, &mut progress);
    poll_discover(cfg, cursor, &mut progress);
    for log in &cfg.usage_logs {
        send_usage_log(cfg, log, cursor, &mut progress)?;
    }
    for owui in &cfg.openwebui {
        send_openwebui(cfg, owui, cursor, &mut progress);
    }
    for agy in &cfg.antigravity {
        progress.readings += send_antigravity_pace(cfg, agy, cursor);
        send_antigravity(cfg, agy, cursor, projects, &mut progress)?;
    }
    for cai in &cfg.claude_ai {
        send_claude_ai(cfg, cai, cursor, &mut progress);
    }
    let mut pending = Vec::new();
    for profile in &cfg.profiles {
        let ctx = Context { machine: profile.machine.as_deref().unwrap_or(&cfg.machine), profile, projects };
        progress.readings += send_pace(cfg, &ctx, &expand_home(&profile.dir), cursor)?;
        for file in jsonl_files(&expand_home(&profile.dir).join("projects")) {
            let Ok(meta) = std::fs::metadata(&file) else {
                continue;
            };
            let offset = cursor.get(&file);
            if meta.len() != offset {
                pending.push((file, meta, offset, profile));
            }
        }
    }

    let order: Vec<_> =
        pending.iter().map(|(_, meta, offset, _)| (meta.modified().unwrap_or(UNIX_EPOCH), meta.len().saturating_sub(*offset))).collect();
    let chosen = read_order(&order, PASS_BUDGET);
    progress.more |= chosen.len() < pending.len();
    let windows = if chosen.is_empty() { Default::default() } else { names::tmux_windows() };
    let mut names = std::collections::HashMap::new();
    for i in chosen {
        let (file, meta, offset, profile) = &pending[i];
        let (file, size, offset) = (file, meta.len(), *offset);
        let ctx = Context { machine: profile.machine.as_deref().unwrap_or(&cfg.machine), profile, projects };
        let lines = match read_new(file, offset, CHUNK) {
            Ok(lines) => lines,
            Err(e) => {
                tracing::warn!("Cannot read {}: {e}", file.display());
                continue;
            }
        };
        let Some(end) = lines.last().map(|l| l.end) else {
            continue;
        };

        let mut events: Vec<Event> = lines.iter().filter_map(|l| parse_line(&l.text, &ctx)).collect();
        for e in &mut events {
            // Another host's tmux window ids mean nothing in this machine's tmux.
            let here = profile.machine.as_deref().is_none_or(|m| m == cfg.machine);
            let windows = if here { &windows } else { &Default::default() };
            let known = names.entry(profile.name.as_str()).or_insert_with(|| names::read(&expand_home(&profile.dir), windows));
            if let Some(n) = known.get(&e.session) {
                e.title.clone_from(&n.title);
                e.tmux.clone_from(&n.tmux);
            }
        }
        for chunk in events.chunks(BATCH) {
            progress.added += send::events(cfg, SOURCE, chunk)?.added;
            progress.events += chunk.len();
        }
        cursor.set(file, end);
        progress.more |= size > end;
    }
    Ok(progress)
}

/// Which pending files to read this pass, newest first, until about `budget` bytes. Each entry is
/// (last modified, unread bytes). The newest file is always read, however large.
fn read_order(pending: &[(SystemTime, u64)], budget: u64) -> Vec<usize> {
    let mut idx: Vec<usize> = (0..pending.len()).collect();
    idx.sort_by_key(|&i| std::cmp::Reverse(pending[i].0));
    let mut spent = 0;
    idx.into_iter()
        .take_while(|&i| {
            let go = spent < budget;
            spent += pending[i].1.min(CHUNK);
            go
        })
        .collect()
}

/// The ledger is rewritten when trimmed, so offsets do not hold: it is read whole and only newer samples go.
fn send_pace(cfg: &CollectorConfig, ctx: &Context, dir: &Path, cursor: &mut Cursor) -> Result<usize, String> {
    let file = dir.join(LEDGER);
    let Ok(text) = std::fs::read_to_string(&file) else {
        return Ok(0);
    };
    let key = dir.join(format!("{LEDGER}#sent"));
    let sent = cursor.get(&key) as i64;
    let fresh: Vec<Snapshot> = text.lines().filter_map(|l| parse_pace(l, ctx)).filter(|s| s.at > sent).collect();
    let Some(newest) = fresh.iter().map(|s| s.at).max() else {
        return Ok(0);
    };
    for chunk in fresh.chunks(BATCH) {
        send::snapshots(cfg, chunk)?;
    }
    cursor.set(&key, newest as u64);
    Ok(fresh.len())
}

/// A failing provider is logged and asked again next time; it never stops transcripts going out.
fn poll_balances(cfg: &CollectorConfig, cursor: &mut Cursor, progress: &mut Progress) {
    let now = chrono::Utc::now().timestamp_millis();
    for balance in &cfg.balances {
        if balance.provider == "openrouter-management" {
            poll_openrouter_management(cfg, balance, cursor, now, progress);
            continue;
        }
        let key = Path::new(&format!("{}#{}", balances::KIND, balance.name)).to_path_buf();
        if now - (cursor.get(&key) as i64) < balances::POLL_MS {
            continue;
        }
        let reading = match balances::read(balance, now) {
            Ok(Some(r)) => r,
            Ok(None) => continue,
            Err(e) => {
                tracing::warn!("{e}");
                continue;
            }
        };
        if let Err(e) = send::snapshots(cfg, &[reading]) {
            tracing::warn!("{e}");
            continue;
        }
        cursor.set(&key, now as u64);
        progress.readings += 1;
    }
}

fn poll_openrouter_management(
    cfg: &CollectorConfig,
    balance: &crate::config::Balance,
    cursor: &mut Cursor,
    now: i64,
    progress: &mut Progress,
) {
    let keys_key = Path::new(&format!("{}#{}#keys", balances::KIND, balance.name)).to_path_buf();
    if now - (cursor.get(&keys_key) as i64) >= balances::POLL_MS {
        match balances::read_management_keys(balance, now) {
            Ok(snaps) if !snaps.is_empty() => {
                if let Err(e) = send::snapshots(cfg, &snaps) {
                    tracing::warn!("{e}");
                } else {
                    cursor.set(&keys_key, now as u64);
                    progress.readings += snaps.len();
                }
            }
            Ok(_) => cursor.set(&keys_key, now as u64),
            Err(e) => tracing::warn!("{e}"),
        }
    }

    let act_key = Path::new(&format!("{}#{}#activity", balances::KIND, balance.name)).to_path_buf();
    if now - (cursor.get(&act_key) as i64) >= balances::ACTIVITY_POLL_MS {
        match balances::read_management_activity(balance) {
            Ok(events) => {
                let mut ok = true;
                for chunk in events.chunks(BATCH) {
                    match send::events(cfg, balances::ACTIVITY_SOURCE, chunk) {
                        Ok(r) => {
                            progress.added += r.added;
                            progress.events += chunk.len();
                        }
                        Err(e) => {
                            tracing::warn!("{e}");
                            ok = false;
                            break;
                        }
                    }
                }
                if ok {
                    cursor.set(&act_key, now as u64);
                }
            }
            Err(e) => tracing::warn!("{e}"),
        }
    }
}

fn send_usage_log(cfg: &CollectorConfig, log: &UsageLog, cursor: &mut Cursor, progress: &mut Progress) -> Result<(), String> {
    let file = expand_home(&log.path);
    let Ok(size) = std::fs::metadata(&file).map(|m| m.len()) else {
        return Ok(());
    };
    let offset = cursor.get(&file);
    if size == offset {
        return Ok(());
    }
    let lines = read_new(&file, offset, CHUNK).map_err(|e| format!("Cannot read {}: {e}", file.display()))?;
    let Some(end) = lines.last().map(|l| l.end) else {
        return Ok(());
    };
    let machine = log.machine.as_deref().unwrap_or(&cfg.machine);
    let events: Vec<Event> = lines.iter().filter_map(|l| parse_usage(&l.text, log, machine)).collect();
    for chunk in events.chunks(BATCH) {
        progress.added += send::events(cfg, usage_log::SOURCE, chunk)?.added;
        progress.events += chunk.len();
    }
    cursor.set(&file, end);
    progress.more |= size > end;
    Ok(())
}

/// A database that cannot be read is logged and tried again next time.
fn send_openwebui(cfg: &CollectorConfig, owui: &OpenWebUi, cursor: &mut Cursor, progress: &mut Progress) {
    let polled = Path::new(&format!("{}#{}#polled", openwebui::SOURCE, owui.name)).to_path_buf();
    let seen = Path::new(&format!("{}#{}", openwebui::SOURCE, owui.name)).to_path_buf();
    let now = chrono::Utc::now().timestamp_millis();
    if now - (cursor.get(&polled) as i64) < OPENWEBUI_POLL_MS {
        return;
    }
    let machine = owui.machine.as_deref().unwrap_or(&cfg.machine);
    let batch = match openwebui::read_chats(owui, machine, cursor.get(&seen) as i64) {
        Ok(b) => b,
        Err(e) => {
            tracing::warn!("{e}");
            return;
        }
    };
    for chunk in batch.events.chunks(BATCH) {
        match send::events(cfg, openwebui::SOURCE, chunk) {
            Ok(r) => progress.added += r.added,
            Err(e) => {
                tracing::warn!("{e}");
                return;
            }
        }
        progress.events += chunk.len();
    }
    cursor.set(&seen, batch.newest as u64);
    if batch.more {
        progress.more = true;
        return;
    }
    cursor.set(&polled, now as u64);
}

fn send_antigravity(
    cfg: &CollectorConfig,
    agy: &Antigravity,
    cursor: &mut Cursor,
    projects: &Projects,
    progress: &mut Progress,
) -> Result<(), String> {
    let dir = expand_home(&agy.dir);
    let workspaces = antigravity::workspaces(&dir);
    let titles = antigravity::titles(&dir);
    let mut running = None;
    let machine = agy.machine.as_deref().unwrap_or(&cfg.machine);
    for file in antigravity::transcripts(&dir) {
        let Ok(size) = std::fs::metadata(&file).map(|m| m.len()) else {
            continue;
        };
        if size == cursor.get(&file) {
            continue;
        }
        let Ok(lines) = read_new(&file, cursor.get(&file), CHUNK) else {
            continue;
        };
        let Some(end) = lines.last().map(|l| l.end) else {
            continue;
        };
        let conversation = antigravity::conversation_of(&file);
        let workspace = workspaces.get(&conversation).map_or("", String::as_str);
        let running = running.get_or_insert_with(|| antigravity::running(&names::tmux_windows()));
        let title = titles.get(&conversation).map_or("", String::as_str);
        let tmux = running.get(&conversation).map_or("", String::as_str);
        let step = Step { agy, machine, conversation: &conversation, workspace, projects, title, tmux };
        let events: Vec<Event> = lines.iter().filter_map(|l| parse_step(&l.text, &step)).collect();
        for chunk in events.chunks(BATCH) {
            progress.added += send::events(cfg, antigravity::SOURCE, chunk)?.added;
            progress.events += chunk.len();
        }
        cursor.set(&file, end);
        progress.more |= size > end;
    }
    Ok(())
}

fn send_claude_ai(cfg: &CollectorConfig, cai: &ClaudeAi, cursor: &mut Cursor, progress: &mut Progress) {
    let polled = Path::new(&format!("{}#{}#polled", claude_ai::SOURCE, cai.name)).to_path_buf();
    let now = chrono::Utc::now().timestamp_millis();
    if now - (cursor.get(&polled) as i64) < claude_ai::POLL_MS {
        return;
    }
    let dir = expand_home(&cai.dir);
    let mut changed = Vec::new();
    for file in claude_ai::conversation_files(&dir) {
        let Ok(mtime) = std::fs::metadata(&file).and_then(|m| m.modified()) else {
            continue;
        };
        let stamp = mtime.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs()).max(1);
        if cursor.get(&file) != stamp {
            changed.push((file, stamp));
        }
    }
    let more = changed.len() > 400;
    let slice = if more { &changed[..400] } else { &changed[..] };
    let mut events = Vec::new();
    let mut read_files = Vec::new();
    for (file, stamp) in slice {
        let Ok(text) = std::fs::read_to_string(file) else {
            continue;
        };
        events.extend(claude_ai::parse_conversation(&text, cai, "claude.ai"));
        read_files.push((file, *stamp));
    }
    for chunk in events.chunks(BATCH) {
        match send::events(cfg, claude_ai::SOURCE, chunk) {
            Ok(r) => progress.added += r.added,
            Err(e) => {
                tracing::warn!("{e}");
                return;
            }
        }
        progress.events += chunk.len();
    }
    for (file, stamp) in read_files {
        cursor.set(file, stamp);
    }
    if more {
        progress.more = true;
        return;
    }
    cursor.set(&polled, now as u64);
}

fn send_antigravity_pace(cfg: &CollectorConfig, agy: &Antigravity, cursor: &mut Cursor) -> usize {
    if agy.machine.is_some() {
        return 0;
    }
    let key = Path::new(&format!("{}#pace#{}", antigravity::SOURCE, agy.account)).to_path_buf();
    let now = chrono::Utc::now().timestamp_millis();
    if now - (cursor.get(&key) as i64) < antigravity::PACE_POLL_MS {
        return 0;
    }
    let Some(reading) = antigravity::poll_usage(agy, &cfg.machine, now) else {
        return 0;
    };
    if let Err(e) = send::snapshots(cfg, &[reading]) {
        tracing::warn!("{e}");
        return 0;
    }
    cursor.set(&key, now as u64);
    1
}

fn poll_discover(cfg: &CollectorConfig, cursor: &mut Cursor, progress: &mut Progress) {
    let key = Path::new(&format!("{}#{}", discover::KIND, cfg.machine)).to_path_buf();
    let now = chrono::Utc::now().timestamp_millis();
    if now - (cursor.get(&key) as i64) < discover::POLL_MS {
        return;
    }
    let snap = discover::scan(cfg, now);
    if let Err(e) = send::snapshots(cfg, &[snap]) {
        tracing::warn!("{e}");
        return;
    }
    cursor.set(&key, now as u64);
    progress.readings += 1;
}

#[cfg(test)]
mod tests {
    use std::time::{Duration, SystemTime};

    use super::{CHUNK, read_order};

    #[test]
    fn fresh_files_go_first_and_backlog_waits_for_the_next_pass() {
        let now = SystemTime::now();
        let ago = |s| now - Duration::from_secs(s);
        // (last modified, unread bytes): an old backlog, a live transcript, another old backlog.
        let pending = [(ago(86_400), 3 * CHUNK), (ago(2), 900), (ago(90_000), 3 * CHUNK)];
        assert_eq!(read_order(&pending, CHUNK), vec![1, 0]);
    }
}
