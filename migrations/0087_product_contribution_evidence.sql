CREATE TABLE product_contribution_reviews(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL,
 product_id TEXT NOT NULL REFERENCES stock_products(id),document_id TEXT NOT NULL,invoice_identity TEXT NOT NULL,invoice_content_hash TEXT NOT NULL CHECK(length(invoice_content_hash)=64),line_index INTEGER NOT NULL CHECK(typeof(line_index)='integer' AND line_index BETWEEN 0 AND 199),
 period TEXT NOT NULL CHECK(length(period)=7 AND date(period||'-01','+0 days')=period||'-01'),currency TEXT NOT NULL,
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64),cost_key TEXT,snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=16000),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version BETWEEN 1 AND 50),state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','reviewed','acknowledged','cancelled')),reason TEXT,
 created_by TEXT NOT NULL,changed_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,invoice_identity,line_index)
);
CREATE INDEX product_contribution_list ON product_contribution_reviews(workspace_id,client_id,created_at DESC,id);
CREATE TABLE product_contribution_versions(
 record_id TEXT NOT NULL REFERENCES product_contribution_reviews(id),version INTEGER NOT NULL,document_id TEXT NOT NULL,source_hash TEXT NOT NULL,cost_key TEXT,snapshot TEXT NOT NULL,state TEXT NOT NULL,reason TEXT,changed_by TEXT NOT NULL,changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(record_id,version)
);
CREATE TABLE product_contribution_line_claims(
 workspace_id TEXT NOT NULL,client_id TEXT NOT NULL,record_id TEXT NOT NULL REFERENCES product_contribution_reviews(id),
 document_id TEXT NOT NULL,invoice_identity TEXT NOT NULL,invoice_content_hash TEXT NOT NULL CHECK(length(invoice_content_hash)=64),line_index INTEGER NOT NULL CHECK(typeof(line_index)='integer' AND line_index BETWEEN 0 AND 199),
 PRIMARY KEY(workspace_id,client_id,document_id,line_index,invoice_identity,invoice_content_hash)
);
CREATE INDEX product_contribution_claim_identity ON product_contribution_line_claims(workspace_id,client_id,invoice_identity,line_index);
CREATE INDEX product_contribution_claim_document ON product_contribution_line_claims(workspace_id,client_id,document_id,line_index);
CREATE TABLE product_contribution_cost_claims(
 workspace_id TEXT NOT NULL,client_id TEXT NOT NULL,record_id TEXT NOT NULL REFERENCES product_contribution_reviews(id),cost_key TEXT NOT NULL,
 PRIMARY KEY(workspace_id,client_id,cost_key)
);
CREATE TRIGGER product_contribution_line_claim_guard BEFORE INSERT ON product_contribution_line_claims
 WHEN NOT EXISTS(SELECT 1 FROM product_contribution_reviews r WHERE r.id=NEW.record_id AND r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.document_id=NEW.document_id AND r.invoice_identity=NEW.invoice_identity AND r.invoice_content_hash=NEW.invoice_content_hash AND r.line_index=NEW.line_index)
 OR EXISTS(SELECT 1 FROM product_contribution_line_claims c WHERE c.workspace_id=NEW.workspace_id AND c.client_id=NEW.client_id AND ((c.line_index=NEW.line_index AND (c.document_id=NEW.document_id OR c.invoice_identity=NEW.invoice_identity)) OR ((c.document_id=NEW.document_id OR c.invoice_identity=NEW.invoice_identity) AND c.invoice_content_hash<>NEW.invoice_content_hash)) AND c.record_id<>NEW.record_id)
 BEGIN SELECT RAISE(ABORT,'product_contribution_claim_guard'); END;
CREATE TRIGGER product_contribution_cost_claim_guard BEFORE INSERT ON product_contribution_cost_claims
 WHEN NOT EXISTS(SELECT 1 FROM product_contribution_reviews r WHERE r.id=NEW.record_id AND r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.cost_key=NEW.cost_key)
 OR EXISTS(SELECT 1 FROM product_contribution_cost_claims c WHERE c.workspace_id=NEW.workspace_id AND c.client_id=NEW.client_id AND c.cost_key=NEW.cost_key AND c.record_id<>NEW.record_id)
 BEGIN SELECT RAISE(ABORT,'product_contribution_claim_guard'); END;
CREATE TRIGGER product_contribution_line_claim_update BEFORE UPDATE ON product_contribution_line_claims BEGIN SELECT RAISE(ABORT,'product_contribution_claim_immutable'); END;
CREATE TRIGGER product_contribution_line_claim_delete BEFORE DELETE ON product_contribution_line_claims BEGIN SELECT RAISE(ABORT,'product_contribution_claim_immutable'); END;
CREATE TRIGGER product_contribution_cost_claim_update BEFORE UPDATE ON product_contribution_cost_claims BEGIN SELECT RAISE(ABORT,'product_contribution_claim_immutable'); END;
CREATE TRIGGER product_contribution_cost_claim_delete BEFORE DELETE ON product_contribution_cost_claims BEGIN SELECT RAISE(ABORT,'product_contribution_claim_immutable'); END;
CREATE TRIGGER product_contribution_initial BEFORE INSERT ON product_contribution_reviews
 WHEN NEW.version<>1 OR NEW.state<>'pending' OR NOT EXISTS(SELECT 1 FROM stock_products p WHERE p.id=NEW.product_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id)
 BEGIN SELECT RAISE(ABORT,'product_contribution_guard'); END;
