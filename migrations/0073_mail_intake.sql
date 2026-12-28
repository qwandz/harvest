-- Owner-private provenance; original attachment is stored only as a document.
CREATE TABLE mail_intake_provenance (
 id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,client_id TEXT NOT NULL,document_id TEXT NOT NULL UNIQUE,
 source_type TEXT NOT NULL CHECK(source_type IN ('eml','graph')),
 verification TEXT NOT NULL CHECK((source_type='eml' AND verification='declared') OR (source_type='graph' AND verification='provider_observed')),
 source_sha256 TEXT NOT NULL CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^0-9a-f]*'),
 message_sha256 TEXT NOT NULL CHECK(length(message_sha256)=64 AND message_sha256 NOT GLOB '*[^0-9a-f]*'),
 attachment_sha256 TEXT NOT NULL CHECK(length(attachment_sha256)=64 AND attachment_sha256 NOT GLOB '*[^0-9a-f]*'),
 source_name_hash TEXT NOT NULL CHECK(length(source_name_hash)=64 AND source_name_hash NOT GLOB '*[^0-9a-f]*'),
 part_mime TEXT NOT NULL CHECK(length(part_mime) BETWEEN 1 AND 100),
 part_encoding TEXT CHECK(part_encoding IS NULL OR part_encoding IN ('base64','quoted-printable','7bit','8bit','binary')),
 part_index INTEGER CHECK(part_index IS NULL OR part_index BETWEEN 0 AND 1000),
 filed_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((source_type='eml' AND part_index IS NOT NULL AND part_encoding IS NOT NULL) OR (source_type='graph' AND part_index IS NULL AND part_encoding IS NULL))
);
CREATE INDEX mail_intake_scope ON mail_intake_provenance(workspace_id,client_id,id);
CREATE TRIGGER mail_intake_scope_insert BEFORE INSERT ON mail_intake_provenance WHEN
 NOT EXISTS(SELECT 1 FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id
 WHERE d.id=NEW.document_id AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id
 AND d.sha256=NEW.attachment_sha256 AND d.uploader=NEW.filed_by)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.filed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members t WHERE t.user_id=u.id))
 BEGIN SELECT RAISE(ABORT,'mail_intake_scope'); END;
CREATE TRIGGER mail_intake_immutable_u BEFORE UPDATE ON mail_intake_provenance BEGIN SELECT RAISE(ABORT,'mail_intake_immutable'); END;
CREATE TRIGGER mail_intake_immutable_d BEFORE DELETE ON mail_intake_provenance BEGIN SELECT RAISE(ABORT,'mail_intake_immutable'); END;
CREATE TRIGGER mail_intake_document_delete BEFORE DELETE ON documents WHEN EXISTS(SELECT 1 FROM mail_intake_provenance p WHERE p.document_id=OLD.id) BEGIN SELECT RAISE(ABORT,'mail_intake_immutable'); END;
CREATE TRIGGER mail_intake_document_identity BEFORE UPDATE OF id,workspace_id,client_id,sha256,uploader ON documents WHEN EXISTS(SELECT 1 FROM mail_intake_provenance p WHERE p.document_id=OLD.id) AND (NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id OR NEW.sha256 IS NOT OLD.sha256 OR NEW.uploader IS NOT OLD.uploader) BEGIN SELECT RAISE(ABORT,'mail_intake_immutable'); END;
