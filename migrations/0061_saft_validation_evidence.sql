-- Operator-reported, owner-private references to manually obtained D406
-- validator evidence. This does not validate XML, file anything, or record
-- authority acceptance; the declaration register remains independent.
CREATE TABLE saft_validation_evidence (
 id TEXT NOT NULL PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 record_id TEXT NOT NULL REFERENCES declaration_work(id),declaration_revision TEXT NOT NULL,
 declaration_doc TEXT NOT NULL REFERENCES documents(id),declaration_sha256 TEXT NOT NULL CHECK(length(declaration_sha256)=64 AND declaration_sha256 NOT GLOB '*[^0-9a-f]*'),
 validator_doc TEXT NOT NULL REFERENCES documents(id),validator_sha256 TEXT NOT NULL CHECK(length(validator_sha256)=64 AND validator_sha256 NOT GLOB '*[^0-9a-f]*'),
 validator_name TEXT NOT NULL CHECK(length(validator_name) BETWEEN 1 AND 1000),validator_version TEXT NOT NULL CHECK(length(trim(validator_version)) BETWEEN 1 AND 80),
 observed_date TEXT NOT NULL CHECK(observed_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(observed_date,'+0 days') IS observed_date),
 reported_status TEXT NOT NULL CHECK(reported_status IN ('no_errors_reported','warnings_reported','errors_reported')),
 note TEXT NOT NULL CHECK(length(trim(note)) BETWEEN 1 AND 240),
 created_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(declaration_doc<>validator_doc AND declaration_sha256<>validator_sha256),
 UNIQUE(workspace_id,validator_doc)
);
CREATE INDEX saft_validation_scope ON saft_validation_evidence(workspace_id,client_id,record_id,created_at DESC,id);
CREATE TRIGGER saft_validation_guard BEFORE INSERT ON saft_validation_evidence WHEN
 NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=u.id))
 OR NOT EXISTS(SELECT 1 FROM declaration_work r JOIN documents d ON d.id=r.declaration_doc AND d.workspace_id=r.workspace_id AND d.client_id=r.client_id
  WHERE r.id=NEW.record_id AND r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.form_code='D406' AND r.state IN ('prepared','submitted','accepted','rejected') AND r.revision=NEW.declaration_revision AND r.declaration_doc=NEW.declaration_doc
  AND (r.receipt_doc IS NULL OR r.receipt_doc<>NEW.validator_doc) AND d.kind='other' AND d.mime='application/xml' AND d.status<>'rejected' AND d.sha256=NEW.declaration_sha256)
 OR NOT EXISTS(SELECT 1 FROM documents v WHERE v.id=NEW.validator_doc AND v.workspace_id=NEW.workspace_id AND v.client_id=NEW.client_id AND v.uploader=NEW.created_by AND v.source='upload' AND v.kind='other' AND v.mime IN ('application/pdf','application/xml') AND v.status<>'rejected' AND v.sha256=NEW.validator_sha256 AND v.name=NEW.validator_name)
 OR (SELECT count(*) FROM saft_validation_evidence WHERE workspace_id=NEW.workspace_id AND record_id=NEW.record_id)>=30
 OR (SELECT count(*) FROM saft_validation_evidence WHERE workspace_id=NEW.workspace_id)>=1000
BEGIN SELECT RAISE(ABORT,'saft_validation_guard'); END;
CREATE TRIGGER saft_validation_no_update BEFORE UPDATE ON saft_validation_evidence BEGIN SELECT RAISE(ABORT,'saft_validation_immutable'); END;
CREATE TRIGGER saft_validation_no_delete BEFORE DELETE ON saft_validation_evidence BEGIN SELECT RAISE(ABORT,'saft_validation_immutable'); END;
