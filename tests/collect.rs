use std::io::Write;

use token_of_time::collect::{Context, Cursor, Projects, parse_line, read_new};
use token_of_time::config::Profile;
use token_of_time::model::Who;

fn profile() -> Profile {
    Profile {
        name: "cw".into(),
        dir: "~/.claude-work".into(),
        account: "Team".into(),
        team: "company".into(),
        machine: None,
        project: None,
        user: None,
    }
}

const LINE: &str = r#"{"type":"assistant","sessionId":"5f2c","timestamp":"2026-12-05T12:48:11.771Z","requestId":"req_1","entrypoint":"cli","cwd":"/home/alex/Projects/notes","message":{"id":"msg_1","model":"claude-opus-5-5","usage":{"input_tokens":2,"output_tokens":1000,"cache_read_input_tokens":1000000,"cache_creation_input_tokens":611,"cache_creation":{"ephemeral_1h_input_tokens":611,"ephemeral_5m_input_tokens":0},"speed":"standard"}}}"#;

#[test]
fn parses_a_billed_reply() {
    let p = profile();
    let e = parse_line(LINE, &Context { machine: "workstation", profile: &p, projects: &Projects::default() }).unwrap();
    assert_eq!(e.ts, 1_796_474_891_771);
    assert_eq!(e.dedupe, "claude:msg_1:req_1");
    assert_eq!(e.session, "5f2c");
    assert_eq!(e.job, "notes");
    assert_eq!(e.team, "company");
    assert_eq!(e.who, Who::You);
    assert_eq!(e.tokens(), 2 + 1000 + 1_000_000 + 611);
    // 2*4 + 1000*20 + 1e6*0.2 + 611*4*2, per million
    let expected = (8.0 + 20_000.0 + 200_000.0 + 4888.0) / 1e6;
    assert!((e.usd - expected).abs() < 1e-9);
}

#[test]
fn headless_runs_are_bots() {
    let p = profile();
    let line = LINE.replace("\"entrypoint\":\"cli\"", "\"entrypoint\":\"sdk-cli\"");
    assert_eq!(parse_line(&line, &Context { machine: "x", profile: &p, projects: &Projects::default() }).unwrap().who, Who::Bot);
}

