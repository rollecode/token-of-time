CREATE INDEX IF NOT EXISTS idx_events_repo ON events (project, repo) WHERE repo != '';
