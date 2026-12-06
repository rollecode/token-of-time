use std::collections::HashMap;

use rusqlite::{Connection, OpenFlags};
use serde_json::Value;

use crate::config::{OpenWebUi, expand_home, login_of};
use crate::model::{Event, Who};
use crate::pricing::{self, Usage};

pub const SOURCE: &str = "open-webui";
/// Chats read per pass, so a first run over years of history goes in steps.
const CHATS: i64 = 300;
/// Open WebUI's connection prefixes on model ids, and the provider each bills through.
const PREFIXES: &[(&str, &str)] =
    &[("openrouter.", "openrouter"), ("google.", "gemini"), ("openai.", "openai"), ("featherless.", "featherless")];

pub struct Batch {
    pub events: Vec<Event>,
    /// Newest `updated_at` read, in seconds.
    pub newest: i64,
    pub more: bool,
}

/// Chats changed since `since`, opened read-only so the running app is never disturbed.
pub fn read_chats(owui: &OpenWebUi, machine: &str, since: i64) -> Result<Batch, String> {
    let path = expand_home(&owui.database);
    let db =
        Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|e| format!("Cannot open {}: {e}", path.display()))?;
    let bases = base_models(&db)?;
    let mut stmt =
        db.prepare("SELECT chat, updated_at FROM chat WHERE updated_at >= ?1 ORDER BY updated_at LIMIT ?2").map_err(|e| e.to_string())?;
    let rows = stmt.query_map((since, CHATS), |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))).map_err(|e| e.to_string())?;

    let mut batch = Batch { events: Vec::new(), newest: since, more: false };
    let mut count = 0;
    for row in rows {
        let (chat, updated) = row.map_err(|e| e.to_string())?;
        count += 1;
        batch.newest = batch.newest.max(updated);
        let Ok(v) = serde_json::from_str::<Value>(&chat) else {
            continue;
        };
        let Some(messages) = v["history"]["messages"].as_object() else {
            continue;
        };
        batch.events.extend(messages.iter().filter_map(|(id, m)| reply_event(id, m, owui, machine, &bases)));
    }
    batch.more = count == CHATS;
    Ok(batch)
}

/// Custom models in Open WebUI wrap a base model; the base is what was billed.
fn base_models(db: &Connection) -> Result<HashMap<String, String>, String> {
    let mut stmt = db.prepare("SELECT id, base_model_id FROM model WHERE base_model_id IS NOT NULL").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))).map_err(|e| e.to_string())?;
    Ok(rows.filter_map(Result::ok).collect())
}

fn reply_event(id: &str, m: &Value, owui: &OpenWebUi, machine: &str, bases: &HashMap<String, String>) -> Option<Event> {
    let usage = &m["usage"];
    if m["role"] != "assistant" || !usage.is_object() {
        return None;
    }
    let chosen = m["model"].as_str()?;
    let base = bases.get(chosen).map_or(chosen, String::as_str);
    let (provider, model) = provider_of(base, usage);
    let n = |v: &Value| v.as_i64().unwrap_or(0).max(0);
    let prompt = n(&usage["prompt_tokens"]);
    let cached = n(&usage["prompt_tokens_details"]["cached_tokens"]).min(prompt);
    let job = if base == chosen { String::new() } else { chosen.to_string() };

    let input = prompt - cached;
    let output = n(&usage["completion_tokens"]);
    let raw_usd = usage["cost"].as_f64().unwrap_or(0.0).max(0.0);
    let usd = if raw_usd > 0.0 || provider == "ollama" {
        raw_usd
    } else {
        pricing::cost(model, &Usage { input, output, cache_read: cached, ..Default::default() })
    };

    Some(Event {
        ts: m["timestamp"].as_i64()? * 1000,
        machine: machine.to_string(),
        user: login_of(&owui.user, &expand_home(&owui.database).to_string_lossy()),
        source: SOURCE.into(),
        provider: provider.into(),
        account: String::new(),
        team: owui.team.clone(),
        model: model.to_string(),
        job,
        project: owui.project.clone().unwrap_or_else(|| SOURCE.into()),
        repo: String::new(),
        who: Who::You,
        input,
        output,
        cache_read: cached,
        cache_write: 0,
        usd,
        requests: 1,
        dedupe: format!("{}:{id}", owui.name),
        session: String::new(),
        title: String::new(),
        tmux: String::new(),
    })
}

/// The usage block tells Ollama and OpenRouter apart; otherwise the connection prefix says it.
pub fn provider_of<'a>(model: &'a str, usage: &Value) -> (&'static str, &'a str) {
    for (prefix, provider) in PREFIXES {
        if let Some(rest) = model.strip_prefix(prefix) {
            return (provider, rest.trim_start_matches('~'));
        }
    }
    if usage.get("eval_count").is_some() {
        return ("ollama", model);
    }
    if usage.get("is_byok").is_some() || model.contains('/') {
        return ("openrouter", model);
    }
    ("other", model)
}
