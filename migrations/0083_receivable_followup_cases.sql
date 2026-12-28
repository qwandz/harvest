-- Private receivable follow-up cases, unrelated to actual payment or due date writes.
CREATE TABLE receivable_followup_cases(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 document_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 50),
 source_json TEXT NOT NULL CHECK(json_valid(source_json) AND json_type(source_json)='object' AND length(source_json)<=4096),
 data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object' AND length(data_json)<=4096),
 closed INTEGER NOT NULL CHECK(closed IN (0,1)),
 created_by TEXT NOT NULL REFERENCES users(id),
 changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(closed=(json_extract(data_json,'$.outcome')='closed')),
 CHECK(json_extract(source_json,'$.document_id') IS document_id)
);
CREATE UNIQUE INDEX receivable_followup_one_active ON receivable_followup_cases(workspace_id,client_id,document_id) WHERE closed=0;
CREATE INDEX receivable_followup_scope ON receivable_followup_cases(workspace_id,client_id,updated_at,id);
CREATE TABLE receivable_followup_versions(
 case_id TEXT NOT NULL REFERENCES receivable_followup_cases(id),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 50),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 PRIMARY KEY(case_id,revision)
);
CREATE TRIGGER receivable_followup_insert_guard BEFORE INSERT ON receivable_followup_cases
 WHEN NEW.revision<>1 OR NEW.closed<>0 OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (SELECT COUNT(*) FROM receivable_followup_cases r WHERE r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id)>=500
 BEGIN SELECT RAISE(ABORT,'receivable_followup_guard'); END;
CREATE TRIGGER receivable_followup_update_guard BEFORE UPDATE ON receivable_followup_cases
 WHEN NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id
 OR NEW.document_id IS NOT OLD.document_id OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at
 OR NEW.revision<>OLD.revision+1 OR length(trim(json_extract(NEW.data_json,'$.note')))=0
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 BEGIN SELECT RAISE(ABORT,'receivable_followup_guard'); END;
CREATE TRIGGER receivable_followup_history_create AFTER INSERT ON receivable_followup_cases BEGIN
 INSERT INTO receivable_followup_versions(case_id,revision,snapshot) VALUES(NEW.id,NEW.revision,
 json_object('id',NEW.id,'document_id',NEW.document_id,'revision',NEW.revision,'source',json(NEW.source_json),'data',json(NEW.data_json),'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER receivable_followup_history_update AFTER UPDATE ON receivable_followup_cases BEGIN
 INSERT INTO receivable_followup_versions(case_id,revision,snapshot) VALUES(NEW.id,NEW.revision,
 json_object('id',NEW.id,'document_id',NEW.document_id,'revision',NEW.revision,'source',json(NEW.source_json),'data',json(NEW.data_json),'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER receivable_followup_no_delete BEFORE DELETE ON receivable_followup_cases BEGIN SELECT RAISE(ABORT,'receivable_followup_immutable'); END;
CREATE TRIGGER receivable_followup_versions_no_update BEFORE UPDATE ON receivable_followup_versions BEGIN SELECT RAISE(ABORT,'receivable_followup_immutable'); END;
CREATE TRIGGER receivable_followup_versions_no_delete BEFORE DELETE ON receivable_followup_versions BEGIN SELECT RAISE(ABORT,'receivable_followup_immutable'); END;
