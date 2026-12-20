use astrok_semantic::{MAX_REQUEST, refusal, run};
use std::{
    io::{self, Read, Write},
    process::ExitCode,
};

fn execute() -> io::Result<ExitCode> {
    let mut input = Vec::new();
    io::stdin()
        .lock()
        .take(MAX_REQUEST as u64 + 1)
        .read_to_end(&mut input)?;
    let (answer, exit) = match run(&input) {
        Ok(bytes) => (bytes, ExitCode::SUCCESS),
        Err(error) => (
            refusal(&input, &error).map_err(io::Error::other)?,
            ExitCode::from(2),
        ),
    };
    let mut stdout = io::stdout().lock();
    stdout.write_all(&answer)?;
    stdout.flush()?;
    Ok(exit)
}

fn main() -> ExitCode {
    execute().unwrap_or(ExitCode::FAILURE)
}
