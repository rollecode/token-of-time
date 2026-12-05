const pick = (row, unit) => (unit === 'tok' ? row.tokens : row.usd);

/** provider -> { you, bot } */
export function byProvider(rows, unit) {
  const out = new Map();
  for (const r of rows) {
    const o = out.get(r.provider) || { you: 0, bot: 0 };
    o[r.who === 'you' ? 'you' : 'bot'] += pick(r, unit);
    out.set(r.provider, o);
  }
  return out;
}

/** provider -> { you: [], bot: [] }, one slot per hour in `hours`. */
export function hourly(rows, unit, hours) {
  const index = new Map(hours.map((t, i) => [t, i]));
  const out = new Map();
  for (const r of rows) {
    const i = index.get(r.t);
    if (i === undefined) continue;
    if (!out.has(r.provider)) out.set(r.provider, { you: new Array(hours.length).fill(0), bot: new Array(hours.length).fill(0) });
    out.get(r.provider)[r.who === 'you' ? 'you' : 'bot'][i] += pick(r, unit);
  }
  return out;
}

export function sumSince(rows, unit, since, until = Infinity) {
  let sum = 0;
  for (const r of rows) if (r.t >= since && r.t < until) sum += pick(r, unit);
  return sum;
}

/** Machines by use, each with its use per provider. */
/** "alex@workstation", or the bare machine when the login is not known. */
export function loginName(r) {
  return r.user ? `${r.user}@${r.machine}` : r.machine;
}

export function machinesOf(rows, unit) {
  const out = new Map();
  for (const r of rows) {
    const name = loginName(r);
    const m = out.get(name) || { name, total: 0, last: 0, parts: new Map() };
    const v = pick(r, unit);
    m.total += v;
    m.last = Math.max(m.last, r.last);
    m.parts.set(r.provider, (m.parts.get(r.provider) || 0) + v);
    out.set(name, m);
  }
  return [...out.values()].sort((a, b) => b.total - a.total);
}

export function eventTokens(e) {
  return e.input + e.output + e.cache_read + e.cache_write;
}
