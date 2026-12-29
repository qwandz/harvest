ALTER TABLE oauth_states ADD COLUMN session_hash TEXT;
CREATE TABLE anaf_auth_attempts (
 workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 app_revision TEXT NOT NULL,
 state_hash TEXT NOT NULL,
 session_hash TEXT NOT NULL,
 stage TEXT NOT NULL CHECK(stage IN ('started','failed','authorized')),
 reason TEXT,
 provider_error TEXT,
 http_status INTEGER,
 started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
