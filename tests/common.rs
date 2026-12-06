#![allow(dead_code)]

use token_of_time::model::{Event, Who};

pub fn event(dedupe: &str, ts: i64, team: &str, tokens: i64) -> Event {
    Event {
        ts,
        machine: "workstation".into(),
        user: "tester".into(),
        source: "test".into(),
        provider: "claude".into(),
        account: "Ultra".into(),
        team: team.into(),
        model: "claude-opus-5-5".into(),
        job: "token-of-time".into(),
        project: String::new(),
        repo: String::new(),
        who: Who::You,
        input: tokens,
        output: 0,
        cache_read: 0,
        cache_write: 0,
        usd: tokens as f64 / 1000.0,
        requests: 1,
        dedupe: dedupe.into(),
        session: String::new(),
        title: String::new(),
        tmux: String::new(),
    }
}
