// Runs the shared case files in spec/: the web is the reference the apps are checked against.
import { readdirSync, readFileSync } from 'node:fs';

process.env.TZ = 'UTC';

const { dayPace } = await import('../web/js/cards/day-pace.js');
const { MONTHLY, WEEKLY, dayUse } = await import('../web/js/cards/today.js');
const { monthPace, paceGap, weekPace } = await import('../web/js/cards/pace.js');
const words = await import('../web/js/cards/words.js');
const format = await import('../web/js/format.js');
const { planOf } = await import('../web/js/plan-of.js');
const rows = await import('../web/js/project-rows.js');
const { burning } = await import('../web/js/roll-shape.js');
const { advance } = await import('../web/js/ticker-step.js');

export const SPEC_DIR = new URL('../spec/', import.meta.url);

const KINDS = { weekly: WEEKLY, monthly: MONTHLY };

/** Steps a live number through dts seconds, frame by frame, and gives what it showed after each. */
function tickerRun(entry, dts) {
  const e = { ...entry };
  return dts.map((dt) => {
    const moving = advance(e, dt);
    return { shown: e.shown, moving };
  });
}

/** Each function a case file names, called with the case's args. */
export const FUNCTIONS = {
  int: format.int,
  dec: format.dec,
  tokens: format.tokens,
  usd: format.usd,
  value: format.value,
  rateNumber: format.rateNumber,
  lengthText: words.lengthText,
  spanText: words.spanText,
  countdownText: words.countdownText,
  momentText: words.momentText,
  dayText: words.dayText,
  paceGap,
  weekPace,
  monthPace: (spent, now) => monthPace(spent, new Date(now)),
  dayPace,
  dayUse: (readings, data, kind, now) => dayUse(readings, data, KINDS[kind], now),
  planOf,
  projectKey: rows.projectKey,
  projectName: rows.projectName,
  foldProject: rows.foldProject,
  burning,
  tickerRun,
};

export function specFiles() {
  return readdirSync(SPEC_DIR).filter((f) => f.endsWith('.json')).sort();
}

export function readSpec(file) {
  return JSON.parse(readFileSync(new URL(file, SPEC_DIR), 'utf8'));
}

/** A result as JSON stores it: undefined becomes null, as in the case files. */
export function plain(v) {
  return JSON.parse(JSON.stringify(v ?? null));
}

export function run(c) {
  const fn = FUNCTIONS[c.fn];
  if (!fn) {
    throw new Error(`No function ${c.fn}`);
  }
  return plain(fn(...structuredClone(c.args)));
}
