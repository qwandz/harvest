-- Private observed lot evidence and allocation worksheets; never writes stock or ledger.
CREATE TABLE stock_evidence_work(
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 mode TEXT NOT NULL CHECK(mode IN ('lot','landed')),
 data TEXT NOT NULL CHECK(json_valid(data) AND json_type(data)='object' AND length(data)<=16000),
 revision TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_by TEXT NOT NULL REFERENCES users(id), changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT
);
CREATE INDEX stock_evidence_scope ON stock_evidence_work(workspace_id,client_id,mode,archived_at,updated_at,id);
CREATE TABLE stock_evidence_versions(
 record_id TEXT NOT NULL REFERENCES stock_evidence_work(id), version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50),
 revision TEXT NOT NULL UNIQUE, changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reason TEXT NOT NULL CHECK(length(reason)<=180), snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 PRIMARY KEY(record_id,version_no)
);
CREATE TRIGGER stock_evidence_insert BEFORE INSERT ON stock_evidence_work WHEN
 NEW.reason<>'' OR NEW.archived_at IS NOT NULL OR NEW.changed_by<>NEW.created_by
 OR NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (SELECT count(*) FROM stock_evidence_work WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND mode=NEW.mode)>=100
BEGIN SELECT RAISE(ABORT,'stock_evidence_guard'); END;
CREATE TRIGGER stock_evidence_update BEFORE UPDATE ON stock_evidence_work WHEN
 OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.mode<>OLD.mode
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR (NEW.archived_at IS NOT NULL AND NEW.data<>OLD.data)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (SELECT count(*) FROM stock_evidence_versions WHERE record_id=OLD.id)>=CASE WHEN NEW.archived_at IS NULL THEN 49 ELSE 50 END
BEGIN SELECT RAISE(ABORT,'stock_evidence_guard'); END;
CREATE TRIGGER stock_evidence_refs_0 BEFORE INSERT ON stock_evidence_work WHEN  (json_type(NEW.data,'$.document_id') IS NOT 'null' AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=json_extract(NEW.data,'$.document_id') AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id))
 OR (NEW.mode='lot' AND (NOT EXISTS(SELECT 1 FROM stock_products p WHERE p.id=json_extract(NEW.data,'$.product_id') AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id)
 OR NOT EXISTS(SELECT 1 FROM stock_locations l WHERE l.id=json_extract(NEW.data,'$.location_id') AND l.workspace_id=NEW.workspace_id AND l.client_id=NEW.client_id)))
 OR (NEW.mode='landed' AND (json_type(NEW.data,'$.lines') IS NOT 'array' OR json_array_length(NEW.data,'$.lines') NOT BETWEEN 1 AND 20 OR EXISTS(SELECT 1 FROM json_each(NEW.data,'$.lines') j WHERE NOT EXISTS(SELECT 1 FROM stock_products p WHERE p.id=json_extract(j.value,'$.product_id') AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id)))) BEGIN SELECT RAISE(ABORT,'stock_evidence_guard'); END;
CREATE TRIGGER stock_evidence_refs_1 BEFORE UPDATE OF data ON stock_evidence_work WHEN  (json_type(NEW.data,'$.document_id') IS NOT 'null' AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=json_extract(NEW.data,'$.document_id') AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id))
 OR (NEW.mode='lot' AND (NOT EXISTS(SELECT 1 FROM stock_products p WHERE p.id=json_extract(NEW.data,'$.product_id') AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id)
 OR NOT EXISTS(SELECT 1 FROM stock_locations l WHERE l.id=json_extract(NEW.data,'$.location_id') AND l.workspace_id=NEW.workspace_id AND l.client_id=NEW.client_id)))
 OR (NEW.mode='landed' AND (json_type(NEW.data,'$.lines') IS NOT 'array' OR json_array_length(NEW.data,'$.lines') NOT BETWEEN 1 AND 20 OR EXISTS(SELECT 1 FROM json_each(NEW.data,'$.lines') j WHERE NOT EXISTS(SELECT 1 FROM stock_products p WHERE p.id=json_extract(j.value,'$.product_id') AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id)))) BEGIN SELECT RAISE(ABORT,'stock_evidence_guard'); END;
CREATE TRIGGER stock_evidence_history_0 AFTER INSERT ON stock_evidence_work BEGIN
 INSERT INTO stock_evidence_versions(record_id,version_no,revision,reason,snapshot) VALUES(NEW.id,1,NEW.revision,NEW.reason,json_object('id',NEW.id,'client_id',NEW.client_id,'mode',NEW.mode,'data',json(NEW.data),'revision',NEW.revision,'archived_at',NEW.archived_at,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER stock_evidence_history_1 AFTER UPDATE ON stock_evidence_work BEGIN
 INSERT INTO stock_evidence_versions(record_id,version_no,revision,reason,snapshot) VALUES(NEW.id,(SELECT count(*)+1 FROM stock_evidence_versions WHERE record_id=NEW.id),NEW.revision,NEW.reason,json_object('id',NEW.id,'client_id',NEW.client_id,'mode',NEW.mode,'data',json(NEW.data),'revision',NEW.revision,'archived_at',NEW.archived_at,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER stock_evidence_no_delete BEFORE DELETE ON stock_evidence_work BEGIN SELECT RAISE(ABORT,'stock_evidence_immutable'); END;
CREATE TRIGGER stock_evidence_version_no_update BEFORE UPDATE ON stock_evidence_versions BEGIN SELECT RAISE(ABORT,'stock_evidence_immutable'); END;
CREATE TRIGGER stock_evidence_version_no_delete BEFORE DELETE ON stock_evidence_versions BEGIN SELECT RAISE(ABORT,'stock_evidence_immutable'); END;
