CREATE TABLE anaf_apps(
 workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id),
 encrypted TEXT NOT NULL,
 revision TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE anaf_connections ADD COLUMN app_revision TEXT NOT NULL DEFAULT 'server';
ALTER TABLE oauth_states ADD COLUMN app_revision TEXT;
CREATE TABLE integration_checks(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 provider TEXT NOT NULL CHECK(provider IN ('registry','anaf','saga')),
 state TEXT NOT NULL CHECK(state IN ('verified','failed')),
 http_status INTEGER,
 message TEXT NOT NULL,
 checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,client_id,provider)
);
