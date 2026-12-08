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
    #[serde(default)]
    pub claude_ai: Vec<ClaudeAi>,
}

/// A folder of backed-up Claude.ai conversation JSON files.
#[derive(Debug, Clone, Deserialize)]
pub struct ClaudeAi {
    pub name: String,
    pub dir: String,
    pub team: String,
    #[serde(default)]
    pub account: String,
    #[serde(default)]
    pub machine: Option<String>,
    #[serde(default)]
    pub project: Option<String>,
    #[serde(default)]
    pub user: Option<String>,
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
    #[serde(default)]
    pub user: Option<String>,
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
    #[serde(default)]
    pub user: Option<String>,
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
    #[serde(default)]
    pub user: Option<String>,
}

/// A paid API account whose spend the collector reads from the provider, such as an OpenRouter key.
#[derive(Debug, Clone, Deserialize)]
pub struct Balance {
    pub provider: String,
    pub name: String,
    pub team: String,
    /// File holding the API key, so the key stays out of the config.
    pub key_file: String,
    /// For a management key: words in a key's name that make it company use.
    #[serde(default)]
    pub company_keys: Vec<String>,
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
    /// The login the sessions ran as; by default the home folder's owner or the collector's own.
    #[serde(default)]
    pub user: Option<String>,
}

fn default_interval() -> u64 {
    5
}

fn default_state() -> String {
    "~/.local/state/token-of-time/cursor.json".into()
}

const HOME_ROOTS: &[&str] = &["/home/", "/Users/"];

/// The login a folder belongs to: set explicitly, else the owner named by a home folder in its path, else whoever runs the collector.
pub fn login_of(explicit: &Option<String>, dir: &str) -> String {
    if let Some(user) = explicit {
        return user.clone();
    }
    let home = HOME_ROOTS.iter().find_map(|r| dir.strip_prefix(r)).and_then(|rest| rest.split('/').next()).filter(|u| !u.is_empty());
    match home {
        Some(user) => user.to_string(),
        None => std::env::var("USER").or_else(|_| std::env::var("USERNAME")).unwrap_or_default(),
    }
}
