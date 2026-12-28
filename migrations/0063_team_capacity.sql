-- Owner-private planning only. No grant, responsibility, time-log or payroll writes.
CREATE TABLE team_month_capacity (
 workspace_id TEXT NOT NULL, user_id TEXT NOT NULL, period TEXT NOT NULL,
 available_minutes INTEGER NOT NULL CHECK(available_minutes BETWEEN 0 AND 44640),
 revision TEXT NOT NULL, changed_by TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,user_id,period)
);
CREATE TABLE team_task_estimates (
 workspace_id TEXT NOT NULL, task_id TEXT NOT NULL, client_id TEXT NOT NULL, user_id TEXT NOT NULL,
 assignment_revision TEXT NOT NULL, minutes INTEGER NOT NULL CHECK(minutes BETWEEN 0 AND 44640),
 revision TEXT NOT NULL, changed_by TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,task_id)
);
CREATE TABLE team_handover_requests (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, source_user_id TEXT NOT NULL, target_user_id TEXT NOT NULL,
 absence_start TEXT NOT NULL, absence_end TEXT NOT NULL, client_ids TEXT NOT NULL CHECK(json_valid(client_ids) AND json_type(client_ids)='array' AND json_array_length(client_ids) BETWEEN 1 AND 20),
 note TEXT NOT NULL CHECK(length(note) BETWEEN 1 AND 500),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
 review_note TEXT NOT NULL DEFAULT '' CHECK(length(review_note)<=500),
 revision TEXT NOT NULL, created_by TEXT NOT NULL, changed_by TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(source_user_id<>target_user_id), CHECK(absence_start<=absence_end)
);
CREATE INDEX team_handover_workspace ON team_handover_requests(workspace_id,id);
CREATE TABLE team_handover_history (
 request_id TEXT NOT NULL, workspace_id TEXT NOT NULL, version_no INTEGER NOT NULL CHECK(version_no IN (1,2)),
 state TEXT NOT NULL, review_note TEXT NOT NULL, revision TEXT NOT NULL, changed_by TEXT NOT NULL,
 changed_at TEXT NOT NULL, PRIMARY KEY(request_id,version_no)
);
CREATE TRIGGER team_handover_create AFTER INSERT ON team_handover_requests BEGIN
 INSERT INTO team_handover_history VALUES(NEW.id,NEW.workspace_id,1,NEW.state,NEW.review_note,NEW.revision,NEW.changed_by,NEW.created_at);
END;
CREATE TRIGGER team_handover_guard BEFORE UPDATE ON team_handover_requests WHEN
 OLD.state<>'pending' OR NEW.state NOT IN ('approved','rejected') OR NEW.revision=OLD.revision OR length(trim(NEW.review_note))=0
 OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.source_user_id<>OLD.source_user_id OR NEW.target_user_id<>OLD.target_user_id
 OR NEW.absence_start<>OLD.absence_start OR NEW.absence_end<>OLD.absence_end OR NEW.client_ids<>OLD.client_ids OR NEW.note<>OLD.note
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at
 BEGIN SELECT RAISE(ABORT,'handover_guard'); END;
CREATE TRIGGER team_handover_review AFTER UPDATE ON team_handover_requests BEGIN
 INSERT INTO team_handover_history VALUES(NEW.id,NEW.workspace_id,2,NEW.state,NEW.review_note,NEW.revision,NEW.changed_by,NEW.updated_at);
END;
CREATE TRIGGER team_handover_history_u BEFORE UPDATE ON team_handover_history BEGIN SELECT RAISE(ABORT,'handover_immutable'); END;
CREATE TRIGGER team_handover_history_d BEFORE DELETE ON team_handover_history BEGIN SELECT RAISE(ABORT,'handover_immutable'); END;
CREATE TRIGGER team_handover_delete BEFORE DELETE ON team_handover_requests BEGIN SELECT RAISE(ABORT,'handover_immutable'); END;
