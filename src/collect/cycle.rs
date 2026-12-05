use crate::config::{CollectorConfig, expand_home};
use crate::model::Event;

use super::claude::{Context, parse_line};
use super::cursor::Cursor;
use super::files::jsonl_files;
use super::send;
use super::tail::read_new;

/// Bytes read from one file per pass, so a large backlog goes in steps.
const CHUNK: u64 = 8 * 1024 * 1024;
const BATCH: usize = 2000;

#[derive(Debug, Default)]
pub struct Progress {
    pub events: usize,
    pub added: usize,
    /// A file still had unread bytes when the pass ended.
    pub more: bool,
}

/// One pass over every profile. A file's place moves on only after its events are sent.
pub fn run(cfg: &CollectorConfig, cursor: &mut Cursor) -> Result<Progress, String> {
    let mut progress = Progress::default();
    for profile in &cfg.profiles {
        let ctx = Context { machine: profile.machine.as_deref().unwrap_or(&cfg.machine), profile };
        for file in jsonl_files(&expand_home(&profile.dir).join("projects")) {
            let Ok(size) = std::fs::metadata(&file).map(|m| m.len()) else {
                continue;
            };
            let offset = cursor.get(&file);
            if size == offset {
                continue;
            }
            let lines = match read_new(&file, offset, CHUNK) {
                Ok(lines) => lines,
                Err(e) => {
                    tracing::warn!("Cannot read {}: {e}", file.display());
                    continue;
                }
            };
            let Some(end) = lines.last().map(|l| l.end) else {
                continue;
            };

            let events: Vec<Event> = lines.iter().filter_map(|l| parse_line(&l.text, &ctx)).collect();
            for chunk in events.chunks(BATCH) {
                progress.added += send::events(cfg, chunk)?.added;
                progress.events += chunk.len();
            }
            cursor.set(&file, end);
            progress.more |= size > end;
        }
    }
    Ok(progress)
}
