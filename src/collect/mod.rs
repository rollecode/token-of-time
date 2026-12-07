mod antigravity;
mod balances;
mod claude;
mod claude_ai;
mod cursor;
mod cycle;
mod discover;
mod files;
mod names;
mod openwebui;
mod pace;
mod project;
mod send;
mod tail;
mod usage_log;

use std::path::Path;
use std::time::Duration;

use crate::config::{self, CollectorConfig};

pub use antigravity::{Step, conversation_of, parse_step};
pub use balances::openrouter_reading;
pub use claude::{Context, parse_line, provider_of};
pub use cursor::Cursor;
pub use openwebui::provider_of as openwebui_provider;
pub use pace::parse_pace;
pub use project::{HOME, Project, Projects, github_repo, resolve};
pub use tail::{Line, read_new};
pub use usage_log::parse_usage;

/// Sends new transcript lines to the server, then sleeps. While catching up on a backlog it does not sleep.
/// A machine that is closed or offline keeps its place in the cursor and sends the rest when it is back.
pub fn run(config_path: &Path, once: bool) -> Result<(), String> {
    let cfg: CollectorConfig = config::load(config_path)?;
    let cursor_path = config::expand_home(&cfg.state);
    let mut cursor = Cursor::load(&cursor_path);
    let projects = Projects::default();
    tracing::info!("Collecting {} profiles as {} into {}", cfg.profiles.len(), cfg.machine, cfg.server);

    loop {
        let progress = match cycle::run(&cfg, &mut cursor, &projects) {
            Ok(p) => p,
            Err(e) => {
                tracing::warn!("{e}");
                cycle::Progress::default()
            }
        };
        if let Err(e) = cursor.save(&cursor_path) {
            tracing::warn!("Cannot save cursor: {e}");
        }
        if progress.events > 0 {
            tracing::info!("Sent {} events, {} new", progress.events, progress.added);
        }
        if progress.readings > 0 {
            tracing::info!("Sent {} plan readings", progress.readings);
        }
        if once && !progress.more {
            return Ok(());
        }
        if !progress.more {
            std::thread::sleep(Duration::from_secs(cfg.interval_secs));
        }
    }
}
