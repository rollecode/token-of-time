use rusqlite::{Connection, params};

pub struct Run<'a> {
    pub at: i64,
    pub machine: &'a str,
    pub source: &'a str,
    pub sent: usize,
    pub added: usize,
    pub duplicates: usize,
    pub rejected: usize,
}

pub fn record_run(conn: &Connection, run: &Run) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO ingest_runs (at, machine, source, sent, added, duplicates, rejected) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![run.at, run.machine, run.source, run.sent as i64, run.added as i64, run.duplicates as i64, run.rejected as i64],
    )?;
    Ok(())
}
