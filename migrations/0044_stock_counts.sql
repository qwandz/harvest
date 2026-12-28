-- Working physical counts only. Expected quantities are immutable snapshots;
-- actual counts remain private and never generate stock movements or entries.
CREATE TABLE stock_counts (
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 location_id TEXT NOT NULL REFERENCES stock_locations(id),location_name TEXT NOT NULL,
 stock_revision TEXT NOT NULL,snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='array' AND json_array_length(snapshot) BETWEEN 1 AND 100),
 actual TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(actual) AND json_type(actual)='object'),
 state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','reviewed','cancelled')),
 revision TEXT NOT NULL UNIQUE,reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_by TEXT NOT NULL REFERENCES users(id),changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX stock_counts_scope ON stock_counts(workspace_id,client_id,state,created_at,id);
CREATE TABLE stock_count_versions (
 count_id TEXT NOT NULL REFERENCES stock_counts(id),version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50),revision TEXT NOT NULL UNIQUE,
 state TEXT NOT NULL CHECK(state IN ('draft','reviewed','cancelled')),actual TEXT NOT NULL CHECK(json_valid(actual) AND json_type(actual)='object'),reason TEXT NOT NULL CHECK(length(reason)<=180),
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(count_id,version_no)
);
CREATE TRIGGER stock_count_insert BEFORE INSERT ON stock_counts WHEN
 NEW.state<>'draft' OR NEW.actual<>'{}' OR NEW.reason<>'' OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM stock_locations WHERE id=NEW.location_id AND client_id=NEW.client_id AND workspace_id=NEW.workspace_id AND name=NEW.location_name)
 OR NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR NEW.stock_revision<>coalesce((SELECT id FROM stock_moves WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id ORDER BY ordinal DESC LIMIT 1),'')
 OR (SELECT count(*) FROM stock_counts WHERE workspace_id=NEW.workspace_id)>=1000
 OR EXISTS(SELECT 1 FROM json_each(NEW.snapshot) x WHERE NOT EXISTS(
   SELECT 1 FROM stock_products p WHERE p.id=json_extract(x.value,'$.product_id') AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id
   AND p.name=json_extract(x.value,'$.name') AND p.sku=json_extract(x.value,'$.sku') AND p.unit=json_extract(x.value,'$.unit')
   AND json_type(x.value,'$.expected_milli')='integer' AND json_extract(x.value,'$.expected_milli')>=0
   AND json_extract(x.value,'$.expected_milli')=coalesce((SELECT sum(CASE WHEN m.to_location=NEW.location_id THEN m.quantity ELSE 0 END-CASE WHEN m.from_location=NEW.location_id THEN m.quantity ELSE 0 END) FROM stock_moves m WHERE m.workspace_id=NEW.workspace_id AND m.client_id=NEW.client_id AND m.product_id=p.id),0)))
 OR (SELECT count(DISTINCT json_extract(value,'$.product_id')) FROM json_each(NEW.snapshot))<>json_array_length(NEW.snapshot)
BEGIN SELECT RAISE(ABORT,'stock_count_guard'); END;
CREATE TRIGGER stock_count_update BEFORE UPDATE ON stock_counts WHEN
 OLD.state<>'draft' OR NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id
 OR NEW.location_id IS NOT OLD.location_id OR NEW.location_name IS NOT OLD.location_name OR NEW.stock_revision IS NOT OLD.stock_revision OR NEW.snapshot IS NOT OLD.snapshot
 OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.changed_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.changed_by))
 OR EXISTS(SELECT 1 FROM json_each(NEW.actual) a WHERE a.type<>'integer' OR a.value<0 OR a.value>999999999999 OR NOT EXISTS(SELECT 1 FROM json_each(NEW.snapshot) s WHERE json_extract(s.value,'$.product_id')=a.key))
 OR (SELECT count(*) FROM json_each(NEW.actual))<>(SELECT count(DISTINCT key) FROM json_each(NEW.actual))
 OR (NEW.state<>'draft' AND NEW.actual<>OLD.actual)
 OR (NEW.state='reviewed' AND (SELECT count(*) FROM json_each(NEW.actual))<>json_array_length(NEW.snapshot))
 OR (SELECT count(*) FROM stock_count_versions WHERE count_id=OLD.id)>=CASE WHEN NEW.state='draft' THEN 49 ELSE 50 END
BEGIN SELECT RAISE(ABORT,'stock_count_guard'); END;
CREATE TRIGGER stock_count_initial AFTER INSERT ON stock_counts BEGIN
 INSERT INTO stock_count_versions(count_id,version_no,revision,state,actual,reason) VALUES(NEW.id,1,NEW.revision,NEW.state,NEW.actual,NEW.reason);
END;
CREATE TRIGGER stock_count_history AFTER UPDATE ON stock_counts BEGIN
 INSERT INTO stock_count_versions(count_id,version_no,revision,state,actual,reason) VALUES(NEW.id,(SELECT count(*)+1 FROM stock_count_versions WHERE count_id=NEW.id),NEW.revision,NEW.state,NEW.actual,NEW.reason);
END;
CREATE TRIGGER stock_count_version_insert BEFORE INSERT ON stock_count_versions WHEN
 NOT EXISTS(SELECT 1 FROM stock_counts s WHERE s.id=NEW.count_id AND s.revision=NEW.revision AND s.state=NEW.state AND s.actual=NEW.actual AND s.reason=NEW.reason)
 OR NEW.version_no<>(SELECT count(*)+1 FROM stock_count_versions WHERE count_id=NEW.count_id)
BEGIN SELECT RAISE(ABORT,'stock_count_guard'); END;
CREATE TRIGGER stock_count_no_delete BEFORE DELETE ON stock_counts BEGIN SELECT RAISE(ABORT,'stock_count_immutable'); END;
CREATE TRIGGER stock_count_version_no_update BEFORE UPDATE ON stock_count_versions BEGIN SELECT RAISE(ABORT,'stock_count_immutable'); END;
CREATE TRIGGER stock_count_version_no_delete BEFORE DELETE ON stock_count_versions BEGIN SELECT RAISE(ABORT,'stock_count_immutable'); END;
