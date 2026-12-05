use token_of_time::cli::{Command, parse};

fn args(s: &str) -> Vec<String> {
    s.split_whitespace().map(String::from).collect()
}

#[test]
fn reads_commands_and_options() {
    assert_eq!(parse(args("serve")).unwrap(), Command::Serve { config: "config/server.toml".into() });
    assert_eq!(parse(args("collect --once --config c.toml")).unwrap(), Command::Collect { config: "c.toml".into(), once: true });
    assert_eq!(parse(args("")).unwrap(), Command::Help);
    assert!(parse(args("dance")).is_err());
}
