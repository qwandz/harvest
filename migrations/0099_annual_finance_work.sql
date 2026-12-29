-- Private evidence worksheets. No accounting posting, tax calculation or payment side effects.
CREATE TABLE annual_finance_work(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 kind TEXT NOT NULL CHECK(kind IN ('opening','budget','pfa')),
 reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 120),reference_key TEXT NOT NULL CHECK(length(reference_key) BETWEEN 1 AND 240),
 scope_key TEXT NOT NULL CHECK(length(scope_key) BETWEEN 1 AND 180),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object' AND length(snapshot)<=90000),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','reviewed','cancelled')),
 revision TEXT NOT NULL UNIQUE,reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_by TEXT NOT NULL REFERENCES users(id),changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,kind,reference_key)
);
CREATE UNIQUE INDEX annual_finance_active_scope ON annual_finance_work(workspace_id,client_id,kind,scope_key) WHERE state<>'cancelled';
CREATE INDEX annual_finance_work_scope ON annual_finance_work(workspace_id,client_id,kind,created_at,id);
CREATE TABLE annual_finance_versions(
 record_id TEXT NOT NULL REFERENCES annual_finance_work(id),version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50),
 revision TEXT NOT NULL UNIQUE,state TEXT NOT NULL CHECK(state IN ('pending','reviewed','cancelled')),
 reason TEXT NOT NULL CHECK(length(reason)<=180),snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(record_id,version_no)
);
CREATE TRIGGER annual_finance_insert BEFORE INSERT ON annual_finance_work WHEN
 NEW.state<>'pending' OR NEW.reason<>'' OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR (SELECT count(*) FROM annual_finance_work WHERE workspace_id=NEW.workspace_id)>=1000
 BEGIN SELECT RAISE(ABORT,'annual_finance_guard'); END;
CREATE TRIGGER annual_finance_update BEFORE UPDATE ON annual_finance_work WHEN
 OLD.state='cancelled' OR NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id
 OR NEW.kind IS NOT OLD.kind OR NEW.reference IS NOT OLD.reference OR NEW.reference_key IS NOT OLD.reference_key OR NEW.scope_key IS NOT OLD.scope_key
 OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR (NEW.snapshot IS NOT OLD.snapshot AND (OLD.state<>'pending' OR NEW.state<>'pending'))
 OR (NEW.snapshot IS OLD.snapshot AND NEW.state=OLD.state)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.changed_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.changed_by))
 OR (SELECT count(*) FROM annual_finance_versions WHERE record_id=OLD.id)>=50
 BEGIN SELECT RAISE(ABORT,'annual_finance_guard'); END;
CREATE TRIGGER annual_finance_version_insert AFTER INSERT ON annual_finance_work BEGIN
 INSERT INTO annual_finance_versions(record_id,version_no,revision,state,reason,snapshot) VALUES(NEW.id,1,NEW.revision,NEW.state,NEW.reason,NEW.snapshot);
END;
CREATE TRIGGER annual_finance_version_update AFTER UPDATE ON annual_finance_work BEGIN
 INSERT INTO annual_finance_versions(record_id,version_no,revision,state,reason,snapshot)
 SELECT NEW.id,coalesce(max(version_no),0)+1,NEW.revision,NEW.state,NEW.reason,NEW.snapshot FROM annual_finance_versions WHERE record_id=NEW.id;
END;
CREATE TRIGGER annual_finance_no_delete BEFORE DELETE ON annual_finance_work BEGIN SELECT RAISE(ABORT,'annual_finance_immutable'); END;
CREATE TRIGGER annual_finance_version_no_update BEFORE UPDATE ON annual_finance_versions BEGIN SELECT RAISE(ABORT,'annual_finance_immutable'); END;
CREATE TRIGGER annual_finance_version_no_delete BEFORE DELETE ON annual_finance_versions BEGIN SELECT RAISE(ABORT,'annual_finance_immutable'); END;
