-- Independent private engagement evidence and permanent firm runbooks.
-- Every correction is a new version; no document/status/permission mutations.
CREATE TABLE practice_lifecycle_evidence(
 id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 50),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 mode TEXT NOT NULL CHECK(mode IN ('engagements','runbooks')),
 reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 100),
 data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object' AND length(data_json)<=16384),
 source_document_id TEXT,
 source_hash TEXT CHECK(source_hash IS NULL OR length(source_hash)=64),
 source_stamp TEXT CHECK(source_stamp IS NULL OR json_valid(source_stamp)),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(id,revision),
 CHECK(mode<>'engagements' OR source_document_id IS NOT NULL),
 CHECK((source_document_id IS NULL AND source_hash IS NULL AND source_stamp IS NULL) OR (source_document_id IS NOT NULL AND source_hash IS NOT NULL AND source_stamp IS NOT NULL))
);
CREATE INDEX practice_lifecycle_evidence_scope ON practice_lifecycle_evidence(workspace_id,client_id,mode,id,revision);
CREATE TRIGGER practice_lifecycle_evidence_guard BEFORE INSERT ON practice_lifecycle_evidence
 WHEN NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR EXISTS(SELECT 1 FROM practice_lifecycle_evidence r WHERE r.id=NEW.id AND (r.workspace_id<>NEW.workspace_id OR r.client_id<>NEW.client_id OR r.mode<>NEW.mode))
 OR NEW.revision<>COALESCE((SELECT MAX(r.revision)+1 FROM practice_lifecycle_evidence r WHERE r.id=NEW.id),1)
 BEGIN SELECT RAISE(ABORT,'practice_lifecycle_evidence_guard'); END;
CREATE TRIGGER practice_lifecycle_evidence_immutable_update BEFORE UPDATE ON practice_lifecycle_evidence
 BEGIN SELECT RAISE(ABORT,'practice_lifecycle_evidence_immutable'); END;
-- Ordinary versions may not be manually removed. Authorized parent retention
-- operations, if implemented separately, remain subject to their own controls.
CREATE TRIGGER practice_lifecycle_evidence_immutable_delete BEFORE DELETE ON practice_lifecycle_evidence
 WHEN EXISTS(SELECT 1 FROM clients c WHERE c.id=OLD.client_id AND c.workspace_id=OLD.workspace_id)
 BEGIN SELECT RAISE(ABORT,'practice_lifecycle_evidence_immutable'); END;
