-- Temporary responsibility is separate from permissions and permanent assignments.
CREATE TABLE task_cover_log(
 revision TEXT PRIMARY KEY NOT NULL,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 owner TEXT NOT NULL REFERENCES users(id),
 substitute TEXT NOT NULL REFERENCES users(id),
 starts TEXT NOT NULL, ends TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX task_cover_owner ON task_cover_log(workspace_id,owner,created_at);
CREATE TABLE task_cover_items(
 revision TEXT NOT NULL REFERENCES task_cover_log(revision),
 task_id TEXT NOT NULL, client_id TEXT NOT NULL, due_date TEXT,
 PRIMARY KEY(revision,task_id)
);
CREATE INDEX task_cover_item ON task_cover_items(task_id,revision);
CREATE TRIGGER capture_task_cover AFTER INSERT ON task_cover_log BEGIN
 INSERT INTO task_cover_items(revision,task_id,client_id,due_date)
 SELECT NEW.revision,t.id,t.client_id,t.due_date
 FROM workflow_tasks t JOIN team_grants g ON g.workspace_id=t.workspace_id AND g.client_id=t.client_id AND g.user_id=NEW.substitute
 JOIN team_members tm ON tm.workspace_id=g.workspace_id AND tm.user_id=g.user_id AND tm.active=1
 LEFT JOIN task_responsibilities a ON a.task_id=t.id
 LEFT JOIN firm_responsibilities f ON f.client_id=t.client_id
 WHERE t.workspace_id=NEW.workspace_id AND t.created_by=NEW.owner AND t.status IN ('open','submitted')
 AND a.assignee_user_id IS NULL AND f.primary_user_id IS NULL;
END;
CREATE VIEW eligible_task_cover AS
 SELECT l.workspace_id,l.owner,l.substitute,l.starts,l.ends,i.task_id,i.client_id
 FROM task_cover_log l JOIN task_cover_items i ON i.revision=l.revision
 JOIN daily_alert_preferences p ON p.workspace_id=l.workspace_id AND p.owner=l.owner AND p.revision=l.revision
  AND p.enabled=1 AND p.substitute=l.substitute AND p.starts=l.starts AND p.ends=l.ends
 JOIN team_members m ON m.user_id=l.substitute AND m.workspace_id=l.workspace_id AND m.active=1
 JOIN team_grants g ON g.workspace_id=l.workspace_id AND g.user_id=l.substitute AND g.client_id=i.client_id
 JOIN workflow_tasks t ON t.id=i.task_id AND t.client_id=i.client_id AND t.workspace_id=l.workspace_id AND t.created_by=l.owner
 LEFT JOIN task_responsibilities a ON a.task_id=t.id LEFT JOIN firm_responsibilities f ON f.client_id=t.client_id
 WHERE t.status IN ('open','submitted') AND a.assignee_user_id IS NULL AND f.primary_user_id IS NULL;
CREATE TRIGGER task_cover_u BEFORE UPDATE ON task_cover_log BEGIN SELECT RAISE(ABORT,'cover_immutable'); END;
CREATE TRIGGER task_cover_d BEFORE DELETE ON task_cover_log BEGIN SELECT RAISE(ABORT,'cover_immutable'); END;
CREATE TRIGGER task_cover_item_u BEFORE UPDATE ON task_cover_items BEGIN SELECT RAISE(ABORT,'cover_immutable'); END;
CREATE TRIGGER task_cover_item_d BEFORE DELETE ON task_cover_items BEGIN SELECT RAISE(ABORT,'cover_immutable'); END;
