use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Who {
    You,
    Bot,
}

impl Who {
    pub fn as_str(self) -> &'static str {
        match self {
            Who::You => "you",
            Who::Bot => "bot",
        }
    }

    pub fn parse(s: &str) -> Who {
        if s == "you" { Who::You } else { Who::Bot }
    }
}

fn one_request() -> i64 {
    1
}

/// One model request (or a daily rollup when `requests > 1`). `ts` is milliseconds since the epoch, UTC.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Event {
    pub ts: i64,
    pub machine: String,
    /// The login on that machine, such as rolle; empty when unknown.
    #[serde(default)]
    pub user: String,
    pub source: String,
    pub provider: String,
    #[serde(default)]
    pub account: String,
    pub team: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub job: String,
    #[serde(default)]
    pub project: String,
    /// `owner/name` on GitHub, empty when unknown.
    #[serde(default)]
    pub repo: String,
    pub who: Who,
    #[serde(default)]
    pub input: i64,
    #[serde(default)]
    pub output: i64,
    #[serde(default)]
    pub cache_read: i64,
    #[serde(default)]
    pub cache_write: i64,
    #[serde(default)]
    pub usd: f64,
    #[serde(default = "one_request")]
    pub requests: i64,
    pub dedupe: String,
    /// The agent session or conversation it belongs to; empty when the source has none.
    #[serde(default)]
    pub session: String,
    /// The name the session was given, such as a renamed Claude Code session.
    #[serde(default)]
    pub title: String,
    /// Where the session runs in tmux: `session`, or `session:window` when the window was named by hand.
    #[serde(default)]
    pub tmux: String,
}

impl Event {
    pub fn tokens(&self) -> i64 {
        self.input + self.output + self.cache_read + self.cache_write
    }

    pub fn is_valid(&self) -> bool {
        let team_ok = self.team == "company" || self.team == "personal";
        team_ok
            && self.ts > 0
            && !self.provider.is_empty()
            && !self.dedupe.is_empty()
            && self.tokens() >= 0
            && self.usd >= 0.0
            && self.requests >= 1
    }
}
