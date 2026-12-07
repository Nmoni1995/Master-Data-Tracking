CREATE TABLE IF NOT EXISTS tracker_users (
  email TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tracker_user_invites (
  digest TEXT PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES tracker_projects(id),
  email TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  reset_password BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (project_id, email)
);

CREATE TABLE IF NOT EXISTS tracker_password_attempts (
  principal TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  attempts INTEGER NOT NULL
);
