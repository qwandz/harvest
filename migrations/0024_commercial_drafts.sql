CREATE TABLE commercial_drafts (
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 created_by TEXT NOT NULL REFERENCES users(id),
 title TEXT NOT NULL,
 recipient TEXT NOT NULL,
 lines TEXT NOT NULL CHECK(json_valid(lines) AND json_type(lines)='array' AND json_array_length(lines) BETWEEN 1 AND 20),
 revision TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 archived_at TEXT
);
CREATE INDEX commercial_drafts_scope ON commercial_drafts(workspace_id,client_id,created_at DESC,id DESC);
CREATE TRIGGER commercial_drafts_cap BEFORE INSERT ON commercial_drafts WHEN (SELECT count(*) FROM commercial_drafts WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=50
BEGIN SELECT RAISE(ABORT,'commercial_draft_limit'); END;
CREATE TRIGGER commercial_drafts_scope BEFORE INSERT ON commercial_drafts WHEN NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
BEGIN SELECT RAISE(ABORT,'commercial_draft_scope'); END;
CREATE TRIGGER commercial_drafts_immutable BEFORE UPDATE ON commercial_drafts WHEN OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
BEGIN SELECT RAISE(ABORT,'commercial_draft_immutable'); END;
