-- No XML/PDF bytes, provider errors or secrets. Atomically consumed confirmation.
CREATE TABLE anaf_pdf_challenges (
 hash TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 owner_id TEXT NOT NULL REFERENCES users(id),
 session_hash TEXT NOT NULL,
 client_id TEXT NOT NULL REFERENCES clients(id),
 cui TEXT NOT NULL,
 file_id TEXT NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('mock','production')),
 action TEXT NOT NULL CHECK(action IN ('pdf','dac9-validation')),
 declaration_code TEXT NOT NULL,
 sha256 TEXT NOT NULL,
 source_version TEXT NOT NULL,
 byte_count INTEGER NOT NULL CHECK(byte_count BETWEEN 1 AND 2097152),
 created_ms INTEGER NOT NULL,
 expires_ms INTEGER NOT NULL CHECK(expires_ms>created_ms AND expires_ms-created_ms<=300000),
 CHECK(action!='dac9-validation' OR declaration_code='DAC9')
);
CREATE INDEX anaf_pdf_challenge_scope ON anaf_pdf_challenges(workspace_id,owner_id,session_hash,client_id,expires_ms);
