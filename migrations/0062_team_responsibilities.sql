-- Cabinet-only, explicit responsibility metadata. Neither table grants access,
-- changes workflow status, creates work, nor sends a notification.
CREATE TABLE firm_responsibilities(
 client_id TEXT PRIMARY KEY NOT NULL REFERENCES clients(id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 primary_user_id TEXT REFERENCES users(id),
 backup_user_id TEXT REFERENCES users(id),
 revision TEXT NOT NULL CHECK(length(revision)=36),
 changed_by TEXT NOT NULL REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(primary_user_id IS NULL OR primary_user_id<>backup_user_id)
);
CREATE TABLE task_responsibilities(
 task_id TEXT PRIMARY KEY NOT NULL REFERENCES workflow_tasks(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 assignee_user_id TEXT REFERENCES users(id),
 revision TEXT NOT NULL CHECK(length(revision)=36),
 changed_by TEXT NOT NULL REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX firm_responsibilities_workspace ON firm_responsibilities(workspace_id,client_id);
CREATE INDEX task_responsibilities_workspace ON task_responsibilities(workspace_id,client_id,task_id);
-- Scope is validated on every explicit write. Revocation alone never rewrites
-- historical metadata: a missing grant is interpreted as unavailable on reads.
CREATE TRIGGER firm_responsibilities_insert_scope BEFORE INSERT ON firm_responsibilities
WHEN NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (NEW.primary_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM team_grants g JOIN team_members tm ON tm.user_id=g.user_id AND tm.workspace_id=g.workspace_id JOIN users u ON u.id=tm.user_id AND u.workspace_id=tm.workspace_id WHERE g.workspace_id=NEW.workspace_id AND g.client_id=NEW.client_id AND g.user_id=NEW.primary_user_id AND tm.active=1 AND u.role='client' AND u.client_id IS NULL))
 OR (NEW.backup_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM team_grants g JOIN team_members tm ON tm.user_id=g.user_id AND tm.workspace_id=g.workspace_id JOIN users u ON u.id=tm.user_id AND u.workspace_id=tm.workspace_id WHERE g.workspace_id=NEW.workspace_id AND g.client_id=NEW.client_id AND g.user_id=NEW.backup_user_id AND tm.active=1 AND u.role='client' AND u.client_id IS NULL))
BEGIN SELECT RAISE(ABORT,'responsibility_scope'); END;
CREATE TRIGGER firm_responsibilities_update_scope BEFORE UPDATE ON firm_responsibilities
WHEN NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (NEW.primary_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM team_grants g JOIN team_members tm ON tm.user_id=g.user_id AND tm.workspace_id=g.workspace_id JOIN users u ON u.id=tm.user_id AND u.workspace_id=tm.workspace_id WHERE g.workspace_id=NEW.workspace_id AND g.client_id=NEW.client_id AND g.user_id=NEW.primary_user_id AND tm.active=1 AND u.role='client' AND u.client_id IS NULL))
 OR (NEW.backup_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM team_grants g JOIN team_members tm ON tm.user_id=g.user_id AND tm.workspace_id=g.workspace_id JOIN users u ON u.id=tm.user_id AND u.workspace_id=tm.workspace_id WHERE g.workspace_id=NEW.workspace_id AND g.client_id=NEW.client_id AND g.user_id=NEW.backup_user_id AND tm.active=1 AND u.role='client' AND u.client_id IS NULL))
BEGIN SELECT RAISE(ABORT,'responsibility_scope'); END;
CREATE TRIGGER task_responsibilities_insert_scope BEFORE INSERT ON task_responsibilities
WHEN NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR NOT EXISTS(SELECT 1 FROM workflow_tasks t WHERE t.id=NEW.task_id AND t.workspace_id=NEW.workspace_id AND t.client_id=NEW.client_id)
 OR (NEW.assignee_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM team_grants g JOIN team_members tm ON tm.user_id=g.user_id AND tm.workspace_id=g.workspace_id JOIN users u ON u.id=tm.user_id AND u.workspace_id=tm.workspace_id WHERE g.workspace_id=NEW.workspace_id AND g.client_id=NEW.client_id AND g.user_id=NEW.assignee_user_id AND tm.active=1 AND u.role='client' AND u.client_id IS NULL))
BEGIN SELECT RAISE(ABORT,'responsibility_scope'); END;
CREATE TRIGGER task_responsibilities_update_scope BEFORE UPDATE ON task_responsibilities
WHEN NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR NOT EXISTS(SELECT 1 FROM workflow_tasks t WHERE t.id=NEW.task_id AND t.workspace_id=NEW.workspace_id AND t.client_id=NEW.client_id)
 OR (NEW.assignee_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM team_grants g JOIN team_members tm ON tm.user_id=g.user_id AND tm.workspace_id=g.workspace_id JOIN users u ON u.id=tm.user_id AND u.workspace_id=tm.workspace_id WHERE g.workspace_id=NEW.workspace_id AND g.client_id=NEW.client_id AND g.user_id=NEW.assignee_user_id AND tm.active=1 AND u.role='client' AND u.client_id IS NULL))
BEGIN SELECT RAISE(ABORT,'responsibility_scope'); END;
CREATE TRIGGER firm_responsibilities_immutable_scope BEFORE UPDATE OF client_id,workspace_id ON firm_responsibilities BEGIN SELECT RAISE(ABORT,'responsibility_scope'); END;
CREATE TRIGGER task_responsibilities_immutable_scope BEFORE UPDATE OF task_id,client_id,workspace_id ON task_responsibilities BEGIN SELECT RAISE(ABORT,'responsibility_scope'); END;
