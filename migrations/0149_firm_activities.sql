-- What each firm does: retail, production, online. Trade tools list only the firms they fit.
CREATE TABLE firm_activities(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 100),
 retail INTEGER NOT NULL CHECK(retail IN (0,1)),
 production INTEGER NOT NULL CHECK(production IN (0,1)),
 online INTEGER NOT NULL CHECK(online IN (0,1)),
 actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(client_id,version)
);
CREATE TRIGGER firm_activity_insert BEFORE INSERT ON firm_activities
 WHEN NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
  OR NEW.version<>(SELECT coalesce(max(version),0)+1 FROM firm_activities WHERE client_id=NEW.client_id)
 BEGIN SELECT RAISE(ABORT,'firm_activity_guard'); END;
CREATE TRIGGER firm_activity_no_update BEFORE UPDATE ON firm_activities BEGIN SELECT RAISE(ABORT,'firm_activity_guard'); END;
CREATE TRIGGER firm_activity_no_delete BEFORE DELETE ON firm_activities BEGIN SELECT RAISE(ABORT,'firm_activity_guard'); END;
