-- Private Graph delegated mailbox; no message bodies, subjects or attachment bytes.
CREATE TABLE mail_graph_connections(
 id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),owner_id TEXT NOT NULL REFERENCES users(id),
 tenant_id TEXT NOT NULL,mailbox_subject TEXT NOT NULL,revision TEXT NOT NULL UNIQUE,token_revision TEXT NOT NULL,
 encrypted TEXT NOT NULL,expires_at INTEGER NOT NULL,config_hash TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,owner_id)
);
CREATE TABLE mail_graph_oauth_states(
 state_hash TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),owner_id TEXT NOT NULL REFERENCES users(id),
 session_hash TEXT NOT NULL,config_hash TEXT NOT NULL,encrypted_verifier TEXT NOT NULL,expires INTEGER NOT NULL,consumed INTEGER NOT NULL DEFAULT 0 CHECK(consumed IN (0,1))
);
CREATE INDEX mail_graph_state_scope ON mail_graph_oauth_states(workspace_id,owner_id,expires);
