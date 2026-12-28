-- Private source observations and external validator reports, never filing or official validation.
CREATE TABLE fiscal_dossier_inspections (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 record_id TEXT NOT NULL REFERENCES declaration_work(id), record_revision TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('declaration','receipt')), document_id TEXT NOT NULL REFERENCES documents(id),
 source_sha256 TEXT NOT NULL CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^0-9a-f]*'),
 source_version TEXT NOT NULL CHECK(length(source_version)=64 AND source_version NOT GLOB '*[^0-9a-f]*'),
 company_cui_hash TEXT NOT NULL CHECK(length(company_cui_hash)=64 AND company_cui_hash NOT GLOB '*[^0-9a-f]*'),
 db_stamp TEXT NOT NULL CHECK(json_valid(db_stamp) AND length(db_stamp)<=4096),
 head_stamp TEXT NOT NULL CHECK(json_valid(head_stamp) AND length(head_stamp)<=1024),
 result TEXT NOT NULL CHECK(json_valid(result) AND json_type(result)='object' AND length(result)<=24000),
 created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX fiscal_dossier_inspections_scope ON fiscal_dossier_inspections(workspace_id,client_id,record_id,role,created_at DESC,id);
CREATE TRIGGER fiscal_dossier_inspection_guard BEFORE INSERT ON fiscal_dossier_inspections WHEN
 NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members t WHERE t.user_id=u.id))
 OR NOT EXISTS(SELECT 1 FROM declaration_work r JOIN documents d ON d.id=NEW.document_id AND d.workspace_id=r.workspace_id AND d.client_id=r.client_id
 WHERE r.id=NEW.record_id AND r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.revision=NEW.record_revision AND ((NEW.role='declaration' AND r.declaration_doc=d.id) OR (NEW.role='receipt' AND r.receipt_doc=d.id)) AND d.sha256=NEW.source_sha256 AND d.kind='other' AND d.status<>'rejected')
 OR (SELECT count(*) FROM fiscal_dossier_inspections WHERE workspace_id=NEW.workspace_id AND record_id=NEW.record_id)>=40
 OR (SELECT count(*) FROM fiscal_dossier_inspections WHERE workspace_id=NEW.workspace_id)>=4000
 BEGIN SELECT RAISE(ABORT,'fiscal_dossier_guard'); END;
CREATE TRIGGER fiscal_dossier_inspection_no_update BEFORE UPDATE ON fiscal_dossier_inspections BEGIN SELECT RAISE(ABORT,'fiscal_dossier_immutable'); END;
CREATE TRIGGER fiscal_dossier_inspection_no_delete BEFORE DELETE ON fiscal_dossier_inspections BEGIN SELECT RAISE(ABORT,'fiscal_dossier_immutable'); END;
CREATE TABLE fiscal_dossier_validations (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 record_id TEXT NOT NULL REFERENCES declaration_work(id), record_revision TEXT NOT NULL,
 inspection_id TEXT NOT NULL REFERENCES fiscal_dossier_inspections(id),
 report_doc TEXT NOT NULL REFERENCES documents(id), report_sha256 TEXT NOT NULL CHECK(length(report_sha256)=64 AND report_sha256 NOT GLOB '*[^0-9a-f]*'),
 report_version TEXT NOT NULL CHECK(length(report_version)=64 AND report_version NOT GLOB '*[^0-9a-f]*'),
 report_db_stamp TEXT NOT NULL CHECK(json_valid(report_db_stamp) AND length(report_db_stamp)<=4096),
 report_head_stamp TEXT NOT NULL CHECK(json_valid(report_head_stamp) AND length(report_head_stamp)<=1024),
 result TEXT NOT NULL CHECK(result IN ('reported_pass','reported_fail')),
 tool TEXT NOT NULL CHECK(length(tool) BETWEEN 1 AND 120),
 tool_version TEXT NOT NULL CHECK(length(tool_version) BETWEEN 1 AND 80),
 checked_on TEXT NOT NULL CHECK(checked_on GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(checked_on,'+0 days') IS checked_on),
 reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 400),
 created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,report_doc)
);
CREATE INDEX fiscal_dossier_validations_scope ON fiscal_dossier_validations(workspace_id,client_id,record_id,created_at DESC,id);
CREATE TRIGGER fiscal_dossier_validation_guard BEFORE INSERT ON fiscal_dossier_validations WHEN
 NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members t WHERE t.user_id=u.id))
 OR NOT EXISTS(SELECT 1 FROM declaration_work r JOIN fiscal_dossier_inspections i ON i.id=NEW.inspection_id AND i.record_id=r.id AND i.record_revision=r.revision AND i.role='declaration' AND i.document_id=r.declaration_doc AND i.workspace_id=r.workspace_id AND i.client_id=r.client_id
 JOIN documents d ON d.id=i.document_id AND d.workspace_id=r.workspace_id AND d.client_id=r.client_id AND d.sha256=i.source_sha256 AND d.status<>'rejected'
 JOIN documents v ON v.id=NEW.report_doc AND v.workspace_id=r.workspace_id AND v.client_id=r.client_id AND v.sha256=NEW.report_sha256 AND v.status<>'rejected' AND v.kind='other' AND v.id<>d.id AND v.sha256<>d.sha256
 WHERE r.id=NEW.record_id AND r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.revision=NEW.record_revision AND r.form_code<>'D406' AND (r.receipt_doc IS NULL OR r.receipt_doc<>v.id))
 OR (SELECT count(*) FROM fiscal_dossier_validations WHERE workspace_id=NEW.workspace_id AND record_id=NEW.record_id)>=30
 OR (SELECT count(*) FROM fiscal_dossier_validations WHERE workspace_id=NEW.workspace_id)>=1000
 BEGIN SELECT RAISE(ABORT,'fiscal_dossier_guard'); END;
CREATE TRIGGER fiscal_dossier_validation_no_update BEFORE UPDATE ON fiscal_dossier_validations BEGIN SELECT RAISE(ABORT,'fiscal_dossier_immutable'); END;
CREATE TRIGGER fiscal_dossier_validation_no_delete BEFORE DELETE ON fiscal_dossier_validations BEGIN SELECT RAISE(ABORT,'fiscal_dossier_immutable'); END;
