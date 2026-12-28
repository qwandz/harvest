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
 cost INTEGER NOT NULL CHECK(typeof(cost)='integer' AND cost BETWEEN 1 AND 999999999999),
 residual INTEGER NOT NULL CHECK(typeof(residual)='integer' AND residual>=0),
 opening_accumulated INTEGER NOT NULL CHECK(typeof(opening_accumulated)='integer' AND opening_accumulated>=0 AND opening_accumulated+residual<=cost),
 start_month TEXT NOT NULL CHECK(length(start_month)=7 AND start_month GLOB '20[0-9][0-9]-[0-9][0-9]' AND substr(start_month,6,2) BETWEEN '01' AND '12'),
 remaining_months INTEGER NOT NULL CHECK(typeof(remaining_months)='integer' AND remaining_months BETWEEN 1 AND 120 AND (CAST(substr(start_month,1,4) AS INTEGER)-2000)*12+CAST(substr(start_month,6,2) AS INTEGER)+remaining_months-1<=1200),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,asset_id,ordinal)
);
CREATE TRIGGER asset_depreciation_plan_guard BEFORE INSERT ON asset_depreciation_plans WHEN
 NOT EXISTS(SELECT 1 FROM work_assets a WHERE a.id=NEW.asset_id AND a.workspace_id=NEW.workspace_id AND a.client_id=NEW.client_id AND a.revision=NEW.asset_revision AND a.code=NEW.asset_code AND a.name=NEW.asset_name AND a.archived_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR NEW.ordinal<>COALESCE((SELECT max(ordinal) FROM asset_depreciation_plans WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND asset_id=NEW.asset_id),0)+1
BEGIN SELECT RAISE(ABORT,'asset_depreciation_guard'); END;
CREATE TRIGGER asset_depreciation_plan_no_update BEFORE UPDATE ON asset_depreciation_plans BEGIN SELECT RAISE(ABORT,'asset_depreciation_immutable'); END;
CREATE TRIGGER asset_depreciation_plan_no_delete BEFORE DELETE ON asset_depreciation_plans BEGIN SELECT RAISE(ABORT,'asset_depreciation_immutable'); END;