#[test]
fn skips_other_lines() {
    let p = profile();
    let ctx = Context { machine: "x", profile: &p, projects: &Projects::default() };
    assert!(parse_line(r#"{"type":"user","message":{"content":"usage"}}"#, &ctx).is_none());
    assert!(parse_line(&LINE.replace("claude-opus-5-5", "<synthetic>"), &ctx).is_none());
    assert!(parse_line("not json \"usage\"", &ctx).is_none());
}

#[test]
fn tail_waits_for_a_whole_line() {
    let dir = std::env::temp_dir().join(format!("tot-tail-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("a.jsonl");
    let mut f = std::fs::File::create(&path).unwrap();
    write!(f, "one\ntwo\nthr").unwrap();

    let lines = read_new(&path, 0, 1 << 20).unwrap();
    assert_eq!(lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), ["one", "two"]);
    assert_eq!(lines[1].end, 8);

    writeln!(f, "ee").unwrap();
    let lines = read_new(&path, 8, 1 << 20).unwrap();
    assert_eq!(lines[0].text, "three");

    let mut cursor = Cursor::default();
    cursor.set(&path, 14);
    let saved = dir.join("cursor.json");
    cursor.save(&saved).unwrap();
    assert_eq!(Cursor::load(&saved).get(&path), 14);
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn reads_a_plan_ledger_line() {
    let p = profile();
    let line = r#"{"ts":1796477020,"w":79.00000000001,"h5":31,"wr":1796781600,"hr":1796486400,"model":"claude-opus-5-5","cfg":"/home/rolle/.claude-work"}"#;
    let s =
        token_of_time::collect::parse_pace(line, &Context { machine: "workstation", profile: &p, projects: &Projects::default() }).unwrap();
    assert_eq!(s.at, 1_796_477_020_000);
    assert_eq!(s.name, "Claude Team");
    assert_eq!(s.data["used"], 79.0);
    assert_eq!(s.data["five_hour"], 31.0);
    assert_eq!(s.data["weekly_reset"], 1_796_781_600_000i64);
}

#[test]
fn other_models_keep_their_provider() {
    use token_of_time::collect::provider_of;
    assert_eq!(provider_of("claude-opus-5-5"), "claude");
    assert_eq!(provider_of("deepseek-v4-pro"), "deepseek");
    assert_eq!(provider_of("glm-5.2"), "zai");
    assert_eq!(provider_of("qwen3.8-max"), "qwen");
    assert_eq!(provider_of("z-ai/glm-5.2"), "openrouter");
    assert_eq!(provider_of("<synthetic>"), "other");
}

#[test]
fn reads_github_remotes() {
    use token_of_time::collect::github_repo;
    assert_eq!(github_repo("git@github.com:example-org/notes.git").as_deref(), Some("example-org/notes"));
    assert_eq!(github_repo("https://github.com/rollecode/token-of-time").as_deref(), Some("rollecode/token-of-time"));
    assert_eq!(github_repo("ssh://git@github.com/example-org/site.git").as_deref(), Some("example-org/site"));
    assert_eq!(github_repo("git@github-work:example-org/theme.git").as_deref(), Some("example-org/theme"));
    assert_eq!(github_repo("git@gitlab.com:someone/thing.git"), None);
}

#[test]
fn names_projects_from_their_folders() {
    use token_of_time::collect::{HOME, resolve};
    let repo = std::env::temp_dir().join(format!("tot-project-{}", std::process::id())).join("checkout");
    std::fs::create_dir_all(repo.join(".git")).unwrap();
    std::fs::create_dir_all(repo.join("web/js")).unwrap();
    std::fs::write(
        repo.join(".git/config"),
        "[core]\n\tbare = false\n[remote \"origin\"]\n\turl = git@github.com:rollecode/token-of-time.git\n",
    )
    .unwrap();
    let sub = resolve(repo.join("web/js").to_str().unwrap());
    assert_eq!((sub.name.as_str(), sub.repo.as_str()), ("token-of-time", "rollecode/token-of-time"));

    assert_eq!(resolve("/srv/elsewhere/Projects/dough/src").name, "dough");
    assert_eq!(resolve("/home/someone/acme-docs/documents/uusi-2026-12-01").name, "acme-docs");
    assert_eq!(resolve("/home/someone/.local/share/ruoka").name, "ruoka");
    assert_eq!(resolve("/Users/someone/.claude/projects/-Users-someone/memory").name, HOME);
    assert_eq!(resolve("/home/someone").name, HOME);
    assert_eq!(resolve("/home/someone/.cache/claude-tmp/x/scratchpad").name, "");
    assert_eq!(resolve("/srv/nowhere/Projects/notes/.claude/worktrees/fix-1").name, "notes");
    std::fs::remove_dir_all(repo.parent().unwrap()).unwrap();
}

#[test]
fn reads_openrouter_spend() {
    let balance = token_of_time::config::Balance {
        provider: "openrouter".into(),
        name: "OpenRouter".into(),
        team: "company".into(),
        key_file: "~/.config/token-of-time/openrouter.key".into(),
        company_keys: Vec::new(),
    };
    let data = serde_json::json!({ "usage": 210.5, "usage_daily": 0.4, "usage_weekly": 3.1, "usage_monthly": 12.25, "limit": null, "limit_remaining": null });
    let s = token_of_time::collect::openrouter_reading(&balance, &data, 1000);
    assert_eq!((s.kind.as_str(), s.name.as_str(), s.team.as_str()), ("spend", "OpenRouter", "company"));
    assert_eq!(s.data["month"], 12.25);
    assert_eq!(s.data["currency"], "USD");
}
