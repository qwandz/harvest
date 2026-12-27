-- Internal client service plans and time records. No invoices, wages, cash,
-- tax or recurrence are created. Every edit/archive preserves an immutable
-- snapshot, including its private correction reason.
CREATE TABLE practice_plans (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 period TEXT NOT NULL CHECK(period GLOB '20[0-9][0-9]-[0-9][0-9]' AND date(period||'-01','+0 days') IS period||'-01'),
 planned_minutes INTEGER NOT NULL CHECK(typeof(planned_minutes)='integer' AND planned_minutes BETWEEN 0 AND 100000),
 fee_minor INTEGER CHECK(fee_minor IS NULL OR (typeof(fee_minor)='integer' AND fee_minor BETWEEN 0 AND 9999999999)),
 currency TEXT CHECK(currency IS NULL OR currency IN ('RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN')),
 scope TEXT NOT NULL CHECK(length(scope)<=300),
 created_by TEXT NOT NULL REFERENCES users(id), changed_by TEXT NOT NULL REFERENCES users(id), revision TEXT NOT NULL,
 reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((fee_minor IS NULL AND currency IS NULL) OR (fee_minor IS NOT NULL AND currency IS NOT NULL)),
 UNIQUE(workspace_id,client_id,period)
);
CREATE INDEX practice_plans_period ON practice_plans(workspace_id,period,client_id);
CREATE TABLE practice_logs (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 period TEXT NOT NULL CHECK(period GLOB '20[0-9][0-9]-[0-9][0-9]' AND date(period||'-01','+0 days') IS period||'-01'),
 work_date TEXT NOT NULL CHECK(work_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(work_date,'+0 days') IS work_date AND substr(work_date,1,7)=period),
 minutes INTEGER NOT NULL CHECK(typeof(minutes)='integer' AND minutes BETWEEN 1 AND 1440),
 category TEXT NOT NULL CHECK(category IN ('documents','bookkeeping','payroll','declarations','communication','admin','other')),
 note TEXT NOT NULL CHECK(length(note)<=240), created_by TEXT NOT NULL REFERENCES users(id), changed_by TEXT NOT NULL REFERENCES users(id),
 revision TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT
);
CREATE INDEX practice_logs_period ON practice_logs(workspace_id,period,client_id,archived_at,work_date,id);
CREATE TABLE practice_plan_versions (
 plan_id TEXT NOT NULL REFERENCES practice_plans(id), revision TEXT NOT NULL UNIQUE,
 version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50), changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reason TEXT NOT NULL CHECK(length(reason)<=180), snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 PRIMARY KEY(plan_id,version_no)
);
CREATE TABLE practice_log_versions (
 log_id TEXT NOT NULL REFERENCES practice_logs(id), revision TEXT NOT NULL UNIQUE,
 version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50), changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reason TEXT NOT NULL CHECK(length(reason)<=180), snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 PRIMARY KEY(log_id,version_no)
);
CREATE TRIGGER practice_plan_insert BEFORE INSERT ON practice_plans WHEN
 NEW.reason<>'' OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
BEGIN SELECT RAISE(ABORT,'practice_guard'); END;
CREATE TRIGGER practice_plan_update BEFORE UPDATE ON practice_plans WHEN
 NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.period<>OLD.period
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.changed_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.changed_by))
 OR (SELECT count(*) FROM practice_plan_versions WHERE plan_id=OLD.id)>=50
