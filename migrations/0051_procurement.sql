-- Procurement working register. Offers/commitments are immutable evidence,
-- receipts and matches are append-only with exact linked reversals.
CREATE TABLE procurement_offers(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),product_id TEXT NOT NULL REFERENCES stock_products(id),
 product_name TEXT NOT NULL,sku TEXT NOT NULL,unit TEXT NOT NULL,supplier TEXT NOT NULL,reference TEXT NOT NULL,reference_key TEXT NOT NULL,currency TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(typeof(quantity_milli)='integer' AND quantity_milli BETWEEN 1 AND 999999999),
 unit_price_minor INTEGER NOT NULL CHECK(typeof(unit_price_minor)='integer' AND unit_price_minor BETWEEN 0 AND 9999999999),
 total_minor INTEGER NOT NULL CHECK(typeof(total_minor)='integer' AND total_minor BETWEEN 0 AND 999999999999),
 valid_until TEXT NOT NULL,created_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,reference_key)
);
CREATE INDEX procurement_offers_scope ON procurement_offers(workspace_id,client_id,product_id);
CREATE TABLE procurement_commitments(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),product_id TEXT NOT NULL REFERENCES stock_products(id),
 product_name TEXT NOT NULL,sku TEXT NOT NULL,unit TEXT NOT NULL,supplier TEXT NOT NULL,reference TEXT NOT NULL,reference_key TEXT NOT NULL,currency TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(typeof(quantity_milli)='integer' AND quantity_milli BETWEEN 1 AND 999999999),
 unit_price_minor INTEGER NOT NULL CHECK(typeof(unit_price_minor)='integer' AND unit_price_minor BETWEEN 0 AND 9999999999),
 total_minor INTEGER NOT NULL CHECK(typeof(total_minor)='integer' AND total_minor BETWEEN 0 AND 999999999999),
 expected_on TEXT NOT NULL,offer_id TEXT UNIQUE REFERENCES procurement_offers(id),created_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,reference_key)
);
CREATE INDEX procurement_commitments_scope ON procurement_commitments(workspace_id,client_id);
CREATE TABLE procurement_events(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),commitment_id TEXT NOT NULL REFERENCES procurement_commitments(id),
 ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 201),kind TEXT NOT NULL CHECK(kind IN ('receipt','match','cancel')),
 reference TEXT,reference_key TEXT,date TEXT NOT NULL,accepted_milli INTEGER NOT NULL DEFAULT 0,rejected_milli INTEGER NOT NULL DEFAULT 0,
 document_id TEXT REFERENCES documents(id),line_index INTEGER,source_hash TEXT,number TEXT,description TEXT,
 quantity_milli INTEGER NOT NULL DEFAULT 0,net_minor INTEGER NOT NULL DEFAULT 0,expected_net_minor INTEGER NOT NULL DEFAULT 0,
 reversal_of TEXT UNIQUE REFERENCES procurement_events(id),reason TEXT NOT NULL DEFAULT '',created_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(commitment_id,ordinal),
 CHECK(typeof(accepted_milli)='integer' AND typeof(rejected_milli)='integer' AND typeof(quantity_milli)='integer' AND typeof(net_minor)='integer' AND typeof(expected_net_minor)='integer'),
 CHECK(kind='receipt' AND reference IS NOT NULL AND reference_key IS NOT NULL AND line_index IS NULL AND source_hash IS NULL AND quantity_milli=0 AND net_minor=0 AND expected_net_minor=0
 OR kind='match' AND document_id IS NOT NULL AND line_index BETWEEN 0 AND 199 AND length(source_hash)=64 AND number IS NOT NULL AND description IS NOT NULL AND reference IS NULL AND reference_key IS NULL AND accepted_milli=0 AND rejected_milli=0
 OR kind='cancel' AND reference IS NULL AND reference_key IS NULL AND document_id IS NULL AND line_index IS NULL AND source_hash IS NULL AND reversal_of IS NULL AND accepted_milli=0 AND rejected_milli=0 AND quantity_milli=0 AND net_minor=0 AND expected_net_minor=0 AND length(trim(reason))>0)
);
CREATE INDEX procurement_event_scope ON procurement_events(commitment_id,ordinal);
CREATE INDEX procurement_event_lines ON procurement_events(workspace_id,client_id,document_id,line_index);
CREATE INDEX procurement_event_refs ON procurement_events(workspace_id,client_id,reference_key);
CREATE TRIGGER procurement_offer_guard BEFORE INSERT ON procurement_offers WHEN
 NOT EXISTS(SELECT 1 FROM stock_products p WHERE p.id=NEW.product_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.name=NEW.product_name AND p.sku=NEW.sku AND p.unit=NEW.unit)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR NEW.total_minor<>(NEW.quantity_milli/1000)*NEW.unit_price_minor+((NEW.quantity_milli%1000)*NEW.unit_price_minor+500)/1000
 OR (SELECT count(*) FROM procurement_offers WHERE workspace_id=NEW.workspace_id)>=1000
