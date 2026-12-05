-- One row per model request. Tokens are all four kinds together: input, output, cache reads and cache writes.
CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL,
  machine TEXT NOT NULL,
  source TEXT NOT NULL,
  provider TEXT NOT NULL,
  account TEXT NOT NULL DEFAULT '',
  team TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  job TEXT NOT NULL DEFAULT '',
  who TEXT NOT NULL,
  input INTEGER NOT NULL DEFAULT 0,
  output INTEGER NOT NULL DEFAULT 0,
  cache_read INTEGER NOT NULL DEFAULT 0,
  cache_write INTEGER NOT NULL DEFAULT 0,
  usd REAL NOT NULL DEFAULT 0,
  dedupe TEXT NOT NULL UNIQUE,
  received INTEGER NOT NULL
);
CREATE INDEX events_ts ON events (ts);
CREATE INDEX events_team_ts ON events (team, ts);

-- Every batch a collector sends, kept as a log of who reported what and when.
CREATE TABLE ingest_runs (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  machine TEXT NOT NULL,
  source TEXT NOT NULL,
  sent INTEGER NOT NULL,
  added INTEGER NOT NULL,
  duplicates INTEGER NOT NULL,
  rejected INTEGER NOT NULL
);
CREATE INDEX ingest_runs_at ON ingest_runs (at);

-- Readings that change over time: plan usage, prepaid balances, monthly bills.
CREATE TABLE snapshots (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  team TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX snapshots_name_at ON snapshots (name, at);
