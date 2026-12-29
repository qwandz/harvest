CREATE TABLE client_source_bundles (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 id TEXT NOT NULL,
 sha256 TEXT NOT NULL,
 filename TEXT NOT NULL,
 line_count INTEGER NOT NULL,
 client_count INTEGER NOT NULL,
 encrypted TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,sha256)
);
CREATE TABLE client_confidential (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 source_id TEXT,
 revision TEXT NOT NULL,
 cnp_count INTEGER NOT NULL DEFAULT 0,
 iban_count INTEGER NOT NULL DEFAULT 0,
 phone_count INTEGER NOT NULL DEFAULT 0,
 line_count INTEGER NOT NULL DEFAULT 0,
 encrypted TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,client_id),
 FOREIGN KEY(workspace_id,source_id) REFERENCES client_source_bundles(workspace_id,id)
);
