CREATE TABLE asset_depreciation_plans(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 asset_id TEXT NOT NULL REFERENCES work_assets(id) ON DELETE CASCADE,
 ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 20),
 asset_revision TEXT NOT NULL,
 asset_code TEXT NOT NULL,
 asset_name TEXT NOT NULL,
 currency TEXT NOT NULL CHECK(currency IN ('RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN')),
 cost INTEGER NOT NULL CHECK(cost BETWEEN 1 AND 999999999999),
 residual INTEGER NOT NULL CHECK(residual>=0),
 opening_accumulated INTEGER NOT NULL CHECK(opening_accumulated>=0 AND opening_accumulated+residual<=cost),
 start_month TEXT NOT NULL,
 remaining_months INTEGER NOT NULL CHECK(remaining_months BETWEEN 1 AND 120),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,asset_id,ordinal)
);
