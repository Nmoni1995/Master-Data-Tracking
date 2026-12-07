CREATE TABLE IF NOT EXISTS tracker_projects (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  storage_bytes INTEGER NOT NULL DEFAULT 0,
  scopes TEXT[] NOT NULL DEFAULT ARRAY['Cross-plant']::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tracker_project_entries (
  project_id UUID NOT NULL REFERENCES tracker_projects(id),
  phase TEXT NOT NULL CHECK (phase IN ('uat', 'live')),
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (project_id, phase, id)
);

CREATE TABLE IF NOT EXISTS tracker_attachments (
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
    REFERENCES tracker_project_entries(project_id, phase, id)
);

CREATE INDEX IF NOT EXISTS tracker_attachments_entry_idx
ON tracker_attachments (project_id, phase, entry_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tracker_project_members (
  project_id UUID NOT NULL REFERENCES tracker_projects(id),
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  PRIMARY KEY (project_id, email)
);

CREATE INDEX IF NOT EXISTS tracker_project_members_email_idx
ON tracker_project_members (email);

CREATE TABLE IF NOT EXISTS tracker_login_links (
  digest TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS tracker_login_links_email_idx
ON tracker_login_links (email, created_at DESC);

CREATE TABLE IF NOT EXISTS tracker_sessions (
  digest TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
