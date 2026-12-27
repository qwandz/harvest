-- One encrypted credential bundle per cabinet, company and provider.
CREATE TABLE external_connections(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 provider TEXT NOT NULL CHECK(provider IN ('fgo','oblio','smartbill')),
 encrypted TEXT NOT NULL,
 revision TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'configured' CHECK(state IN ('configured','verified','failed')),
 checked_at TEXT,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,client_id,provider)
);
