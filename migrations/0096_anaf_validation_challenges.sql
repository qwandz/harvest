-- No file content or provider message stored. Consent challenge is consumed by DELETE RETURNING.
CREATE TABLE anaf_validation_challenges (
 hash TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 owner_id TEXT NOT NULL REFERENCES users(id),
 session_hash TEXT NOT NULL,
 client_id TEXT NOT NULL REFERENCES clients(id),
 cui TEXT NOT NULL,
 file_id TEXT NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('mock','production')),
 declaration_code TEXT NOT NULL,
 sha256 TEXT NOT NULL,
 byte_count INTEGER NOT NULL CHECK(byte_count BETWEEN 1 AND 2097152),
 created_ms INTEGER NOT NULL,
 expires_ms INTEGER NOT NULL CHECK(expires_ms>created_ms AND expires_ms-created_ms<=300000)
);
CREATE INDEX anaf_validation_scope ON anaf_validation_challenges(workspace_id,owner_id,session_hash,client_id,expires_ms);
