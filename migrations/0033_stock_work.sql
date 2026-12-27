CREATE TABLE stock_products (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120), sku TEXT NOT NULL CHECK(length(sku) BETWEEN 1 AND 48),
 sku_key TEXT NOT NULL, unit TEXT NOT NULL CHECK(unit IN ('buc','kg','l','m','m²','m³','set','cutie')),
 minimum INTEGER NOT NULL CHECK(typeof(minimum)='integer' AND minimum BETWEEN 0 AND 999999999),
 UNIQUE(workspace_id,client_id,sku_key)
);
CREATE TABLE stock_locations (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100), name_key TEXT NOT NULL, UNIQUE(workspace_id,client_id,name_key)
);
CREATE TABLE stock_moves (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 1000),
 product_id TEXT NOT NULL REFERENCES stock_products(id), from_location TEXT REFERENCES stock_locations(id), to_location TEXT REFERENCES stock_locations(id),
 quantity INTEGER NOT NULL CHECK(typeof(quantity)='integer' AND quantity BETWEEN 1 AND 999999999),
 description TEXT NOT NULL CHECK(length(description) BETWEEN 1 AND 180),
 reversal_of TEXT UNIQUE REFERENCES stock_moves(id), created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(from_location IS NOT NULL OR to_location IS NOT NULL),
 CHECK(from_location IS NULL OR to_location IS NULL OR from_location<>to_location),
 UNIQUE(workspace_id,client_id,ordinal)
);
CREATE INDEX stock_move_product ON stock_moves(workspace_id,client_id,product_id,ordinal);
CREATE TRIGGER stock_product_scope BEFORE INSERT ON stock_products WHEN
 NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR (SELECT count(*) FROM stock_products WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=100
BEGIN SELECT RAISE(ABORT,'stock_product_guard'); END;
CREATE TRIGGER stock_location_scope BEFORE INSERT ON stock_locations WHEN
 NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR (SELECT count(*) FROM stock_locations WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=20
BEGIN SELECT RAISE(ABORT,'stock_location_guard'); END;
CREATE TRIGGER stock_move_guard BEFORE INSERT ON stock_moves WHEN
 NOT EXISTS(SELECT 1 FROM stock_products WHERE id=NEW.product_id AND workspace_id=NEW.workspace_id AND client_id=NEW.client_id)
 OR (NEW.from_location IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_locations WHERE id=NEW.from_location AND workspace_id=NEW.workspace_id AND client_id=NEW.client_id))
 OR (NEW.to_location IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_locations WHERE id=NEW.to_location AND workspace_id=NEW.workspace_id AND client_id=NEW.client_id))
 OR NEW.ordinal<>(SELECT coalesce(max(ordinal),0)+1 FROM stock_moves WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)
 OR (NEW.reversal_of IS NULL AND (SELECT count(*) FROM stock_moves WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND reversal_of IS NULL)>=500)
 OR (NEW.reversal_of IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stock_moves s WHERE s.id=NEW.reversal_of AND s.workspace_id=NEW.workspace_id AND s.client_id=NEW.client_id AND s.product_id=NEW.product_id AND s.from_location IS NEW.to_location AND s.to_location IS NEW.from_location AND s.quantity=NEW.quantity AND s.reversal_of IS NULL))
 OR (NEW.from_location IS NOT NULL AND NEW.quantity>coalesce((SELECT sum(CASE WHEN m.to_location=NEW.from_location THEN m.quantity WHEN m.from_location=NEW.from_location THEN -m.quantity ELSE 0 END) FROM stock_moves m WHERE m.workspace_id=NEW.workspace_id AND m.client_id=NEW.client_id AND m.product_id=NEW.product_id),0))
BEGIN SELECT RAISE(ABORT,'stock_move_guard'); END;
CREATE TRIGGER stock_move_no_update BEFORE UPDATE ON stock_moves BEGIN SELECT RAISE(ABORT,'stock_immutable'); END;
CREATE TRIGGER stock_move_no_delete BEFORE DELETE ON stock_moves BEGIN SELECT RAISE(ABORT,'stock_immutable'); END;
CREATE TRIGGER stock_product_no_update BEFORE UPDATE ON stock_products BEGIN SELECT RAISE(ABORT,'stock_immutable'); END;
CREATE TRIGGER stock_product_no_delete BEFORE DELETE ON stock_products BEGIN SELECT RAISE(ABORT,'stock_immutable'); END;
CREATE TRIGGER stock_location_no_update BEFORE UPDATE ON stock_locations BEGIN SELECT RAISE(ABORT,'stock_immutable'); END;
CREATE TRIGGER stock_location_no_delete BEFORE DELETE ON stock_locations BEGIN SELECT RAISE(ABORT,'stock_immutable'); END;
