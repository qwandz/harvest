-- Owner-private explicit task intervals. No practice_logs, payroll, billing,
-- task status, or authorization records are changed by this module.
CREATE TABLE owner_task_timer_sessions(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 owner_id TEXT NOT NULL REFERENCES users(id),
 task_id TEXT NOT NULL,
 task_title TEXT NOT NULL CHECK(length(task_title) BETWEEN 1 AND 240),
 task_period TEXT NOT NULL CHECK(task_period GLOB '20[0-9][0-9]-[0-9][0-9]' AND date(task_period||'-01','+0 days') IS task_period||'-01'),
 task_status_at_start TEXT NOT NULL CHECK(task_status_at_start IN ('open','submitted')),
 task_updated_at TEXT NOT NULL CHECK(length(task_updated_at) BETWEEN 1 AND 80),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 50),
 started_at INTEGER NOT NULL CHECK(typeof(started_at)='integer' AND started_at>=0),
 stopped_at INTEGER CHECK(stopped_at IS NULL OR (typeof(stopped_at)='integer' AND stopped_at>=0)),
 raw_elapsed_seconds INTEGER CHECK(raw_elapsed_seconds IS NULL OR (typeof(raw_elapsed_seconds)='integer' AND raw_elapsed_seconds BETWEEN 0 AND 86400)),
 effective_seconds INTEGER CHECK(effective_seconds IS NULL OR (typeof(effective_seconds)='integer' AND effective_seconds BETWEEN 0 AND 86400)),
 state TEXT NOT NULL CHECK(state IN ('active','stopped','needs_review','corrected','discarded')),
 reason TEXT NOT NULL CHECK(length(reason)<=300),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((state='active' AND stopped_at IS NULL AND raw_elapsed_seconds IS NULL AND effective_seconds IS NULL AND revision=1)
 OR (state<>'active' AND stopped_at IS NOT NULL AND revision>=2 AND
     raw_elapsed_seconds IS (CASE WHEN stopped_at-started_at BETWEEN 0 AND 86400 THEN stopped_at-started_at END) AND
     ((state='stopped' AND raw_elapsed_seconds IS NOT NULL AND effective_seconds IS raw_elapsed_seconds)
     OR (state='needs_review' AND raw_elapsed_seconds IS NULL AND effective_seconds IS NULL)
     OR (state='corrected' AND effective_seconds IS NOT NULL)
     OR (state='discarded' AND effective_seconds IS NULL))))
);
CREATE UNIQUE INDEX owner_task_timer_one_active ON owner_task_timer_sessions(workspace_id,owner_id) WHERE stopped_at IS NULL;
CREATE INDEX owner_task_timer_scope ON owner_task_timer_sessions(workspace_id,owner_id,client_id,task_period,started_at,id);
CREATE TABLE owner_task_timer_versions(
 session_id TEXT NOT NULL REFERENCES owner_task_timer_sessions(id),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 50),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 PRIMARY KEY(session_id,revision)
);
CREATE TRIGGER owner_task_timer_insert_guard BEFORE INSERT ON owner_task_timer_sessions
 WHEN NEW.revision<>1 OR NEW.state<>'active' OR NEW.reason<>'' OR NEW.started_at IS NOT unixepoch()
 OR NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.owner_id AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR NOT EXISTS(SELECT 1 FROM workflow_tasks t WHERE t.id=NEW.task_id AND t.workspace_id=NEW.workspace_id AND t.client_id=NEW.client_id AND t.title IS NEW.task_title AND t.period IS NEW.task_period AND t.status IS NEW.task_status_at_start AND t.updated_at IS NEW.task_updated_at)
 OR (SELECT count(*) FROM owner_task_timer_sessions s WHERE s.workspace_id=NEW.workspace_id AND s.owner_id=NEW.owner_id)>=5000
 BEGIN SELECT RAISE(ABORT,'owner_task_timer_guard'); END;
CREATE TRIGGER owner_task_timer_update_guard BEFORE UPDATE ON owner_task_timer_sessions
 WHEN NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id
 OR NEW.owner_id IS NOT OLD.owner_id OR NEW.task_id IS NOT OLD.task_id OR NEW.task_title IS NOT OLD.task_title
 OR NEW.task_period IS NOT OLD.task_period OR NEW.task_status_at_start IS NOT OLD.task_status_at_start OR NEW.task_updated_at IS NOT OLD.task_updated_at
 OR NEW.started_at IS NOT OLD.started_at OR NEW.created_at IS NOT OLD.created_at OR NEW.revision<>OLD.revision+1
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.owner_id AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (OLD.state='active' AND (NEW.stopped_at IS NOT unixepoch() OR NEW.state NOT IN ('stopped','needs_review') OR NEW.reason<>'Oprire explicită'))
 OR (OLD.state<>'active' AND (NEW.stopped_at IS NOT OLD.stopped_at OR NEW.raw_elapsed_seconds IS NOT OLD.raw_elapsed_seconds OR NEW.state NOT IN ('corrected','discarded') OR length(trim(NEW.reason))=0))
 BEGIN SELECT RAISE(ABORT,'owner_task_timer_guard'); END;
CREATE TRIGGER owner_task_timer_history_start AFTER INSERT ON owner_task_timer_sessions BEGIN
 INSERT INTO owner_task_timer_versions(session_id,revision,snapshot) VALUES(NEW.id,NEW.revision,
 json_object('id',NEW.id,'client_id',NEW.client_id,'task_id',NEW.task_id,'task_title',NEW.task_title,'task_period',NEW.task_period,'task_status_at_start',NEW.task_status_at_start,'task_updated_at',NEW.task_updated_at,'revision',NEW.revision,'started_at',NEW.started_at,'stopped_at',NEW.stopped_at,'raw_elapsed_seconds',NEW.raw_elapsed_seconds,'effective_seconds',NEW.effective_seconds,'state',NEW.state,'reason',NEW.reason,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER owner_task_timer_history_version AFTER UPDATE ON owner_task_timer_sessions BEGIN
 INSERT INTO owner_task_timer_versions(session_id,revision,snapshot) VALUES(NEW.id,NEW.revision,
 json_object('id',NEW.id,'client_id',NEW.client_id,'task_id',NEW.task_id,'task_title',NEW.task_title,'task_period',NEW.task_period,'task_status_at_start',NEW.task_status_at_start,'task_updated_at',NEW.task_updated_at,'revision',NEW.revision,'started_at',NEW.started_at,'stopped_at',NEW.stopped_at,'raw_elapsed_seconds',NEW.raw_elapsed_seconds,'effective_seconds',NEW.effective_seconds,'state',NEW.state,'reason',NEW.reason,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER owner_task_timer_no_delete BEFORE DELETE ON owner_task_timer_sessions
 BEGIN SELECT RAISE(ABORT,'owner_task_timer_immutable'); END;
CREATE TRIGGER owner_task_timer_version_no_update BEFORE UPDATE ON owner_task_timer_versions
 BEGIN SELECT RAISE(ABORT,'owner_task_timer_immutable'); END;
CREATE TRIGGER owner_task_timer_version_no_delete BEFORE DELETE ON owner_task_timer_versions
 BEGIN SELECT RAISE(ABORT,'owner_task_timer_immutable'); END;
