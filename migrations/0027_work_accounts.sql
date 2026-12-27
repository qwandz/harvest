CREATE TABLE work_accounts (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 created_by TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, code TEXT COLLATE NOCASE NOT NULL CHECK(length(code) BETWEEN 1 AND 32 AND code=upper(code) COLLATE BINARY), classification TEXT CHECK(classification IS NULL OR classification IN ('asset','liability','equity','income','expense','other')), revision TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT,
 UNIQUE(workspace_id,client_id,code)
);
CREATE INDEX work_accounts_scope ON work_accounts(workspace_id,client_id,archived_at,code,id);
CREATE TRIGGER work_accounts_cap BEFORE INSERT ON work_accounts WHEN (SELECT count(*) FROM work_accounts WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=200
BEGIN SELECT RAISE(ABORT,'work_accounts_limit'); END;
CREATE TRIGGER work_accounts_scope BEFORE INSERT ON work_accounts WHEN NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
BEGIN SELECT RAISE(ABORT,'work_accounts_scope'); END;
CREATE TRIGGER work_accounts_immutable BEFORE UPDATE ON work_accounts WHEN OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
BEGIN SELECT RAISE(ABORT,'work_accounts_immutable'); END;