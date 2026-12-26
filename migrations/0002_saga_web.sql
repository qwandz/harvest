CREATE TABLE saga_connections(workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id), encrypted TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'ready' CHECK(state IN ('ready','sending','reauthorize')), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
ALTER TABLE exports ADD COLUMN saga_state TEXT NOT NULL DEFAULT 'not_sent' CHECK(saga_state IN ('not_sent','sending','queued','rejected','unknown'));
ALTER TABLE exports ADD COLUMN saga_sent_at TEXT;
