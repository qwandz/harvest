CREATE TABLE sorted_bridge_links (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id), owner_id TEXT NOT NULL REFERENCES users(id),
 code_hash TEXT UNIQUE, code_expires INTEGER NOT NULL, token_hash TEXT UNIQUE, token_expires INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL CHECK(state IN ('pending','connected','revoked')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id)
);
CREATE TRIGGER sorted_link_scope BEFORE INSERT ON sorted_bridge_links WHEN
 NOT EXISTS(SELECT 1 FROM clients c JOIN users u ON u.workspace_id=c.workspace_id WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id AND u.id=NEW.owner_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=u.id))
BEGIN SELECT RAISE(ABORT,'sorted_scope'); END;
CREATE TABLE sorted_bridge_snapshots (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 digest TEXT NOT NULL, mode TEXT NOT NULL CHECK(mode IN ('sample','stock')), captured_at TEXT NOT NULL,
 rows_json TEXT NOT NULL CHECK(json_valid(rows_json) AND json_array_length(rows_json) BETWEEN 1 AND 200 AND length(rows_json)<=60000),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(workspace_id,client_id,digest)
);
CREATE INDEX sorted_snapshot_scope ON sorted_bridge_snapshots(workspace_id,client_id,created_at);
CREATE TRIGGER sorted_snapshot_scope BEFORE INSERT ON sorted_bridge_snapshots WHEN
 NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR (SELECT count(*) FROM sorted_bridge_snapshots WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=20
BEGIN SELECT RAISE(ABORT,'sorted_snapshot_guard'); END;
CREATE TRIGGER sorted_snapshot_no_update BEFORE UPDATE ON sorted_bridge_snapshots BEGIN SELECT RAISE(ABORT,'sorted_snapshot_immutable'); END;
CREATE TRIGGER sorted_snapshot_no_delete BEFORE DELETE ON sorted_bridge_snapshots BEGIN SELECT RAISE(ABORT,'sorted_snapshot_immutable'); END;
