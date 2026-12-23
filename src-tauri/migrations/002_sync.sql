CREATE TABLE sync_events (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    parents TEXT NOT NULL,
    synced INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX sync_events_date ON sync_events(date);
CREATE TABLE sync_parents (child_id TEXT NOT NULL REFERENCES sync_events(id), parent_id TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY(child_id,parent_id));
CREATE INDEX sync_parents_parent ON sync_parents(parent_id,date);
CREATE TABLE sync_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
PRAGMA user_version=2;
