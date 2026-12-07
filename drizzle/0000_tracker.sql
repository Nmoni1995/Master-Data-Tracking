CREATE TABLE tracker_entries (
  phase TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  revision INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (phase, id)
);
