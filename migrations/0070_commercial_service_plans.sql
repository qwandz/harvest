-- Private recurrence dispositions and meter-based pricing worksheet. No billing records.
CREATE TABLE commercial_occurrence_reviews(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 contract_id TEXT NOT NULL REFERENCES commercial_contracts(id) ON DELETE CASCADE,
 contract_revision TEXT NOT NULL,
 occurrence_date TEXT NOT NULL,
 disposition TEXT NOT NULL CHECK(disposition IN ('reviewed','missed','waived')),
 reason TEXT NOT NULL,
 version TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,contract_id,occurrence_date)
);
CREATE INDEX commercial_occurrence_reviews_period ON commercial_occurrence_reviews(workspace_id,client_id,occurrence_date);
CREATE TABLE commercial_meter_worksheets(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 meter_reference TEXT NOT NULL,
 meter_key TEXT NOT NULL,
 unit TEXT NOT NULL,
 currency TEXT NOT NULL CHECK(currency IN ('RON','EUR','USD','GBP','CHF')),
 from_date TEXT NOT NULL,
 to_date TEXT NOT NULL,
 from_reference TEXT NOT NULL,
 to_reference TEXT NOT NULL,
 from_milli INTEGER NOT NULL CHECK(typeof(from_milli)='integer' AND from_milli>=0),
 to_milli INTEGER NOT NULL CHECK(typeof(to_milli)='integer' AND to_milli>=from_milli),
 rate_minor INTEGER NOT NULL CHECK(typeof(rate_minor)='integer' AND rate_minor>=0),
 usage_milli INTEGER NOT NULL CHECK(usage_milli=to_milli-from_milli),
 total_minor INTEGER NOT NULL CHECK(typeof(total_minor)='integer' AND total_minor>=0),
 version TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(to_date>from_date),
 UNIQUE(workspace_id,client_id,meter_key,from_date,to_date)
);
CREATE INDEX commercial_meter_worksheets_period ON commercial_meter_worksheets(workspace_id,client_id,meter_key,from_date,to_date);
