-- Owner-only external observation record and manual internal review disposition.
-- Not a scanner, technical quarantine, hold, approval, or access control.
CREATE TABLE document_security_review(
 id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 50),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 document_id TEXT NOT NULL,
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64 AND source_hash NOT GLOB '*[^a-f0-9]*'),
 source_version TEXT NOT NULL CHECK(length(source_version)=64 AND source_version NOT GLOB '*[^a-f0-9]*'),
 disposition TEXT NOT NULL CHECK(disposition IN ('review_pending','retain_for_review','reviewed_note')),
 data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object' AND length(data_json)<=4096),
 source_json TEXT NOT NULL CHECK(json_valid(source_json) AND json_type(source_json)='object' AND length(source_json)<=2048),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(id,revision)
);
CREATE INDEX document_security_review_scope ON document_security_review(workspace_id,client_id,id,revision);
CREATE UNIQUE INDEX document_security_review_identity ON document_security_review(workspace_id,client_id,document_id) WHERE revision=1;
CREATE TRIGGER document_security_review_guard BEFORE INSERT ON document_security_review
 WHEN NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR EXISTS(SELECT 1 FROM document_security_review r WHERE r.id=NEW.id AND (r.workspace_id<>NEW.workspace_id OR r.client_id<>NEW.client_id OR r.document_id<>NEW.document_id))
 OR NEW.revision<>COALESCE((SELECT MAX(r.revision)+1 FROM document_security_review r WHERE r.id=NEW.id),1)
 BEGIN SELECT RAISE(ABORT,'document_security_review_guard'); END;
CREATE TRIGGER document_security_review_immutable_update BEFORE UPDATE ON document_security_review
 BEGIN SELECT RAISE(ABORT,'document_security_review_immutable'); END;
CREATE TRIGGER document_security_review_immutable_delete BEFORE DELETE ON document_security_review
 WHEN EXISTS(SELECT 1 FROM clients c WHERE c.id=OLD.client_id AND c.workspace_id=OLD.workspace_id)
 BEGIN SELECT RAISE(ABORT,'document_security_review_immutable'); END;
