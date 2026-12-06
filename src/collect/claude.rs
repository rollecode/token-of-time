use chrono::DateTime;
use serde_json::Value;

use super::project::{Project, Projects};
use crate::config::{Profile, expand_home, login_of};
use crate::model::{Event, Who};
use crate::pricing::{self, Usage};

const SOURCE: &str = "claude-code";
/// Claude Code typed into by a person. Headless runs say sdk-cli.
const INTERACTIVE: &str = "cli";

pub struct Context<'a> {
    pub machine: &'a str,
    pub profile: &'a Profile,
    pub projects: &'a Projects,
}

/// One transcript line to an event, if it is a billed model reply.
pub fn parse_line(line: &str, ctx: &Context) -> Option<Event> {
    if !line.contains("\"usage\"") {
        return None;
    }
    let v: Value = serde_json::from_str(line).ok()?;
    if v["type"] != "assistant" {
        return None;
    }
    let message = &v["message"];
    let model = message["model"].as_str()?;
    if model.starts_with('<') || !message["usage"].is_object() {
        return None;
    }

    let usage = usage_of(&message["usage"]);
    let ts = DateTime::parse_from_rfc3339(v["timestamp"].as_str()?).ok()?.timestamp_millis();
    let dedupe = format!("claude:{}:{}", message["id"].as_str()?, v["requestId"].as_str().unwrap_or(""));
    let who = if v["entrypoint"] == INTERACTIVE { Who::You } else { Who::Bot };
    let cwd = v["cwd"].as_str().unwrap_or("");
    let project = match &ctx.profile.project {
        Some(name) => Project { name: name.clone(), repo: String::new() },
        None => ctx.projects.of(cwd),
    };

    Some(Event {
        ts,
        machine: ctx.machine.to_string(),
        user: login_of(&ctx.profile.user, &expand_home(&ctx.profile.dir).to_string_lossy()),
        source: SOURCE.into(),
        provider: provider_of(model).into(),
        account: ctx.profile.account.clone(),
        team: ctx.profile.team.clone(),
        model: model.to_string(),
        job: job_of(cwd),
        project: project.name,
        repo: project.repo,
        who,
        input: usage.input,
        output: usage.output,
        cache_read: usage.cache_read,
        cache_write: usage.write_5m + usage.write_1h,
        usd: pricing::cost(model, &usage),
        requests: 1,
        dedupe,
        session: v["sessionId"].as_str().unwrap_or("").to_string(),
        title: String::new(),
        tmux: String::new(),
    })
}

fn usage_of(u: &Value) -> Usage {
    let n = |v: &Value| v.as_i64().unwrap_or(0);
    let write_all = n(&u["cache_creation_input_tokens"]);
    let write_1h = n(&u["cache_creation"]["ephemeral_1h_input_tokens"]);
    let write_5m = u["cache_creation"]["ephemeral_5m_input_tokens"].as_i64().unwrap_or(write_all - write_1h);
    Usage {
        input: n(&u["input_tokens"]),
        output: n(&u["output_tokens"]),
        cache_read: n(&u["cache_read_input_tokens"]),
        write_5m,
        write_1h,
        fast: u["speed"] == "fast",
    }
}

/// The project folder name, which says what the session was about.
fn job_of(cwd: &str) -> String {
    cwd.trim_end_matches('/').rsplit('/').next().unwrap_or("").to_string()
}

/// Claude Code also runs other models through Anthropic-compatible endpoints; the model id tells whose.
pub fn provider_of(model: &str) -> &'static str {
    if model.contains('/') {
        return "openrouter";
    }
    if model.starts_with("claude") {
        return "claude";
    }
    if model.starts_with("deepseek") {
        return "deepseek";
    }
    if model.starts_with("glm") {
        return "zai";
    }
    if model.starts_with("qwen") {
        return "qwen";
    }
    "other"
}