CREATE TRIGGER product_contribution_guard BEFORE UPDATE ON product_contribution_reviews
 WHEN OLD.state='cancelled' OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.product_id<>OLD.product_id OR NEW.invoice_identity<>OLD.invoice_identity OR NEW.invoice_content_hash<>OLD.invoice_content_hash OR NEW.line_index<>OLD.line_index OR NEW.period<>OLD.period OR NEW.currency<>OLD.currency OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1
 BEGIN SELECT RAISE(ABORT,'product_contribution_guard'); END;
CREATE TRIGGER product_contribution_insert AFTER INSERT ON product_contribution_reviews BEGIN
 INSERT INTO product_contribution_versions(record_id,version,document_id,source_hash,cost_key,snapshot,state,reason,changed_by) VALUES(NEW.id,NEW.version,NEW.document_id,NEW.source_hash,NEW.cost_key,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by);
 INSERT OR IGNORE INTO product_contribution_line_claims(workspace_id,client_id,record_id,document_id,invoice_identity,invoice_content_hash,line_index) VALUES(NEW.workspace_id,NEW.client_id,NEW.id,NEW.document_id,NEW.invoice_identity,NEW.invoice_content_hash,NEW.line_index);
 INSERT OR IGNORE INTO product_contribution_cost_claims(workspace_id,client_id,record_id,cost_key) SELECT NEW.workspace_id,NEW.client_id,NEW.id,NEW.cost_key WHERE NEW.cost_key IS NOT NULL;
END;
CREATE TRIGGER product_contribution_version AFTER UPDATE ON product_contribution_reviews BEGIN
 INSERT INTO product_contribution_versions(record_id,version,document_id,source_hash,cost_key,snapshot,state,reason,changed_by) VALUES(NEW.id,NEW.version,NEW.document_id,NEW.source_hash,NEW.cost_key,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by);
 INSERT OR IGNORE INTO product_contribution_line_claims(workspace_id,client_id,record_id,document_id,invoice_identity,invoice_content_hash,line_index) VALUES(NEW.workspace_id,NEW.client_id,NEW.id,NEW.document_id,NEW.invoice_identity,NEW.invoice_content_hash,NEW.line_index);
 INSERT OR IGNORE INTO product_contribution_cost_claims(workspace_id,client_id,record_id,cost_key) SELECT NEW.workspace_id,NEW.client_id,NEW.id,NEW.cost_key WHERE NEW.cost_key IS NOT NULL;
END;
CREATE TRIGGER product_contribution_no_delete BEFORE DELETE ON product_contribution_reviews BEGIN SELECT RAISE(ABORT,'product_contribution_immutable'); END;
CREATE TRIGGER product_contribution_history_insert BEFORE INSERT ON product_contribution_versions
 WHEN NEW.version<>coalesce((SELECT max(version)+1 FROM product_contribution_versions WHERE record_id=NEW.record_id),1)
 OR NOT EXISTS(SELECT 1 FROM product_contribution_reviews r WHERE r.id=NEW.record_id AND r.version=NEW.version AND r.document_id=NEW.document_id AND r.source_hash=NEW.source_hash AND r.cost_key IS NEW.cost_key AND r.snapshot=NEW.snapshot AND r.state=NEW.state AND r.reason IS NEW.reason AND r.changed_by=NEW.changed_by)
 BEGIN SELECT RAISE(ABORT,'product_contribution_immutable'); END;
CREATE TRIGGER product_contribution_history_update BEFORE UPDATE ON product_contribution_versions BEGIN SELECT RAISE(ABORT,'product_contribution_immutable'); END;
CREATE TRIGGER product_contribution_history_delete BEFORE DELETE ON product_contribution_versions BEGIN SELECT RAISE(ABORT,'product_contribution_immutable'); END;

-- Reciprocal guard, added after both evidence registers exist; the previous
-- already-deployed sales delivery migration remains untouched.
CREATE TRIGGER sales_delivery_contribution_conflict BEFORE INSERT ON sales_delivery_line_claims
 WHEN EXISTS(
  SELECT 1 FROM product_contribution_line_claims c
  JOIN product_contribution_reviews r ON r.id=c.record_id AND r.workspace_id=c.workspace_id AND r.client_id=c.client_id
  WHERE c.workspace_id=NEW.workspace_id AND c.client_id=NEW.client_id
  AND (c.document_id=NEW.document_id OR c.invoice_identity=NEW.invoice_identity)
  AND (c.invoice_content_hash<>NEW.invoice_content_hash OR (c.line_index=NEW.line_index AND NOT EXISTS(
   SELECT 1 FROM commercial_work_plans p WHERE p.id=NEW.order_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.product_id=r.product_id)))
 )
 BEGIN SELECT RAISE(ABORT,'sales_delivery_contribution_conflict'); END;
