mod collector;
mod server;

use std::path::Path;

use serde::de::DeserializeOwned;

pub use collector::{Antigravity, Balance, ClaudeAi, CollectorConfig, OpenWebUi, Profile, UsageLog, login_of};
pub use server::{MailConfig, ServerConfig};

pub fn load<T: DeserializeOwned>(path: &Path) -> Result<T, String> {
    let text = std::fs::read_to_string(path).map_err(|e| format!("Cannot read {}: {e}", path.display()))?;
    toml::from_str(&text).map_err(|e| format!("Bad config in {}: {e}", path.display()))
}

/// Expands a leading `~/` to the home directory.
pub fn expand_home(path: &str) -> std::path::PathBuf {
    match (path.strip_prefix("~/"), std::env::var_os("HOME")) {
        (Some(rest), Some(home)) => Path::new(&home).join(rest),
        _ => path.into(),
    }
}
