-- Owner-private draft report views and current-period arithmetic checks.
-- No posted ledger or balance is written by these tables.
CREATE TABLE current_close_views(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100), name_key TEXT NOT NULL,
 selection TEXT NOT NULL CHECK(json_valid(selection) AND length(selection)<=12000),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version BETWEEN 1 AND 50),
 state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','archived')),
 created_by TEXT NOT NULL,changed_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,name_key)
);
CREATE INDEX current_close_view_list ON current_close_views(workspace_id,client_id,created_at DESC,id);
CREATE TABLE current_close_view_versions(
 record_id TEXT NOT NULL REFERENCES current_close_views(id),version INTEGER NOT NULL,
 name TEXT NOT NULL,name_key TEXT NOT NULL,selection TEXT NOT NULL,state TEXT NOT NULL,changed_by TEXT NOT NULL,changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(record_id,version)
);
CREATE TRIGGER current_close_view_insert_guard BEFORE INSERT ON current_close_views
 WHEN NEW.version<>1 OR NEW.state<>'active' BEGIN SELECT RAISE(ABORT,'current_close_view_initial'); END;
CREATE TRIGGER current_close_view_update_guard BEFORE UPDATE ON current_close_views
 WHEN OLD.state='archived' OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1
 BEGIN SELECT RAISE(ABORT,'current_close_view_immutable'); END;
CREATE TRIGGER current_close_view_insert AFTER INSERT ON current_close_views
 BEGIN INSERT INTO current_close_view_versions(record_id,version,name,name_key,selection,state,changed_by)
 VALUES(NEW.id,NEW.version,NEW.name,NEW.name_key,NEW.selection,NEW.state,NEW.changed_by); END;
CREATE TRIGGER current_close_view_update AFTER UPDATE ON current_close_views
 BEGIN INSERT INTO current_close_view_versions(record_id,version,name,name_key,selection,state,changed_by)
 VALUES(NEW.id,NEW.version,NEW.name,NEW.name_key,NEW.selection,NEW.state,NEW.changed_by); END;
CREATE TRIGGER current_close_view_history_update BEFORE UPDATE ON current_close_view_versions BEGIN SELECT RAISE(ABORT,'current_close_view_history_immutable'); END;
CREATE TRIGGER current_close_view_history_delete BEFORE DELETE ON current_close_view_versions BEGIN SELECT RAISE(ABORT,'current_close_view_history_immutable'); END;

CREATE TABLE current_close_rollforwards(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL,
 period TEXT NOT NULL CHECK(length(period)=7 AND date(period||'-01','+0 days')=period||'-01'),
 account_key TEXT NOT NULL,account_json TEXT NOT NULL CHECK(json_valid(account_json) AND length(account_json)<=1024),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=16000),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version BETWEEN 1 AND 50),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','reviewed','acknowledged','cancelled')),reason TEXT,
 created_by TEXT NOT NULL,changed_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,period,account_key)
);
CREATE INDEX current_close_roll_list ON current_close_rollforwards(workspace_id,client_id,period,created_at DESC,id);
CREATE TABLE current_close_roll_versions(
 record_id TEXT NOT NULL REFERENCES current_close_rollforwards(id),version INTEGER NOT NULL,
 account_json TEXT NOT NULL,source_hash TEXT NOT NULL,snapshot TEXT NOT NULL,state TEXT NOT NULL,reason TEXT,
 changed_by TEXT NOT NULL,changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(record_id,version)
);
CREATE TRIGGER current_close_roll_insert_guard BEFORE INSERT ON current_close_rollforwards
 WHEN NEW.version<>1 OR NEW.state<>'pending' BEGIN SELECT RAISE(ABORT,'current_close_roll_initial'); END;
CREATE TRIGGER current_close_roll_update_guard BEFORE UPDATE ON current_close_rollforwards
 WHEN OLD.state='cancelled' OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id
 OR NEW.period<>OLD.period OR NEW.account_key<>OLD.account_key OR NEW.account_json<>OLD.account_json
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1
 BEGIN SELECT RAISE(ABORT,'current_close_roll_immutable'); END;
CREATE TRIGGER current_close_roll_insert AFTER INSERT ON current_close_rollforwards
 BEGIN INSERT INTO current_close_roll_versions(record_id,version,account_json,source_hash,snapshot,state,reason,changed_by)
 VALUES(NEW.id,NEW.version,NEW.account_json,NEW.source_hash,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by); END;
CREATE TRIGGER current_close_roll_update AFTER UPDATE ON current_close_rollforwards
 BEGIN INSERT INTO current_close_roll_versions(record_id,version,account_json,source_hash,snapshot,state,reason,changed_by)
 VALUES(NEW.id,NEW.version,NEW.account_json,NEW.source_hash,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by); END;
CREATE TRIGGER current_close_roll_history_update BEFORE UPDATE ON current_close_roll_versions BEGIN SELECT RAISE(ABORT,'current_close_roll_history_immutable'); END;
CREATE TRIGGER current_close_roll_history_delete BEFORE DELETE ON current_close_roll_versions BEGIN SELECT RAISE(ABORT,'current_close_roll_history_immutable'); END;

CREATE TRIGGER current_close_view_no_delete BEFORE DELETE ON current_close_views BEGIN SELECT RAISE(ABORT,'current_close_view_immutable'); END;
CREATE TRIGGER current_close_roll_no_delete BEFORE DELETE ON current_close_rollforwards BEGIN SELECT RAISE(ABORT,'current_close_roll_immutable'); END;
CREATE TRIGGER current_close_view_history_insert BEFORE INSERT ON current_close_view_versions
 WHEN NEW.version<>coalesce((SELECT max(version)+1 FROM current_close_view_versions WHERE record_id=NEW.record_id),1)
 OR NOT EXISTS(SELECT 1 FROM current_close_views r WHERE r.id=NEW.record_id AND r.version=NEW.version AND r.name=NEW.name AND r.name_key=NEW.name_key AND r.selection=NEW.selection AND r.state=NEW.state AND r.changed_by=NEW.changed_by)
 BEGIN SELECT RAISE(ABORT,'current_close_view_history_immutable'); END;
CREATE TRIGGER current_close_roll_history_insert BEFORE INSERT ON current_close_roll_versions
 WHEN NEW.version<>coalesce((SELECT max(version)+1 FROM current_close_roll_versions WHERE record_id=NEW.record_id),1)
 OR NOT EXISTS(SELECT 1 FROM current_close_rollforwards r WHERE r.id=NEW.record_id AND r.version=NEW.version AND r.account_json=NEW.account_json AND r.source_hash=NEW.source_hash AND r.snapshot=NEW.snapshot AND r.state=NEW.state AND r.reason IS NEW.reason AND r.changed_by=NEW.changed_by)
 BEGIN SELECT RAISE(ABORT,'current_close_roll_history_immutable'); END;
