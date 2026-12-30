-- The unreadable area shown to the client and the new photo sent in reply.
-- The refused original stays in the file and in history.
CREATE TABLE document_corrections(
 document_id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 area TEXT CHECK(area IS NULL OR json_valid(area) AND length(area)<=120),
 replacement_id TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX document_corrections_replacement ON document_corrections(replacement_id);
