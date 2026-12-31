-- The same attachment can arrive again, from another message or another route. The document stays one; each arrival is kept.
CREATE TABLE mail_intake_repeats(
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id), document_id TEXT NOT NULL,
 source_type TEXT NOT NULL CHECK(source_type IN ('eml','graph')),
 verification TEXT NOT NULL CHECK((source_type='eml' AND verification='declared') OR (source_type='graph' AND verification='provider_observed')),
 source_sha256 TEXT NOT NULL CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^0-9a-f]*'),
 attachment_sha256 TEXT NOT NULL CHECK(length(attachment_sha256)=64 AND attachment_sha256 NOT GLOB '*[^0-9a-f]*'),
 filed_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(document_id,source_sha256)
);
CREATE INDEX mail_intake_repeats_scope ON mail_intake_repeats(workspace_id,client_id,created_at);
CREATE INDEX mail_intake_repeats_source ON mail_intake_repeats(workspace_id,source_sha256);
CREATE INDEX mail_intake_source ON mail_intake_provenance(workspace_id,source_sha256);
CREATE TRIGGER mail_intake_repeats_fixed BEFORE UPDATE ON mail_intake_repeats BEGIN SELECT RAISE(ABORT,'mail_repeat_fixed'); END;
CREATE TRIGGER mail_intake_repeats_match BEFORE INSERT ON mail_intake_repeats
WHEN NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=NEW.document_id AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id AND d.sha256=NEW.attachment_sha256)
BEGIN SELECT RAISE(ABORT,'mail_repeat_scope'); END;
CREATE TRIGGER mail_intake_repeats_gone AFTER DELETE ON documents BEGIN DELETE FROM mail_intake_repeats WHERE document_id=OLD.id; END;
