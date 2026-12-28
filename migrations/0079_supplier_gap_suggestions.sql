CREATE TABLE supplier_gap_decisions(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL,
 period TEXT NOT NULL CHECK(length(period)=7 AND date(period||'-01','+0 days')=period||'-01'),supplier_key TEXT NOT NULL,
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64),snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=128000),
 decision TEXT NOT NULL CHECK(decision IN ('watch','not_applicable','acknowledged')),reason TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1 CHECK(version BETWEEN 1 AND 50),created_by TEXT NOT NULL,changed_by TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,period,supplier_key)
);
CREATE INDEX supplier_gap_list ON supplier_gap_decisions(workspace_id,client_id,period,created_at DESC,id);
CREATE TABLE supplier_gap_versions(
 record_id TEXT NOT NULL REFERENCES supplier_gap_decisions(id),version INTEGER NOT NULL,
 source_hash TEXT NOT NULL,snapshot TEXT NOT NULL,decision TEXT NOT NULL,reason TEXT NOT NULL,changed_by TEXT NOT NULL,changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(record_id,version)
);
CREATE TRIGGER supplier_gap_initial BEFORE INSERT ON supplier_gap_decisions WHEN NEW.version<>1
 BEGIN SELECT RAISE(ABORT,'supplier_gap_initial'); END;
CREATE TRIGGER supplier_gap_update_guard BEFORE UPDATE ON supplier_gap_decisions WHEN NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.period<>OLD.period OR NEW.supplier_key<>OLD.supplier_key OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1
 BEGIN SELECT RAISE(ABORT,'supplier_gap_immutable'); END;
CREATE TRIGGER supplier_gap_no_delete BEFORE DELETE ON supplier_gap_decisions BEGIN SELECT RAISE(ABORT,'supplier_gap_immutable'); END;
CREATE TRIGGER supplier_gap_insert AFTER INSERT ON supplier_gap_decisions BEGIN
 INSERT INTO supplier_gap_versions(record_id,version,source_hash,snapshot,decision,reason,changed_by) VALUES(NEW.id,NEW.version,NEW.source_hash,NEW.snapshot,NEW.decision,NEW.reason,NEW.changed_by); END;
CREATE TRIGGER supplier_gap_version AFTER UPDATE ON supplier_gap_decisions BEGIN
 INSERT INTO supplier_gap_versions(record_id,version,source_hash,snapshot,decision,reason,changed_by) VALUES(NEW.id,NEW.version,NEW.source_hash,NEW.snapshot,NEW.decision,NEW.reason,NEW.changed_by); END;
CREATE TRIGGER supplier_gap_history_insert BEFORE INSERT ON supplier_gap_versions WHEN NEW.version<>coalesce((SELECT max(version)+1 FROM supplier_gap_versions WHERE record_id=NEW.record_id),1)
 OR NOT EXISTS(SELECT 1 FROM supplier_gap_decisions r WHERE r.id=NEW.record_id AND r.version=NEW.version AND r.source_hash=NEW.source_hash AND r.snapshot=NEW.snapshot AND r.decision=NEW.decision AND r.reason=NEW.reason AND r.changed_by=NEW.changed_by)
 BEGIN SELECT RAISE(ABORT,'supplier_gap_history_immutable'); END;
CREATE TRIGGER supplier_gap_history_update BEFORE UPDATE ON supplier_gap_versions BEGIN SELECT RAISE(ABORT,'supplier_gap_history_immutable'); END;
CREATE TRIGGER supplier_gap_history_delete BEFORE DELETE ON supplier_gap_versions BEGIN SELECT RAISE(ABORT,'supplier_gap_history_immutable'); END;
