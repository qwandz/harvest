-- Private customer commitments and price proposals, no posting or stock reservation.
CREATE TABLE commercial_work_plans (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, client_id TEXT NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('orders','prices')),
 partner TEXT NOT NULL, partner_key TEXT NOT NULL, reference TEXT NOT NULL,
 product_id TEXT NOT NULL REFERENCES stock_products(id), product_name TEXT NOT NULL, sku TEXT NOT NULL, unit TEXT NOT NULL,
 currency TEXT NOT NULL, unit_price_minor INTEGER NOT NULL CHECK(unit_price_minor BETWEEN 0 AND 9999999999),
 quantity_milli INTEGER, due_on TEXT,
 estimate_id TEXT, estimate_title TEXT, estimate_revision TEXT,
 valid_from TEXT, valid_until TEXT, discount_kind TEXT, discount_value INTEGER,
 created_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((mode='orders' AND quantity_milli IS NOT NULL AND quantity_milli BETWEEN 1 AND 999999999 AND due_on IS NOT NULL AND valid_from IS NULL AND valid_until IS NULL AND discount_kind IS NULL AND discount_value IS NULL)
 OR (mode='prices' AND quantity_milli IS NULL AND due_on IS NULL AND estimate_id IS NULL AND valid_from IS NOT NULL AND valid_until IS NOT NULL AND discount_kind IN ('none','bps','fixed') AND discount_value IS NOT NULL AND discount_value>=0)),
 CHECK((estimate_id IS NULL AND estimate_title IS NULL AND estimate_revision IS NULL) OR (estimate_id IS NOT NULL AND estimate_title IS NOT NULL AND estimate_revision IS NOT NULL))
);
CREATE INDEX commercial_work_scope ON commercial_work_plans(workspace_id,client_id,mode,created_at);
CREATE TABLE commercial_work_events (
 id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES commercial_work_plans(id),
 ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 100),
 kind TEXT NOT NULL CHECK(kind IN ('fulfill','reverse','archive')),
 quantity_milli INTEGER, observed_on TEXT, reference TEXT,
 reversal_of TEXT REFERENCES commercial_work_events(id), reason TEXT,
 created_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(plan_id,ordinal), UNIQUE(reversal_of),
 CHECK((kind='fulfill' AND quantity_milli BETWEEN 1 AND 999999999 AND observed_on IS NOT NULL AND reference IS NOT NULL AND reversal_of IS NULL AND reason IS NULL)
 OR (kind='reverse' AND quantity_milli IS NULL AND observed_on IS NULL AND reference IS NULL AND reversal_of IS NOT NULL AND reason IS NOT NULL)
 OR (kind='archive' AND quantity_milli IS NULL AND observed_on IS NULL AND reference IS NULL AND reversal_of IS NULL AND reason IS NOT NULL))
);
CREATE INDEX commercial_work_event_plan ON commercial_work_events(plan_id,ordinal);
CREATE TRIGGER commercial_work_plans_no_update BEFORE UPDATE ON commercial_work_plans BEGIN SELECT RAISE(ABORT,'commercial_work_immutable'); END;
CREATE TRIGGER commercial_work_plans_no_delete BEFORE DELETE ON commercial_work_plans BEGIN SELECT RAISE(ABORT,'commercial_work_immutable'); END;
CREATE TRIGGER commercial_work_events_no_update BEFORE UPDATE ON commercial_work_events BEGIN SELECT RAISE(ABORT,'commercial_work_immutable'); END;
CREATE TRIGGER commercial_work_events_no_delete BEFORE DELETE ON commercial_work_events BEGIN SELECT RAISE(ABORT,'commercial_work_immutable'); END;
