-- Private sales-side evidence observations. No fulfillment, inventory, invoice
-- or accounting state is mutated. Claims conservatively survive corrections.
CREATE TABLE sales_delivery_matches(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL,
 order_id TEXT NOT NULL REFERENCES commercial_work_plans(id),period TEXT NOT NULL CHECK(length(period)=7 AND date(period||'-01','+0 days')=period||'-01'),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64),snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=40000),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version BETWEEN 1 AND 50),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','reviewed','acknowledged','cancelled')),reason TEXT,
 created_by TEXT NOT NULL,changed_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,order_id)
);
CREATE INDEX sales_delivery_list ON sales_delivery_matches(workspace_id,client_id,created_at DESC,id);
CREATE TABLE sales_delivery_versions(
 record_id TEXT NOT NULL REFERENCES sales_delivery_matches(id),version INTEGER NOT NULL,period TEXT NOT NULL,
 source_hash TEXT NOT NULL,snapshot TEXT NOT NULL,state TEXT NOT NULL,reason TEXT,changed_by TEXT NOT NULL,changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(record_id,version)
);
CREATE TABLE sales_delivery_line_claims(
 workspace_id TEXT NOT NULL,client_id TEXT NOT NULL,order_id TEXT NOT NULL,record_id TEXT NOT NULL REFERENCES sales_delivery_matches(id),
 document_id TEXT NOT NULL,invoice_identity TEXT NOT NULL,invoice_content_hash TEXT NOT NULL CHECK(length(invoice_content_hash)=64),line_index INTEGER NOT NULL CHECK(typeof(line_index)='integer' AND line_index BETWEEN 0 AND 199),
 PRIMARY KEY(workspace_id,client_id,document_id,line_index,invoice_identity,invoice_content_hash)
);
CREATE INDEX sales_delivery_claim_identity ON sales_delivery_line_claims(workspace_id,client_id,invoice_identity,line_index);
CREATE INDEX sales_delivery_claim_document ON sales_delivery_line_claims(workspace_id,client_id,document_id,line_index);
CREATE TRIGGER sales_delivery_claim_guard BEFORE INSERT ON sales_delivery_line_claims
 WHEN NOT EXISTS(SELECT 1 FROM sales_delivery_matches r WHERE r.id=NEW.record_id AND r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.order_id=NEW.order_id AND EXISTS(SELECT 1 FROM json_each(r.snapshot,'$.lines') l WHERE json_extract(l.value,'$.document_id')=NEW.document_id AND json_extract(l.value,'$.invoice_identity')=NEW.invoice_identity AND json_extract(l.value,'$.line_index')=NEW.line_index AND json_extract(l.value,'$.invoice_content_hash')=NEW.invoice_content_hash))
 OR EXISTS(SELECT 1 FROM sales_delivery_line_claims c WHERE c.workspace_id=NEW.workspace_id AND c.client_id=NEW.client_id AND ((c.line_index=NEW.line_index AND (c.document_id=NEW.document_id OR c.invoice_identity=NEW.invoice_identity)) OR (c.invoice_identity=NEW.invoice_identity AND c.invoice_content_hash<>NEW.invoice_content_hash)) AND c.order_id<>NEW.order_id)
 BEGIN SELECT RAISE(ABORT,'sales_delivery_claim_guard'); END;
CREATE TRIGGER sales_delivery_claim_update BEFORE UPDATE ON sales_delivery_line_claims BEGIN SELECT RAISE(ABORT,'sales_delivery_claim_immutable'); END;
CREATE TRIGGER sales_delivery_claim_delete BEFORE DELETE ON sales_delivery_line_claims BEGIN SELECT RAISE(ABORT,'sales_delivery_claim_immutable'); END;
CREATE TRIGGER sales_delivery_initial BEFORE INSERT ON sales_delivery_matches
 WHEN NEW.version<>1 OR NEW.state<>'pending' OR NOT EXISTS(SELECT 1 FROM commercial_work_plans p WHERE p.id=NEW.order_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.mode='orders')
 OR coalesce(json_array_length(NEW.snapshot,'$.lines'),0) NOT BETWEEN 1 AND 25
 BEGIN SELECT RAISE(ABORT,'sales_delivery_guard'); END;
CREATE TRIGGER sales_delivery_update_guard BEFORE UPDATE ON sales_delivery_matches
 WHEN OLD.state='cancelled' OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.order_id<>OLD.order_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1 OR coalesce(json_array_length(NEW.snapshot,'$.lines'),0) NOT BETWEEN 1 AND 25
 BEGIN SELECT RAISE(ABORT,'sales_delivery_guard'); END;
CREATE TRIGGER sales_delivery_insert AFTER INSERT ON sales_delivery_matches BEGIN
 INSERT INTO sales_delivery_versions(record_id,version,period,source_hash,snapshot,state,reason,changed_by) VALUES(NEW.id,NEW.version,NEW.period,NEW.source_hash,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by);
 INSERT OR IGNORE INTO sales_delivery_line_claims(workspace_id,client_id,order_id,record_id,document_id,invoice_identity,invoice_content_hash,line_index) SELECT NEW.workspace_id,NEW.client_id,NEW.order_id,NEW.id,json_extract(l.value,'$.document_id'),json_extract(l.value,'$.invoice_identity'),json_extract(l.value,'$.invoice_content_hash'),json_extract(l.value,'$.line_index') FROM json_each(NEW.snapshot,'$.lines') l;
END;
CREATE TRIGGER sales_delivery_version AFTER UPDATE ON sales_delivery_matches BEGIN
 INSERT INTO sales_delivery_versions(record_id,version,period,source_hash,snapshot,state,reason,changed_by) VALUES(NEW.id,NEW.version,NEW.period,NEW.source_hash,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by);
 INSERT OR IGNORE INTO sales_delivery_line_claims(workspace_id,client_id,order_id,record_id,document_id,invoice_identity,invoice_content_hash,line_index) SELECT NEW.workspace_id,NEW.client_id,NEW.order_id,NEW.id,json_extract(l.value,'$.document_id'),json_extract(l.value,'$.invoice_identity'),json_extract(l.value,'$.invoice_content_hash'),json_extract(l.value,'$.line_index') FROM json_each(NEW.snapshot,'$.lines') l;
END;
CREATE TRIGGER sales_delivery_no_delete BEFORE DELETE ON sales_delivery_matches BEGIN SELECT RAISE(ABORT,'sales_delivery_immutable'); END;
CREATE TRIGGER sales_delivery_history_insert BEFORE INSERT ON sales_delivery_versions
 WHEN NEW.version<>coalesce((SELECT max(version)+1 FROM sales_delivery_versions WHERE record_id=NEW.record_id),1)
 OR NOT EXISTS(SELECT 1 FROM sales_delivery_matches r WHERE r.id=NEW.record_id AND r.version=NEW.version AND r.period=NEW.period AND r.source_hash=NEW.source_hash AND r.snapshot=NEW.snapshot AND r.state=NEW.state AND r.reason IS NEW.reason AND r.changed_by=NEW.changed_by)
 BEGIN SELECT RAISE(ABORT,'sales_delivery_immutable'); END;
CREATE TRIGGER sales_delivery_history_update BEFORE UPDATE ON sales_delivery_versions BEGIN SELECT RAISE(ABORT,'sales_delivery_immutable'); END;
CREATE TRIGGER sales_delivery_history_delete BEFORE DELETE ON sales_delivery_versions BEGIN SELECT RAISE(ABORT,'sales_delivery_immutable'); END;
