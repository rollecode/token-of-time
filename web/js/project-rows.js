/** Coding a project and the project's own calls when it runs are separate rows. */
export const isApp = (p) => p.who === 'bot';

/** Tells a project's coding row from its app row: the same project has one of each. */
export const projectKey = (p) => `${isApp(p) ? 'app' : 'coding'}:${p.project}`;

/** "acme", or "acme app" for the project's own calls. */
export const projectName = (p, name) => (isApp(p) ? `${name} app` : name);

/** Adds one live request to its project row, by project and who; returns the rows. */
export function foldProject(rows, e, tokens) {
  const row = rows.find((r) => r.project === e.project && r.who === e.who);
  if (row) {
    row.tokens += tokens;
    row.usd += e.usd;
    row.requests += 1;
    row.last = Math.max(row.last, e.ts);
    return rows;
  }
  rows.push({ project: e.project, repo: e.repo || '', tokens, usd: e.usd, requests: 1, last: e.ts, who: e.who });
  return rows;
}