BEGIN SELECT RAISE(ABORT,'practice_guard'); END;
CREATE TRIGGER practice_plan_initial AFTER INSERT ON practice_plans BEGIN
 INSERT INTO practice_plan_versions(plan_id,revision,version_no,reason,snapshot) VALUES(NEW.id,NEW.revision,1,NEW.reason,
 json_object('id',NEW.id,'client_id',NEW.client_id,'period',NEW.period,'planned_minutes',NEW.planned_minutes,'fee_minor',NEW.fee_minor,'currency',NEW.currency,'scope',NEW.scope,'revision',NEW.revision,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER practice_plan_history AFTER UPDATE ON practice_plans BEGIN
 INSERT INTO practice_plan_versions(plan_id,revision,version_no,reason,snapshot) VALUES(NEW.id,NEW.revision,(SELECT count(*)+1 FROM practice_plan_versions WHERE plan_id=NEW.id),NEW.reason,
 json_object('id',NEW.id,'client_id',NEW.client_id,'period',NEW.period,'planned_minutes',NEW.planned_minutes,'fee_minor',NEW.fee_minor,'currency',NEW.currency,'scope',NEW.scope,'revision',NEW.revision,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER practice_log_insert BEFORE INSERT ON practice_logs WHEN
 NEW.reason<>'' OR NEW.archived_at IS NOT NULL OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR (SELECT count(*) FROM practice_logs WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND period=NEW.period)>=200
BEGIN SELECT RAISE(ABORT,'practice_guard'); END;
CREATE TRIGGER practice_log_update BEFORE UPDATE ON practice_logs WHEN
 OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.period<>OLD.period
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR (NEW.archived_at IS NOT NULL AND (NEW.work_date<>OLD.work_date OR NEW.minutes<>OLD.minutes OR NEW.category<>OLD.category OR NEW.note<>OLD.note))
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.changed_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.changed_by))
 -- Keep the 50th historical slot available for a final archive.
 OR (SELECT count(*) FROM practice_log_versions WHERE log_id=OLD.id)>=CASE WHEN NEW.archived_at IS NULL THEN 49 ELSE 50 END
BEGIN SELECT RAISE(ABORT,'practice_guard'); END;
CREATE TRIGGER practice_log_initial AFTER INSERT ON practice_logs BEGIN
 INSERT INTO practice_log_versions(log_id,revision,version_no,reason,snapshot) VALUES(NEW.id,NEW.revision,1,NEW.reason,
 json_object('id',NEW.id,'client_id',NEW.client_id,'period',NEW.period,'work_date',NEW.work_date,'minutes',NEW.minutes,'category',NEW.category,'note',NEW.note,'revision',NEW.revision,'created_at',NEW.created_at,'updated_at',NEW.updated_at,'archived_at',NEW.archived_at));
END;
CREATE TRIGGER practice_log_history AFTER UPDATE ON practice_logs BEGIN
 INSERT INTO practice_log_versions(log_id,revision,version_no,reason,snapshot) VALUES(NEW.id,NEW.revision,(SELECT count(*)+1 FROM practice_log_versions WHERE log_id=NEW.id),NEW.reason,
 json_object('id',NEW.id,'client_id',NEW.client_id,'period',NEW.period,'work_date',NEW.work_date,'minutes',NEW.minutes,'category',NEW.category,'note',NEW.note,'revision',NEW.revision,'created_at',NEW.created_at,'updated_at',NEW.updated_at,'archived_at',NEW.archived_at));
END;
CREATE TRIGGER practice_plan_no_delete BEFORE DELETE ON practice_plans BEGIN SELECT RAISE(ABORT,'practice_immutable'); END;
CREATE TRIGGER practice_log_no_delete BEFORE DELETE ON practice_logs BEGIN SELECT RAISE(ABORT,'practice_immutable'); END;
CREATE TRIGGER practice_plan_versions_no_update BEFORE UPDATE ON practice_plan_versions BEGIN SELECT RAISE(ABORT,'practice_immutable'); END;
CREATE TRIGGER practice_plan_versions_no_delete BEFORE DELETE ON practice_plan_versions BEGIN SELECT RAISE(ABORT,'practice_immutable'); END;
CREATE TRIGGER practice_log_versions_no_update BEFORE UPDATE ON practice_log_versions BEGIN SELECT RAISE(ABORT,'practice_immutable'); END;
CREATE TRIGGER practice_log_versions_no_delete BEFORE DELETE ON practice_log_versions BEGIN SELECT RAISE(ABORT,'practice_immutable'); END;
