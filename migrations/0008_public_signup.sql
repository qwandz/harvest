ALTER TABLE workspaces ADD COLUMN access_mode TEXT NOT NULL DEFAULT 'private' CHECK(access_mode IN ('private','pilot','commercial'));
CREATE TABLE pilot_usage(
 workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id),
 document_count INTEGER NOT NULL DEFAULT 0,
 bytes_reserved INTEGER NOT NULL DEFAULT 0,
 bank_count INTEGER NOT NULL DEFAULT 0,
 export_count INTEGER NOT NULL DEFAULT 0,
 action_count INTEGER NOT NULL DEFAULT 0
);
