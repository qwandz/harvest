CREATE TABLE client_profiles (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 legal_form TEXT NOT NULL CHECK(legal_form IN ('srl','pfa','ong','cult','professional','ii','if','other','unknown')),
 activity TEXT NOT NULL DEFAULT '',
 caen TEXT NOT NULL DEFAULT '',
 registration TEXT NOT NULL DEFAULT '',
 vat_id TEXT NOT NULL DEFAULT '',
 phone TEXT NOT NULL DEFAULT '',
 address TEXT NOT NULL DEFAULT '',
 source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','import')),
 revision TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,client_id)
);
