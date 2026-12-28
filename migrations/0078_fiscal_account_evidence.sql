-- Independent private comparisons and SPV reference observations.
-- Every correction is a new version; no document/status/permission mutations.
CREATE TABLE fiscal_account_evidence(
 id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 50),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 mode TEXT NOT NULL CHECK(mode IN ('rol','treasury','notice','mandate')),
 reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 100),
 observed_date TEXT NOT NULL CHECK(length(observed_date)=10),
 data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object' AND length(data_json)<=4096),
 source_document_id TEXT,
 source_hash TEXT CHECK(source_hash IS NULL OR length(source_hash)=64),
 source_stamp TEXT CHECK(source_stamp IS NULL OR json_valid(source_stamp)),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(id,revision),
 CHECK((source_document_id IS NULL AND source_hash IS NULL AND source_stamp IS NULL) OR (source_document_id IS NOT NULL AND source_hash IS NOT NULL AND source_stamp IS NOT NULL))
);
CREATE INDEX fiscal_account_evidence_scope ON fiscal_account_evidence(workspace_id,client_id,mode,id,revision);
CREATE TRIGGER fiscal_account_evidence_guard BEFORE INSERT ON fiscal_account_evidence
 WHEN NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant')
 OR EXISTS(SELECT 1 FROM fiscal_account_evidence r WHERE r.id=NEW.id AND (r.workspace_id<>NEW.workspace_id OR r.client_id<>NEW.client_id OR r.mode<>NEW.mode))
 OR NEW.revision<>COALESCE((SELECT MAX(r.revision)+1 FROM fiscal_account_evidence r WHERE r.id=NEW.id),1)
 BEGIN SELECT RAISE(ABORT,'fiscal_account_evidence_guard'); END;
CREATE TRIGGER fiscal_account_evidence_immutable_update BEFORE UPDATE ON fiscal_account_evidence
 BEGIN SELECT RAISE(ABORT,'fiscal_account_evidence_immutable'); END;
-- Ordinary versions may not be manually removed. Authorized parent retention
-- operations, if implemented separately, remain subject to their own controls.
CREATE TRIGGER fiscal_account_evidence_immutable_delete BEFORE DELETE ON fiscal_account_evidence
 WHEN EXISTS(SELECT 1 FROM clients c WHERE c.id=OLD.client_id AND c.workspace_id=OLD.workspace_id)
 BEGIN SELECT RAISE(ABORT,'fiscal_account_evidence_immutable'); END;
