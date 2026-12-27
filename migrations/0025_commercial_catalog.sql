CREATE TABLE commercial_catalog (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 created_by TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, name_key TEXT NOT NULL,
 sku TEXT, sku_key TEXT, net INTEGER CHECK(net IS NULL OR (typeof(net)='integer' AND net BETWEEN 0 AND 9999999999)),
 tax INTEGER CHECK(tax IS NULL OR (typeof(tax)='integer' AND tax BETWEEN 0 AND 9999999999)),
 revision TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT,
 UNIQUE(workspace_id,client_id,name_key), UNIQUE(workspace_id,client_id,sku_key)
);
CREATE INDEX commercial_catalog_scope ON commercial_catalog(workspace_id,client_id,archived_at,name_key,id);
CREATE TRIGGER commercial_catalog_cap BEFORE INSERT ON commercial_catalog WHEN (SELECT count(*) FROM commercial_catalog WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=100
BEGIN SELECT RAISE(ABORT,'commercial_catalog_limit'); END;
CREATE TRIGGER commercial_catalog_scope BEFORE INSERT ON commercial_catalog WHEN NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
BEGIN SELECT RAISE(ABORT,'commercial_catalog_scope'); END;
CREATE TRIGGER commercial_catalog_immutable BEFORE UPDATE ON commercial_catalog WHEN OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
BEGIN SELECT RAISE(ABORT,'commercial_catalog_immutable'); END;