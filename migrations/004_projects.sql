-- What each request worked on: a repository or a folder.
ALTER TABLE events ADD COLUMN project TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN repo TEXT NOT NULL DEFAULT '';
CREATE INDEX events_project ON events (project);
