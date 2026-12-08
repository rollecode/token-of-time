use serde_json::json;
use token_of_time::collect::{openwebui_provider, parse_usage};
use token_of_time::config::UsageLog;
use token_of_time::model::Who;

fn log() -> UsageLog {
    UsageLog {
        name: "newsbot".into(),
        path: String::new(),
        team: "personal".into(),
        account: String::new(),
        machine: None,
        project: Some("bot".into()),
        user: Some("tester".into()),
    }
}

#[test]
fn usage_line_becomes_event() {
    let line = r#"{"ts":1796460610000,"id":"a1","provider":"gemini","model":"gemini-3.8-flash","input":900,"output":50,"cache_read":100,"usd":0.002,"job":"chat"}"#;
    let e = parse_usage(line, &log(), "workstation").unwrap();
    assert_eq!((e.provider.as_str(), e.input, e.cache_read, e.output), ("gemini", 900, 100, 50));
    assert_eq!((e.project.as_str(), e.dedupe.as_str(), e.who), ("bot", "newsbot:a1", Who::Bot));
}

#[test]
fn usage_line_without_id_is_skipped() {
    assert!(parse_usage(r#"{"ts":1,"provider":"gemini"}"#, &log(), "x").is_none());
}

#[test]
fn openwebui_providers() {
    let none = json!({});
    assert_eq!(openwebui_provider("openrouter.~google/gemini-flash-latest", &none), ("openrouter", "google/gemini-flash-latest"));
    assert_eq!(openwebui_provider("google.gemini-2.5-flash", &none), ("gemini", "gemini-2.5-flash"));
    assert_eq!(openwebui_provider("hf.co/x/y:latest", &json!({"eval_count": 3})), ("ollama", "hf.co/x/y:latest"));
    assert_eq!(openwebui_provider("openai/gpt-4o-mini", &none), ("openrouter", "openai/gpt-4o-mini"));
}

#[test]
fn antigravity_model_step_becomes_event() {
    use token_of_time::collect::{Projects, Step, parse_step};
    use token_of_time::config::Antigravity;
    let agy = Antigravity { dir: String::new(), team: "personal".into(), account: String::new(), machine: None, user: None };
    let projects = Projects::default();
    let step = Step {
        agy: &agy,
        machine: "workstation",
        conversation: "c1",
        workspace: "",
        projects: &projects,
        title: "Newsbot",
        tmux: "Newsbot",
    };
    let line = r#"{"step_index":3,"source":"MODEL","type":"PLANNER_RESPONSE","created_at":"2026-12-05T14:23:27Z","model":"gemini-4-neon-medium","input_tokens":11554,"cache_read_tokens":0,"output_tokens":23}"#;
    let e = parse_step(line, &step).unwrap();
    assert_eq!((e.provider.as_str(), e.model.as_str(), e.input, e.dedupe.as_str()), ("gemini", "gemini-4-neon-medium", 11554, "agy:c1:3"));
    assert_eq!((e.title.as_str(), e.tmux.as_str()), ("Newsbot", "Newsbot"));
    assert!(parse_step(r#"{"step_index":1,"source":"USER_EXPLICIT","input_tokens":5}"#, &step).is_none());
}

#[test]
fn login_comes_from_the_home_folder() {
    use token_of_time::config::login_of;
    assert_eq!(login_of(&None, "/Users/sam/.claude"), "sam");
    assert_eq!(login_of(&None, "/home/alex/.claude-work"), "alex");
    assert_eq!(login_of(&Some("root".into()), "/home/alex/.claude"), "root");
}
