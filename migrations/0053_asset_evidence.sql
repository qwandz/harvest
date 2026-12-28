-- Private asset observations. Independent event stream; no asset mutation or accounting posting.
CREATE TABLE asset_evidence_events (
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL,
 client_id TEXT NOT NULL,
 asset_id TEXT NOT NULL REFERENCES work_assets(id),
 mode TEXT NOT NULL CHECK(mode IN ('custody','vehicle')),
 ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 500),
 observed_on TEXT NOT NULL,
 from_location TEXT,
 from_custody TEXT,
 to_location TEXT,
 to_custody TEXT,
 start_km INTEGER,
 end_km INTEGER,
 liters_milli INTEGER,
 reference TEXT NOT NULL,
 document_id TEXT,
 reversal_of TEXT REFERENCES asset_evidence_events(id),
 reason TEXT,
 created_by TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(asset_id,mode,ordinal),
 UNIQUE(reversal_of),
 CHECK ((mode='custody' AND from_location IS NOT NULL AND from_custody IS NOT NULL AND to_location IS NOT NULL AND to_custody IS NOT NULL AND start_km IS NULL AND end_km IS NULL AND liters_milli IS NULL)
 OR (mode='vehicle' AND from_location IS NULL AND from_custody IS NULL AND to_location IS NULL AND to_custody IS NULL AND start_km BETWEEN 0 AND 9999999 AND end_km BETWEEN start_km AND 9999999 AND (liters_milli IS NULL OR liters_milli BETWEEN 0 AND 999999999))),
 CHECK ((reversal_of IS NULL AND reason IS NULL) OR (reversal_of IS NOT NULL AND reason IS NOT NULL))
);
CREATE INDEX asset_evidence_scope ON asset_evidence_events(workspace_id,client_id,asset_id,mode,ordinal);
CREATE TRIGGER asset_evidence_no_update BEFORE UPDATE ON asset_evidence_events BEGIN SELECT RAISE(ABORT,'asset_evidence_immutable'); END;
CREATE TRIGGER asset_evidence_no_delete BEFORE DELETE ON asset_evidence_events BEGIN SELECT RAISE(ABORT,'asset_evidence_immutable'); END;
