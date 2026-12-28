-- Private schedules for declared deferred expenses and revenues. These plans
-- never post an accounting entry, recognize a tax, move money, or issue invoices.
CREATE TABLE deferred_schedules (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 direction TEXT NOT NULL CHECK(direction IN ('expense','revenue')),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120),
 reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 100),
 reference_key TEXT NOT NULL CHECK(length(reference_key) BETWEEN 1 AND 200),
 start_period TEXT NOT NULL CHECK(start_period GLOB '20[0-9][0-9]-[0-9][0-9]' AND date(start_period||'-01','+0 days') IS start_period||'-01'),
 months INTEGER NOT NULL CHECK(typeof(months)='integer' AND months BETWEEN 1 AND 120 AND date(start_period||'-01','+'||(months-1)||' months')<='2099-12-01'),
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor BETWEEN 1 AND 9999999999),
 currency TEXT NOT NULL CHECK(currency IN ('RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN')),
 revision TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), changed_by TEXT NOT NULL REFERENCES users(id),
 reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT,
 UNIQUE(workspace_id,client_id,reference_key)
);
CREATE INDEX deferred_schedule_scope ON deferred_schedules(workspace_id,client_id,archived_at,start_period,id);
CREATE TABLE deferred_schedule_versions (
 schedule_id TEXT NOT NULL REFERENCES deferred_schedules(id),
 revision TEXT NOT NULL UNIQUE, version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50),
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, reason TEXT NOT NULL CHECK(length(reason)<=180),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 PRIMARY KEY(schedule_id,version_no)
);
CREATE TRIGGER deferred_schedule_insert_guard BEFORE INSERT ON deferred_schedules WHEN
 NEW.reason<>'' OR NEW.archived_at IS NOT NULL OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users owner WHERE owner.id=NEW.created_by AND owner.workspace_id=NEW.workspace_id AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))
 OR (SELECT count(*) FROM deferred_schedules WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=100
BEGIN SELECT RAISE(ABORT,'deferred_guard'); END;
CREATE TRIGGER deferred_schedule_update_guard BEFORE UPDATE ON deferred_schedules WHEN
 OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision OR length(trim(NEW.reason))<3
 OR NOT EXISTS(SELECT 1 FROM users owner WHERE owner.id=NEW.changed_by AND owner.workspace_id=NEW.workspace_id AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))
 OR (SELECT count(*) FROM deferred_schedule_versions WHERE schedule_id=OLD.id)>=CASE WHEN NEW.archived_at IS NOT NULL THEN 50 ELSE 49 END
 OR (NEW.archived_at IS NOT NULL AND (NEW.direction<>OLD.direction OR NEW.title<>OLD.title OR NEW.reference<>OLD.reference OR NEW.reference_key<>OLD.reference_key OR NEW.start_period<>OLD.start_period OR NEW.months<>OLD.months OR NEW.amount_minor<>OLD.amount_minor OR NEW.currency<>OLD.currency))
BEGIN SELECT RAISE(ABORT,'deferred_guard'); END;
CREATE TRIGGER deferred_schedule_version_initial AFTER INSERT ON deferred_schedules BEGIN
 INSERT INTO deferred_schedule_versions(schedule_id,revision,version_no,reason,snapshot) VALUES(NEW.id,NEW.revision,1,NEW.reason,
 json_object('id',NEW.id,'client_id',NEW.client_id,'direction',NEW.direction,'title',NEW.title,'reference',NEW.reference,'start_period',NEW.start_period,'months',NEW.months,'amount_minor',NEW.amount_minor,'currency',NEW.currency,'revision',NEW.revision,'created_at',NEW.created_at,'updated_at',NEW.updated_at,'archived_at',NEW.archived_at));
END;
CREATE TRIGGER deferred_schedule_version_update AFTER UPDATE ON deferred_schedules BEGIN
 INSERT INTO deferred_schedule_versions(schedule_id,revision,version_no,reason,snapshot) VALUES(NEW.id,NEW.revision,(SELECT count(*)+1 FROM deferred_schedule_versions WHERE schedule_id=NEW.id),NEW.reason,
 json_object('id',NEW.id,'client_id',NEW.client_id,'direction',NEW.direction,'title',NEW.title,'reference',NEW.reference,'start_period',NEW.start_period,'months',NEW.months,'amount_minor',NEW.amount_minor,'currency',NEW.currency,'revision',NEW.revision,'created_at',NEW.created_at,'updated_at',NEW.updated_at,'archived_at',NEW.archived_at));
END;
CREATE TRIGGER deferred_schedule_no_delete BEFORE DELETE ON deferred_schedules BEGIN SELECT RAISE(ABORT,'deferred_immutable'); END;
CREATE TRIGGER deferred_version_no_update BEFORE UPDATE ON deferred_schedule_versions BEGIN SELECT RAISE(ABORT,'deferred_immutable'); END;
CREATE TRIGGER deferred_version_no_delete BEFORE DELETE ON deferred_schedule_versions BEGIN SELECT RAISE(ABORT,'deferred_immutable'); END;
