-- Private payment proposals and prospective relationship notes. No bank, client, or message writes.
CREATE TABLE commercial_review_work(
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT REFERENCES clients(id),
 mode TEXT NOT NULL CHECK(mode IN ('payments','prospects')),
 data TEXT NOT NULL CHECK(json_valid(data) AND json_type(data)='object' AND length(data)<=20000),
 state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','reviewed','cancelled')),
 revision TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_by TEXT NOT NULL REFERENCES users(id), changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(mode<>'payments' OR client_id IS NOT NULL),CHECK(mode<>'prospects' OR state<>'reviewed')
);
CREATE INDEX commercial_review_scope ON commercial_review_work(workspace_id,mode,client_id,state,updated_at,id);
CREATE TABLE commercial_review_versions(
 record_id TEXT NOT NULL REFERENCES commercial_review_work(id), version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50),
 revision TEXT NOT NULL UNIQUE, changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reason TEXT NOT NULL CHECK(length(reason)<=180), snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 PRIMARY KEY(record_id,version_no)
);
CREATE TRIGGER commercial_review_insert BEFORE INSERT ON commercial_review_work WHEN
 NEW.reason<>'' OR NEW.state<>'draft' OR NEW.changed_by<>NEW.created_by
 OR (NEW.client_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id))
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (NEW.mode='payments' AND (SELECT count(*) FROM commercial_review_work WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND mode=NEW.mode)>=100)
 OR (NEW.mode='prospects' AND (SELECT count(*) FROM commercial_review_work WHERE workspace_id=NEW.workspace_id AND mode=NEW.mode)>=200)
BEGIN SELECT RAISE(ABORT,'commercial_review_guard'); END;
CREATE TRIGGER commercial_review_payment_insert BEFORE INSERT ON commercial_review_work WHEN NEW.mode='payments' AND (
 json_type(NEW.data,'$.lines') IS NOT 'array' OR json_array_length(NEW.data,'$.lines') NOT BETWEEN 1 AND 25
 OR (SELECT count(DISTINCT json_extract(j.value,'$.id')) FROM json_each(NEW.data,'$.lines') j)<>json_array_length(NEW.data,'$.lines')
 OR EXISTS(SELECT 1 FROM json_each(NEW.data,'$.lines') j WHERE
 json_type(j.value,'$.proposed_minor') IS NOT 'integer' OR json_extract(j.value,'$.proposed_minor')<=0
 OR json_extract(j.value,'$.proposed_minor')>json_extract(j.value,'$.remaining_minor')
 OR NOT EXISTS(SELECT 1 FROM invoice_tracking t JOIN documents d ON d.id=t.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id WHERE t.document_id=json_extract(j.value,'$.id') AND t.workspace_id=NEW.workspace_id AND t.client_id=NEW.client_id AND t.direction='outgoing' AND t.currency=json_extract(NEW.data,'$.currency') AND d.kind='invoice' AND d.status IN ('approved','exported'))
 OR EXISTS(SELECT 1 FROM commercial_review_work p JOIN json_each(p.data,'$.lines') old WHERE p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.mode='payments' AND p.state<>'cancelled' AND json_extract(old.value,'$.id')=json_extract(j.value,'$.id'))))
BEGIN SELECT RAISE(ABORT,'commercial_review_guard'); END;
CREATE TRIGGER commercial_review_update BEFORE UPDATE ON commercial_review_work WHEN
 OLD.state='cancelled' OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id OR NEW.mode<>OLD.mode
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR (NEW.mode='payments' AND (NEW.data<>OLD.data OR NEW.state=OLD.state OR NEW.state='draft'))
 OR (NEW.state='cancelled' AND NEW.data<>OLD.data)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (SELECT count(*) FROM commercial_review_versions WHERE record_id=OLD.id)>=CASE WHEN NEW.state='cancelled' THEN 50 ELSE 49 END
BEGIN SELECT RAISE(ABORT,'commercial_review_guard'); END;
CREATE TRIGGER commercial_review_initial AFTER INSERT ON commercial_review_work BEGIN
 INSERT INTO commercial_review_versions(record_id,revision,version_no,reason,snapshot) VALUES(NEW.id,NEW.revision,1,NEW.reason,
 json_object('id',NEW.id,'client_id',NEW.client_id,'mode',NEW.mode,'data',json(NEW.data),'state',NEW.state,'revision',NEW.revision,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER commercial_review_history AFTER UPDATE ON commercial_review_work BEGIN
 INSERT INTO commercial_review_versions(record_id,revision,version_no,reason,snapshot) VALUES(NEW.id,NEW.revision,(SELECT count(*)+1 FROM commercial_review_versions WHERE record_id=NEW.id),NEW.reason,
 json_object('id',NEW.id,'client_id',NEW.client_id,'mode',NEW.mode,'data',json(NEW.data),'state',NEW.state,'revision',NEW.revision,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER commercial_review_no_delete BEFORE DELETE ON commercial_review_work BEGIN SELECT RAISE(ABORT,'commercial_review_immutable'); END;
CREATE TRIGGER commercial_review_version_no_update BEFORE UPDATE ON commercial_review_versions BEGIN SELECT RAISE(ABORT,'commercial_review_immutable'); END;
CREATE TRIGGER commercial_review_version_no_delete BEFORE DELETE ON commercial_review_versions BEGIN SELECT RAISE(ABORT,'commercial_review_immutable'); END;
