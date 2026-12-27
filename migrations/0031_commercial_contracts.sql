CREATE TABLE commercial_contracts (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 created_by TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, counterparty TEXT NOT NULL, reference TEXT, reference_key TEXT,
 start_date TEXT, end_date TEXT, next_date TEXT, cadence TEXT NOT NULL CHECK(cadence IN ('manual','monthly','quarterly','yearly','other')),
 template_source_id TEXT REFERENCES commercial_drafts(id), template_source_revision TEXT,
 template_snapshot TEXT CHECK(template_snapshot IS NULL OR (json_valid(template_snapshot) AND json_type(template_snapshot)='object')),
 revision TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT,
 CHECK((template_source_id IS NULL AND template_source_revision IS NULL AND template_snapshot IS NULL) OR (template_source_id IS NOT NULL AND template_source_revision IS NOT NULL AND template_snapshot IS NOT NULL)),
 UNIQUE(workspace_id,client_id,reference_key)
);
CREATE INDEX commercial_contract_scope ON commercial_contracts(workspace_id,client_id,archived_at,next_date,id);
CREATE TRIGGER commercial_contract_cap BEFORE INSERT ON commercial_contracts WHEN (SELECT count(*) FROM commercial_contracts WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=50
BEGIN SELECT RAISE(ABORT,'commercial_contract_limit'); END;
CREATE TRIGGER commercial_contract_scope BEFORE INSERT ON commercial_contracts WHEN NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
BEGIN SELECT RAISE(ABORT,'commercial_contract_scope'); END;
CREATE TRIGGER commercial_contract_immutable BEFORE UPDATE ON commercial_contracts WHEN OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
BEGIN SELECT RAISE(ABORT,'commercial_contract_immutable'); END;
CREATE TRIGGER commercial_contract_template_insert BEFORE INSERT ON commercial_contracts WHEN NEW.template_source_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM commercial_drafts d WHERE d.id=NEW.template_source_id AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id AND d.revision=NEW.template_source_revision AND d.archived_at IS NULL
 AND d.title=json_extract(NEW.template_snapshot,'$.title') AND d.recipient=json_extract(NEW.template_snapshot,'$.recipient') AND json(d.lines)=json(json_extract(NEW.template_snapshot,'$.lines'))
) BEGIN SELECT RAISE(ABORT,'commercial_contract_template_stale'); END;
CREATE TRIGGER commercial_contract_template_update BEFORE UPDATE ON commercial_contracts WHEN NEW.template_source_id IS NOT NULL AND (NEW.template_source_id IS NOT OLD.template_source_id OR NEW.template_source_revision IS NOT OLD.template_source_revision OR NEW.template_snapshot IS NOT OLD.template_snapshot) AND NOT EXISTS(
 SELECT 1 FROM commercial_drafts d WHERE d.id=NEW.template_source_id AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id AND d.revision=NEW.template_source_revision AND d.archived_at IS NULL
 AND d.title=json_extract(NEW.template_snapshot,'$.title') AND d.recipient=json_extract(NEW.template_snapshot,'$.recipient') AND json(d.lines)=json(json_extract(NEW.template_snapshot,'$.lines'))
) BEGIN SELECT RAISE(ABORT,'commercial_contract_template_stale'); END;
