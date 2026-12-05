use rusqlite::{Connection, params};

use crate::model::Look;

pub fn list_looks(conn: &Connection) -> rusqlite::Result<Vec<Look>> {
    let mut stmt = conn.prepare_cached("SELECT project, name, color, icon, repo FROM project_looks ORDER BY project")?;
    let rows =
        stmt.query_map([], |r| Ok(Look { project: r.get(0)?, name: r.get(1)?, color: r.get(2)?, icon: r.get(3)?, repo: r.get(4)? }))?;
    rows.collect()
}

/// Replaces a project's look; an empty one removes it, so the project falls back to its defaults.
pub fn save_look(conn: &Connection, look: &Look, now: i64) -> rusqlite::Result<()> {
    if look.is_empty() {
        conn.execute("DELETE FROM project_looks WHERE project = ?1", [&look.project])?;
        return Ok(());
    }
    conn.execute(
        "INSERT INTO project_looks (project, name, color, icon, repo, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT (project) DO UPDATE SET name = excluded.name, color = excluded.color, icon = excluded.icon, repo = excluded.repo, updated = excluded.updated",
        params![look.project, look.name, look.color, look.icon, look.repo, now],
    )?;
    Ok(())
}
