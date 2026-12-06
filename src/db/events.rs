use rusqlite::{Connection, params};

use crate::model::{Event, Scope, Who};

#[derive(Debug, Default, PartialEq)]
pub struct InsertResult {
    pub added: Vec<Event>,
    pub duplicates: usize,
}

/// Inserts in one transaction. A dedupe key already stored counts as a duplicate, not an error,
/// and gives that row its project and user if it had none.
pub fn insert_events(conn: &mut Connection, events: Vec<Event>, received: i64) -> rusqlite::Result<InsertResult> {
    let tx = conn.transaction()?;
    let mut result = InsertResult::default();
    {
        let mut stmt = tx.prepare_cached(
            "INSERT OR IGNORE INTO events (ts, machine, source, provider, account, team, model, job, who, input, output, cache_read, cache_write, usd, dedupe, received, project, repo, user, requests, session, title, tmux)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23)",
        )?;
        let mut fill = tx.prepare_cached("UPDATE events SET project = ?2, repo = ?3 WHERE dedupe = ?1 AND project = '' AND ?2 != ''")?;
        let mut fill_user = tx.prepare_cached("UPDATE events SET user = ?2 WHERE dedupe = ?1 AND user = '' AND ?2 != ''")?;
        let mut fill_session = tx.prepare_cached("UPDATE events SET session = ?2 WHERE dedupe = ?1 AND session = '' AND ?2 != ''")?;
        let mut fill_names = tx.prepare_cached(
            "UPDATE events SET title = ?2, tmux = ?3 WHERE dedupe = ?1 AND title = '' AND tmux = '' AND (?2 != '' OR ?3 != '')",
        )?;
        let mut fill_reqs = tx.prepare_cached("UPDATE events SET requests = ?2 WHERE dedupe = ?1 AND requests = 1 AND ?2 > 1")?;
        for e in events {
            let reqs = e.requests.max(1);
            let n = stmt.execute(params![
                e.ts,
                e.machine,
                e.source,
                e.provider,
                e.account,
                e.team,
                e.model,
                e.job,
                e.who.as_str(),
                e.input,
                e.output,
                e.cache_read,
                e.cache_write,
                e.usd,
                e.dedupe,
                received,
                e.project,
                e.repo,
                e.user,
                reqs,
                e.session,
                e.title,
                e.tmux
            ])?;
            if n == 0 {
                fill.execute(params![e.dedupe, e.project, e.repo])?;
                fill_user.execute(params![e.dedupe, e.user])?;
                fill_reqs.execute(params![e.dedupe, reqs])?;
                fill_session.execute(params![e.dedupe, e.session])?;
                fill_names.execute(params![e.dedupe, e.title, e.tmux])?;
                result.duplicates += 1;
                continue;
            }
            result.added.push(e);
        }
    }
    tx.commit()?;
    Ok(result)
}

/// The columns `event_row` reads, in its order.
pub(crate) const EVENT_COLUMNS: &str = "ts, machine, source, provider, account, team, model, job, who, input, output, cache_read, cache_write, usd, dedupe, project, repo, user, requests, session, title, tmux";

pub(crate) fn event_row(r: &rusqlite::Row) -> rusqlite::Result<Event> {
    Ok(Event {
        ts: r.get(0)?,
        machine: r.get(1)?,
        source: r.get(2)?,
        provider: r.get(3)?,
        account: r.get(4)?,
        team: r.get(5)?,
        model: r.get(6)?,
        job: r.get(7)?,
        who: Who::parse(&r.get::<_, String>(8)?),
        input: r.get(9)?,
        output: r.get(10)?,
        cache_read: r.get(11)?,
        cache_write: r.get(12)?,
        usd: r.get(13)?,
        dedupe: r.get(14)?,
        project: r.get(15)?,
        repo: r.get(16)?,
        user: r.get(17)?,
        requests: r.get(18)?,
        session: r.get(19)?,
        title: r.get(20)?,
        tmux: r.get(21)?,
    })
}

pub fn recent_events(conn: &Connection, limit: i64, scope: Scope) -> rusqlite::Result<Vec<Event>> {
    let mut stmt =
        conn.prepare_cached(&format!("SELECT {EVENT_COLUMNS} FROM events WHERE (?1 IS NULL OR team = ?1) ORDER BY ts DESC LIMIT ?2"))?;
    let rows = stmt.query_map(params![scope.team(), limit], event_row)?;
    rows.collect()
}
