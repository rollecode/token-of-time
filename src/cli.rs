use std::path::PathBuf;

pub const USAGE: &str = "\
token-of-time serve [--config config/server.toml]
token-of-time collect [--config config/collector.toml] [--once]
token-of-time hooks install|remove|status [--config config/collector.toml]
token-of-time hook --config config/collector.toml   (run by Claude Code)
";

const SERVER_CONFIG: &str = "config/server.toml";
const COLLECTOR_CONFIG: &str = "config/collector.toml";

#[derive(Debug, PartialEq)]
pub enum Command {
    Serve { config: PathBuf },
    Collect { config: PathBuf, once: bool },
    Hooks { action: crate::hooks::Action, config: PathBuf },
    Hook { config: PathBuf },
    Help,
}

pub fn parse(args: Vec<String>) -> Result<Command, String> {
    let mut it = args.into_iter();
    let Some(name) = it.next() else {
        return Ok(Command::Help);
    };

    let mut config = None;
    let mut once = false;
    let mut action = None;
    while let Some(arg) = it.next() {
        match arg.as_str() {
            "install" if name == "hooks" => action = Some(crate::hooks::Action::Install),
            "remove" if name == "hooks" => action = Some(crate::hooks::Action::Remove),
            "status" if name == "hooks" => action = Some(crate::hooks::Action::Status),
            "--config" => config = Some(PathBuf::from(it.next().ok_or("--config needs a path")?)),
            "--once" => once = true,
            other => return Err(format!("Unknown option {other}\n{USAGE}")),
        }
    }

    match name.as_str() {
        "serve" => Ok(Command::Serve { config: config.unwrap_or_else(|| SERVER_CONFIG.into()) }),
        "collect" => Ok(Command::Collect { config: config.unwrap_or_else(|| COLLECTOR_CONFIG.into()), once }),
        "hooks" => Ok(Command::Hooks {
            action: action.ok_or(format!("hooks needs install, remove or status\n{USAGE}"))?,
            config: config.unwrap_or_else(|| COLLECTOR_CONFIG.into()),
        }),
        "hook" => Ok(Command::Hook { config: config.unwrap_or_else(|| COLLECTOR_CONFIG.into()) }),
        "help" | "--help" | "-h" => Ok(Command::Help),
        other => Err(format!("Unknown command {other}\n{USAGE}")),
    }
}
