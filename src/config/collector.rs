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
    #[serde(default)]
    pub usage_logs: Vec<UsageLog>,
    #[serde(default)]
    pub openwebui: Vec<OpenWebUi>,
    #[serde(default)]
    pub antigravity: Vec<Antigravity>,
}

/// The Antigravity CLI's data folder, such as ~/.gemini/antigravity-cli.
#[derive(Debug, Clone, Deserialize)]
pub struct Antigravity {
    pub dir: String,
    pub team: String,
    #[serde(default)]
    pub account: String,
    #[serde(default)]
    pub machine: Option<String>,
}

/// A JSON Lines file another program appends one line per model request to.
#[derive(Debug, Clone, Deserialize)]
pub struct UsageLog {
    pub name: String,
    pub path: String,
    pub team: String,
    #[serde(default)]
    pub account: String,
    #[serde(default)]
    pub machine: Option<String>,
    /// Project for lines that name none.
    #[serde(default)]
    pub project: Option<String>,
}

/// An Open WebUI database, read in place and never written.
#[derive(Debug, Clone, Deserialize)]
pub struct OpenWebUi {
    pub name: String,
    pub database: String,
    pub team: String,
    #[serde(default)]
    pub machine: Option<String>,
    #[serde(default)]
    pub project: Option<String>,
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
