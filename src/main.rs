use std::process::ExitCode;

use token_of_time::{cli, collect, logging, serve};

fn main() -> ExitCode {
    logging::init();

    let result = match cli::parse(std::env::args().skip(1).collect()) {
        Ok(cli::Command::Serve { config }) => serve::run(&config),
        Ok(cli::Command::Collect { config, once }) => collect::run(&config, once),
        Ok(cli::Command::Help) => {
            print!("{}", cli::USAGE);
            Ok(())
        }
        Err(e) => Err(e),
    };

    if let Err(e) = result {
        tracing::error!("{e}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
