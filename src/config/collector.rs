use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
pub struct CollectorConfig {
    /// Base address of the server, such as http://127.0.0.1:8790
    pub server: String,
    pub token: String,
    pub machine: String,
    #[serde(default = "default_interval")]
    pub interval_secs: u64,
    #[serde(default = "default_state")]
    pub state: String,
    #[serde(default)]
    pub profiles: Vec<Profile>,
    #[serde(default)]
    pub balances: Vec<Balance>,
}

/// A paid API account whose spend the collector reads from the provider, such as an OpenRouter key.
#[derive(Debug, Clone, Deserialize)]
pub struct Balance {
    pub provider: String,
    pub name: String,
    pub team: String,
    /// File holding the API key, so the key stays out of the config.
    pub key_file: String,
}

/// One Claude Code config directory, such as ~/.claude or ~/.claude-work.
#[derive(Debug, Clone, Deserialize)]
pub struct Profile {
    pub name: String,
    pub dir: String,
    pub account: String,
    pub team: String,
    /// For transcripts mirrored from another host: the name to file them under.
    #[serde(default)]
    pub machine: Option<String>,
    /// Files every session under one project, for tools whose sessions run in a container.
    #[serde(default)]
    pub project: Option<String>,
}

fn default_interval() -> u64 {
    5
}

fn default_state() -> String {
    "~/.local/state/token-of-time/cursor.json".into()
}
