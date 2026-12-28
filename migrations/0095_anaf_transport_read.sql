-- Dedicated e-Transport OAuth registration. Never reuse e-Factura tokens.
CREATE TABLE anaf_transport_apps (
 workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id),
 revision TEXT NOT NULL,
 encrypted TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE anaf_transport_grants (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 app_revision TEXT NOT NULL,
 company_cui TEXT NOT NULL,
 environment TEXT NOT NULL CHECK(environment IN ('test','prod')),
 encrypted TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('ready','reading','reauthorize')),
 lease_id TEXT,
 lease_expires INTEGER,
 authorized_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((state='reading' AND lease_id IS NOT NULL AND lease_expires IS NOT NULL) OR (state!='reading' AND lease_id IS NULL AND lease_expires IS NULL)),
 PRIMARY KEY(workspace_id,client_id)
);
CREATE TABLE anaf_transport_oauth_states (
 hash TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 owner_id TEXT NOT NULL REFERENCES users(id),
 session_hash TEXT NOT NULL,
 app_revision TEXT NOT NULL,
 company_cui TEXT NOT NULL,
 environment TEXT NOT NULL CHECK(environment IN ('test','prod')),
 expires INTEGER NOT NULL
);
CREATE INDEX anaf_transport_state_scope ON anaf_transport_oauth_states(workspace_id,owner_id,expires);
