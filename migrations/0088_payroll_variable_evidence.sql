-- Private pseudonymous variable inputs, not salary calculation or payroll posting.
CREATE TABLE payroll_variable_entries(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 employee_id TEXT NOT NULL,
 employee_ref TEXT NOT NULL,
 employee_version INTEGER NOT NULL CHECK(employee_version>=1),
 month TEXT NOT NULL CHECK(month GLOB '20[0-9][0-9]-[0-9][0-9]' AND date(month||'-01','+0 days') IS month||'-01'),
 reference_key TEXT NOT NULL CHECK(length(reference_key) BETWEEN 1 AND 80),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 50),
 data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object' AND length(data_json)<=2048),
 cancelled INTEGER NOT NULL CHECK(cancelled IN (0,1)),
 created_by TEXT NOT NULL REFERENCES users(id), changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(cancelled=(json_extract(data_json,'$.state')='cancelled')),
 CHECK(reference_key=upper(json_extract(data_json,'$.reference'))),
 UNIQUE(workspace_id,client_id,employee_id,month,reference_key),
 FOREIGN KEY(workspace_id,client_id,employee_id) REFERENCES payroll_employees(workspace_id,client_id,id)
);
CREATE INDEX payroll_variable_scope ON payroll_variable_entries(workspace_id,client_id,month,id);
CREATE TABLE payroll_variable_versions(
 entry_id TEXT NOT NULL REFERENCES payroll_variable_entries(id),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 50),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 PRIMARY KEY(entry_id,revision)
);
CREATE TRIGGER payroll_variable_insert_guard BEFORE INSERT ON payroll_variable_entries
 WHEN NEW.revision<>1 OR NEW.cancelled<>0 OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR NOT EXISTS(SELECT 1 FROM payroll_employees e WHERE e.id=NEW.employee_id AND e.workspace_id=NEW.workspace_id AND e.client_id=NEW.client_id AND e.employee_ref=NEW.employee_ref AND e.version=NEW.employee_version AND e.contract_start<=date(NEW.month||'-01','+1 month','-1 day') AND (e.contract_end IS NULL OR e.contract_end>=NEW.month||'-01'))
 OR (SELECT count(*) FROM payroll_variable_entries r WHERE r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.month=NEW.month)>=1000
 BEGIN SELECT RAISE(ABORT,'payroll_variable_guard'); END;
CREATE TRIGGER payroll_variable_update_guard BEFORE UPDATE ON payroll_variable_entries
 WHEN OLD.cancelled=1 OR NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id
 OR NEW.employee_id IS NOT OLD.employee_id OR NEW.employee_ref IS NOT OLD.employee_ref OR NEW.month IS NOT OLD.month OR NEW.reference_key IS NOT OLD.reference_key
 OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at OR NEW.revision<>OLD.revision+1
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (NEW.cancelled=0 AND NOT EXISTS(SELECT 1 FROM payroll_employees e WHERE e.id=NEW.employee_id AND e.workspace_id=NEW.workspace_id AND e.client_id=NEW.client_id AND e.employee_ref=NEW.employee_ref AND e.version=NEW.employee_version AND e.contract_start<=date(NEW.month||'-01','+1 month','-1 day') AND (e.contract_end IS NULL OR e.contract_end>=NEW.month||'-01')))
 OR (NEW.cancelled=1 AND (NEW.employee_version<>OLD.employee_version OR json_extract(NEW.data_json,'$.amount_minor') IS NOT json_extract(OLD.data_json,'$.amount_minor') OR json_extract(NEW.data_json,'$.minutes') IS NOT json_extract(OLD.data_json,'$.minutes') OR json_extract(NEW.data_json,'$.category') IS NOT json_extract(OLD.data_json,'$.category')))
 BEGIN SELECT RAISE(ABORT,'payroll_variable_guard'); END;
CREATE TRIGGER payroll_variable_history_start AFTER INSERT ON payroll_variable_entries BEGIN
 INSERT INTO payroll_variable_versions(entry_id,revision,snapshot) VALUES(NEW.id,NEW.revision,json_object('id',NEW.id,'client_id',NEW.client_id,'month',NEW.month,'employee_id',NEW.employee_id,'employee_ref',NEW.employee_ref,'employee_version',NEW.employee_version,'revision',NEW.revision,'data',json(NEW.data_json),'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER payroll_variable_history_update AFTER UPDATE ON payroll_variable_entries BEGIN
 INSERT INTO payroll_variable_versions(entry_id,revision,snapshot) VALUES(NEW.id,NEW.revision,json_object('id',NEW.id,'client_id',NEW.client_id,'month',NEW.month,'employee_id',NEW.employee_id,'employee_ref',NEW.employee_ref,'employee_version',NEW.employee_version,'revision',NEW.revision,'data',json(NEW.data_json),'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER payroll_variable_no_delete BEFORE DELETE ON payroll_variable_entries BEGIN SELECT RAISE(ABORT,'payroll_variable_immutable'); END;
CREATE TRIGGER payroll_variable_version_no_update BEFORE UPDATE ON payroll_variable_versions BEGIN SELECT RAISE(ABORT,'payroll_variable_immutable'); END;
CREATE TRIGGER payroll_variable_version_no_delete BEFORE DELETE ON payroll_variable_versions BEGIN SELECT RAISE(ABORT,'payroll_variable_immutable'); END;
CREATE TABLE payroll_variable_handoffs(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 month TEXT NOT NULL CHECK(length(month)=7),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64),
 entry_count INTEGER NOT NULL CHECK(entry_count BETWEEN 1 AND 100),
 snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json) AND json_array_length(snapshot_json)=entry_count),
 totals_json TEXT NOT NULL CHECK(json_valid(totals_json)),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,month,source_hash)
);
CREATE INDEX payroll_variable_handoff_scope ON payroll_variable_handoffs(workspace_id,client_id,month,created_at,id);
CREATE TRIGGER payroll_variable_handoff_no_update BEFORE UPDATE ON payroll_variable_handoffs BEGIN SELECT RAISE(ABORT,'payroll_variable_immutable'); END;
CREATE TRIGGER payroll_variable_handoff_no_delete BEFORE DELETE ON payroll_variable_handoffs BEGIN SELECT RAISE(ABORT,'payroll_variable_immutable'); END;
