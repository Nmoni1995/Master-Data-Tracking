CREATE TABLE IF NOT EXISTS tracker_opening_entries (
  project_id UUID NOT NULL REFERENCES tracker_projects(id),
  phase TEXT NOT NULL CHECK (phase IN ('uat', 'live')),
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (project_id, phase, id)
);

CREATE TABLE IF NOT EXISTS tracker_opening_attachments (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES tracker_projects(id),
  phase TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('received', 'uploaded', 'confirmation', 'amended')),
  filename TEXT NOT NULL CHECK (char_length(filename) BETWEEN 1 AND 255),
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 4000000),
  content BYTEA NOT NULL CHECK (octet_length(content) = size_bytes),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id, phase, entry_id)
    REFERENCES tracker_opening_entries (project_id, phase, id)
);

CREATE INDEX IF NOT EXISTS tracker_opening_attachments_entry_idx
ON tracker_opening_attachments (project_id, phase, entry_id, created_at DESC);