BEGIN SELECT RAISE(ABORT,'procurement_guard'); END;
CREATE TRIGGER procurement_commitment_guard BEFORE INSERT ON procurement_commitments WHEN
 NOT EXISTS(SELECT 1 FROM stock_products p WHERE p.id=NEW.product_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.name=NEW.product_name AND p.sku=NEW.sku AND p.unit=NEW.unit)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR NEW.total_minor<>(NEW.quantity_milli/1000)*NEW.unit_price_minor+((NEW.quantity_milli%1000)*NEW.unit_price_minor+500)/1000
 OR (SELECT count(*) FROM procurement_commitments WHERE workspace_id=NEW.workspace_id)>=1000
 OR (NEW.offer_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM procurement_offers o WHERE o.id=NEW.offer_id AND o.workspace_id=NEW.workspace_id AND o.client_id=NEW.client_id AND o.product_id=NEW.product_id AND o.unit=NEW.unit AND o.supplier=NEW.supplier AND o.currency=NEW.currency AND o.quantity_milli=NEW.quantity_milli AND o.unit_price_minor=NEW.unit_price_minor AND o.total_minor=NEW.total_minor))
BEGIN SELECT RAISE(ABORT,'procurement_guard'); END;
CREATE TRIGGER procurement_event_guard BEFORE INSERT ON procurement_events WHEN
 NOT EXISTS(SELECT 1 FROM procurement_commitments c WHERE c.id=NEW.commitment_id AND c.workspace_id=NEW.workspace_id AND c.client_id=NEW.client_id)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR NEW.ordinal<>coalesce((SELECT max(ordinal) FROM procurement_events WHERE commitment_id=NEW.commitment_id),0)+1
 OR EXISTS(SELECT 1 FROM procurement_events WHERE commitment_id=NEW.commitment_id AND kind='cancel')
 OR (NEW.kind<>'cancel' AND NEW.reversal_of IS NULL AND (SELECT count(*) FROM procurement_events WHERE commitment_id=NEW.commitment_id AND reversal_of IS NULL)>=100)
 OR (NEW.reversal_of IS NULL AND NEW.kind='receipt' AND (NEW.accepted_milli<0 OR NEW.rejected_milli<0 OR NEW.accepted_milli+NEW.rejected_milli<=0 OR NEW.rejected_milli>999999999 OR coalesce((SELECT sum(accepted_milli) FROM procurement_events WHERE commitment_id=NEW.commitment_id),0)+NEW.accepted_milli+NEW.rejected_milli>(SELECT quantity_milli FROM procurement_commitments WHERE id=NEW.commitment_id) OR NEW.reason<>''))
 OR (NEW.reversal_of IS NULL AND NEW.kind='match' AND (NEW.quantity_milli<=0 OR NEW.net_minor<0 OR NEW.expected_net_minor<0 OR NEW.reason<>'' OR NEW.expected_net_minor<>(SELECT (NEW.quantity_milli/1000)*c.unit_price_minor+((NEW.quantity_milli%1000)*c.unit_price_minor+500)/1000 FROM procurement_commitments c WHERE c.id=NEW.commitment_id)))
 OR (NEW.document_id IS NOT NULL AND NEW.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=NEW.document_id AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id AND d.status<>'rejected' AND (NEW.kind<>'match' OR (d.kind='invoice' AND d.status IN ('approved','exported')))))
 OR (NEW.kind='receipt' AND NEW.reversal_of IS NULL AND EXISTS(SELECT 1 FROM procurement_events e WHERE e.workspace_id=NEW.workspace_id AND e.client_id=NEW.client_id AND e.reference_key=NEW.reference_key AND e.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM procurement_events r WHERE r.reversal_of=e.id)))
 OR (NEW.kind='match' AND NEW.reversal_of IS NULL AND EXISTS(SELECT 1 FROM procurement_events e WHERE e.workspace_id=NEW.workspace_id AND e.client_id=NEW.client_id AND e.document_id=NEW.document_id AND e.kind='match' AND (e.line_index=NEW.line_index OR e.source_hash<>NEW.source_hash) AND e.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM procurement_events r WHERE r.reversal_of=e.id)))
 OR (NEW.reversal_of IS NOT NULL AND (length(trim(NEW.reason))=0 OR NOT EXISTS(SELECT 1 FROM procurement_events e WHERE e.id=NEW.reversal_of AND e.commitment_id=NEW.commitment_id AND e.workspace_id=NEW.workspace_id AND e.client_id=NEW.client_id AND e.reversal_of IS NULL AND e.kind=NEW.kind AND e.kind<>'cancel' AND e.reference IS NEW.reference AND e.reference_key IS NEW.reference_key AND e.document_id IS NEW.document_id AND e.line_index IS NEW.line_index AND e.source_hash IS NEW.source_hash AND e.number IS NEW.number AND e.description IS NEW.description AND e.accepted_milli=-NEW.accepted_milli AND e.rejected_milli=-NEW.rejected_milli AND e.quantity_milli=-NEW.quantity_milli AND e.net_minor=-NEW.net_minor AND e.expected_net_minor=-NEW.expected_net_minor)))
 OR coalesce((SELECT sum(accepted_milli) FROM procurement_events WHERE commitment_id=NEW.commitment_id),0)+NEW.accepted_milli NOT BETWEEN 0 AND (SELECT quantity_milli FROM procurement_commitments WHERE id=NEW.commitment_id)
 OR coalesce((SELECT sum(quantity_milli) FROM procurement_events WHERE commitment_id=NEW.commitment_id),0)+NEW.quantity_milli NOT BETWEEN 0 AND coalesce((SELECT sum(accepted_milli) FROM procurement_events WHERE commitment_id=NEW.commitment_id),0)+NEW.accepted_milli
 OR (NEW.kind='cancel' AND EXISTS(SELECT 1 FROM procurement_events e WHERE e.commitment_id=NEW.commitment_id AND e.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM procurement_events r WHERE r.reversal_of=e.id)))
BEGIN SELECT RAISE(ABORT,'procurement_guard'); END;
CREATE TRIGGER procurement_offer_no_update BEFORE UPDATE ON procurement_offers BEGIN SELECT RAISE(ABORT,'procurement_immutable'); END;
CREATE TRIGGER procurement_offer_no_delete BEFORE DELETE ON procurement_offers BEGIN SELECT RAISE(ABORT,'procurement_immutable'); END;
CREATE TRIGGER procurement_commitment_no_update BEFORE UPDATE ON procurement_commitments BEGIN SELECT RAISE(ABORT,'procurement_immutable'); END;
CREATE TRIGGER procurement_commitment_no_delete BEFORE DELETE ON procurement_commitments BEGIN SELECT RAISE(ABORT,'procurement_immutable'); END;
CREATE TRIGGER procurement_event_no_update BEFORE UPDATE ON procurement_events BEGIN SELECT RAISE(ABORT,'procurement_immutable'); END;
CREATE TRIGGER procurement_event_no_delete BEFORE DELETE ON procurement_events BEGIN SELECT RAISE(ABORT,'procurement_immutable'); END;
