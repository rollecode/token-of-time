use rusqlite::Connection;

/// Applied in order. The database's user_version is the count already applied.
const MIGRATIONS: &[&str] = &[
    include_str!("../../migrations/001_init.sql"),
    include_str!("../../migrations/002_subscriptions.sql"),
    include_str!("../../migrations/003_snapshot_unique.sql"),
    include_str!("../../migrations/004_projects.sql"),
    include_str!("../../migrations/005_project_looks.sql"),
    include_str!("../../migrations/006_event_user.sql"),
    include_str!("../../migrations/007_look_repo.sql"),
    include_str!("../../migrations/008_prefs.sql"),
    include_str!("../../migrations/009_event_requests.sql"),
    include_str!("../../migrations/010_mail.sql"),
    include_str!("../../migrations/011_indexes.sql"),
    include_str!("../../migrations/012_event_session.sql"),
    include_str!("../../migrations/013_event_names.sql"),
];

pub fn run(conn: &Connection) -> rusqlite::Result<()> {
    let done: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
    for (i, sql) in MIGRATIONS.iter().enumerate().skip(done as usize) {
        conn.execute_batch(&format!("BEGIN; {sql}; PRAGMA user_version = {}; COMMIT;", i + 1))?;
        tracing::info!("Applied migration {}", i + 1);
    }
    Ok(())
}
