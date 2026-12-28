-- Private contractual installment schedules and declared cash-flow scenarios; no payment or ledger writes.
CREATE TABLE finance_plans(
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 mode TEXT NOT NULL CHECK(mode IN ('installments','forecast')),
 data TEXT NOT NULL CHECK(json_valid(data) AND json_type(data)='object' AND length(data)<=16000),
 revision TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_by TEXT NOT NULL REFERENCES users(id), changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT
);
CREATE INDEX finance_plan_scope ON finance_plans(workspace_id,client_id,mode,archived_at,updated_at,id);
CREATE TABLE finance_plan_versions(
 record_id TEXT NOT NULL REFERENCES finance_plans(id), version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50),
 revision TEXT NOT NULL UNIQUE, changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reason TEXT NOT NULL CHECK(length(reason)<=180), snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 PRIMARY KEY(record_id,version_no)
);
CREATE TRIGGER finance_plan_insert BEFORE INSERT ON finance_plans WHEN
 NEW.reason<>'' OR NEW.archived_at IS NOT NULL OR NEW.changed_by<>NEW.created_by
 OR NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (SELECT count(*) FROM finance_plans WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND mode=NEW.mode)>=100
BEGIN SELECT RAISE(ABORT,'finance_plan_guard'); END;
CREATE TRIGGER finance_plan_update BEFORE UPDATE ON finance_plans WHEN
 OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.mode<>OLD.mode
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR (NEW.archived_at IS NOT NULL AND NEW.data<>OLD.data)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (SELECT count(*) FROM finance_plan_versions WHERE record_id=OLD.id)>=CASE WHEN NEW.archived_at IS NULL THEN 49 ELSE 50 END
BEGIN SELECT RAISE(ABORT,'finance_plan_guard'); END;
CREATE UNIQUE INDEX finance_installment_active ON finance_plans(workspace_id,client_id,json_extract(data,'$.document_id')) WHERE mode='installments' AND archived_at IS NULL;
CREATE TRIGGER finance_plan_ref_insert BEFORE INSERT ON finance_plans WHEN NEW.mode='installments' AND NOT EXISTS(
 SELECT 1 FROM invoice_tracking t JOIN documents d ON d.id=t.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id
 WHERE t.workspace_id=NEW.workspace_id AND t.client_id=NEW.client_id AND t.document_id=json_extract(NEW.data,'$.document_id') 
 AND t.revision=json_extract(NEW.data,'$.tracking_revision') AND t.source_hash=json_extract(NEW.data,'$.source_hash')
 AND t.direction=json_extract(NEW.data,'$.direction') AND t.basis=json_extract(NEW.data,'$.basis') AND t.currency=json_extract(NEW.data,'$.currency')
 AND t.amount_cents=json_extract(NEW.data,'$.amount_cents') AND d.kind='invoice' AND d.status IN ('approved','exported'))
BEGIN SELECT RAISE(ABORT,'finance_plan_guard'); END;
CREATE TRIGGER finance_plan_ref_update BEFORE UPDATE OF data ON finance_plans WHEN NEW.mode='installments' AND (
 json_extract(NEW.data,'$.document_id') IS NOT json_extract(OLD.data,'$.document_id') OR NOT EXISTS(
 SELECT 1 FROM invoice_tracking t JOIN documents d ON d.id=t.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id
 WHERE t.workspace_id=NEW.workspace_id AND t.client_id=NEW.client_id AND t.document_id=json_extract(NEW.data,'$.document_id') 
 AND t.revision=json_extract(NEW.data,'$.tracking_revision') AND t.source_hash=json_extract(NEW.data,'$.source_hash')
 AND t.direction=json_extract(NEW.data,'$.direction') AND t.basis=json_extract(NEW.data,'$.basis') AND t.currency=json_extract(NEW.data,'$.currency')
 AND t.amount_cents=json_extract(NEW.data,'$.amount_cents') AND d.kind='invoice' AND d.status IN ('approved','exported')))
BEGIN SELECT RAISE(ABORT,'finance_plan_guard'); END;
CREATE TRIGGER finance_plan_history_0 AFTER INSERT ON finance_plans BEGIN
 INSERT INTO finance_plan_versions(record_id,version_no,revision,reason,snapshot) VALUES(NEW.id,1,NEW.revision,NEW.reason,json_object('id',NEW.id,'client_id',NEW.client_id,'mode',NEW.mode,'data',json(NEW.data),'revision',NEW.revision,'archived_at',NEW.archived_at,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER finance_plan_history_1 AFTER UPDATE ON finance_plans BEGIN
 INSERT INTO finance_plan_versions(record_id,version_no,revision,reason,snapshot) VALUES(NEW.id,(SELECT count(*)+1 FROM finance_plan_versions WHERE record_id=NEW.id),NEW.revision,NEW.reason,json_object('id',NEW.id,'client_id',NEW.client_id,'mode',NEW.mode,'data',json(NEW.data),'revision',NEW.revision,'archived_at',NEW.archived_at,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER finance_plan_no_delete BEFORE DELETE ON finance_plans BEGIN SELECT RAISE(ABORT,'finance_plan_immutable'); END;
CREATE TRIGGER finance_plan_version_no_update BEFORE UPDATE ON finance_plan_versions BEGIN SELECT RAISE(ABORT,'finance_plan_immutable'); END;
CREATE TRIGGER finance_plan_version_no_delete BEFORE DELETE ON finance_plan_versions BEGIN SELECT RAISE(ABORT,'finance_plan_immutable'); END;
