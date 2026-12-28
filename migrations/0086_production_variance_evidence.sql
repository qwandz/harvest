CREATE TABLE production_variance_reviews(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL,
 recipe_id TEXT NOT NULL REFERENCES stock_recipes(id),recipe_revision TEXT NOT NULL,
 batches INTEGER NOT NULL CHECK(typeof(batches)='integer' AND batches BETWEEN 1 AND 1000),
 run_reference TEXT NOT NULL,run_key TEXT NOT NULL,source_hash TEXT NOT NULL CHECK(length(source_hash)=64),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=16000),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version BETWEEN 1 AND 50),state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','reviewed','acknowledged','cancelled')),reason TEXT,
 created_by TEXT NOT NULL,changed_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,run_key)
);
CREATE INDEX production_variance_list ON production_variance_reviews(workspace_id,client_id,created_at DESC,id);
CREATE TABLE production_variance_versions(
 record_id TEXT NOT NULL REFERENCES production_variance_reviews(id),version INTEGER NOT NULL,source_hash TEXT NOT NULL,snapshot TEXT NOT NULL,state TEXT NOT NULL,reason TEXT,changed_by TEXT NOT NULL,changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(record_id,version)
);
CREATE TRIGGER production_variance_initial BEFORE INSERT ON production_variance_reviews WHEN NEW.version<>1 OR NEW.state<>'pending' OR NOT EXISTS(SELECT 1 FROM stock_recipes r WHERE r.id=NEW.recipe_id AND r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.revision=NEW.recipe_revision AND r.archived_at IS NULL)
 BEGIN SELECT RAISE(ABORT,'production_variance_guard'); END;
CREATE TRIGGER production_variance_guard BEFORE UPDATE ON production_variance_reviews
 WHEN OLD.state='cancelled' OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.recipe_id<>OLD.recipe_id OR NEW.recipe_revision<>OLD.recipe_revision OR NEW.batches<>OLD.batches OR NEW.run_reference<>OLD.run_reference OR NEW.run_key<>OLD.run_key OR NEW.source_hash<>OLD.source_hash OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1
 BEGIN SELECT RAISE(ABORT,'production_variance_guard'); END;
CREATE TRIGGER production_variance_insert AFTER INSERT ON production_variance_reviews BEGIN
 INSERT INTO production_variance_versions(record_id,version,source_hash,snapshot,state,reason,changed_by) VALUES(NEW.id,NEW.version,NEW.source_hash,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by); END;
CREATE TRIGGER production_variance_version AFTER UPDATE ON production_variance_reviews BEGIN
 INSERT INTO production_variance_versions(record_id,version,source_hash,snapshot,state,reason,changed_by) VALUES(NEW.id,NEW.version,NEW.source_hash,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by); END;
CREATE TRIGGER production_variance_no_delete BEFORE DELETE ON production_variance_reviews BEGIN SELECT RAISE(ABORT,'production_variance_immutable'); END;
CREATE TRIGGER production_variance_history_insert BEFORE INSERT ON production_variance_versions
 WHEN NEW.version<>coalesce((SELECT max(version)+1 FROM production_variance_versions WHERE record_id=NEW.record_id),1)
 OR NOT EXISTS(SELECT 1 FROM production_variance_reviews r WHERE r.id=NEW.record_id AND r.version=NEW.version AND r.source_hash=NEW.source_hash AND r.snapshot=NEW.snapshot AND r.state=NEW.state AND r.reason IS NEW.reason AND r.changed_by=NEW.changed_by)
 BEGIN SELECT RAISE(ABORT,'production_variance_immutable'); END;
CREATE TRIGGER production_variance_history_update BEFORE UPDATE ON production_variance_versions BEGIN SELECT RAISE(ABORT,'production_variance_immutable'); END;
CREATE TRIGGER production_variance_history_delete BEFORE DELETE ON production_variance_versions BEGIN SELECT RAISE(ABORT,'production_variance_immutable'); END;
