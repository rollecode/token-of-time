use std::path::PathBuf;

pub const USAGE: &str = "\
token-of-time serve [--config config/server.toml]
token-of-time collect [--config config/collector.toml] [--once]
";

const SERVER_CONFIG: &str = "config/server.toml";
const COLLECTOR_CONFIG: &str = "config/collector.toml";

#[derive(Debug, PartialEq)]
pub enum Command {
    Serve { config: PathBuf },
    Collect { config: PathBuf, once: bool },
    Help,
}

pub fn parse(args: Vec<String>) -> Result<Command, String> {
    let mut it = args.into_iter();
    let Some(name) = it.next() else {
        return Ok(Command::Help);
    };

    let mut config = None;
    let mut once = false;
    while let Some(arg) = it.next() {
        match arg.as_str() {
            "--config" => config = Some(PathBuf::from(it.next().ok_or("--config needs a path")?)),
            "--once" => once = true,
            other => return Err(format!("Unknown option {other}\n{USAGE}")),
        }
    }

    match name.as_str() {
        "serve" => Ok(Command::Serve { config: config.unwrap_or_else(|| SERVER_CONFIG.into()) }),
        "collect" => Ok(Command::Collect { config: config.unwrap_or_else(|| COLLECTOR_CONFIG.into()), once }),
        "help" | "--help" | "-h" => Ok(Command::Help),
        other => Err(format!("Unknown command {other}\n{USAGE}")),
    }
}
