-- Private import snapshots and review append log, never posting or settlement.
CREATE TABLE channel_settlement_statements(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('courier','marketplace')),
 channel TEXT NOT NULL CHECK(length(channel) BETWEEN 1 AND 80),
 reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 120),
 currency TEXT NOT NULL CHECK(currency IN ('RON','EUR','USD','GBP','CHF','PLN','CZK','SEK','NOK','DKK','CAD','AUD','NZD')),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64),
 content_hash TEXT NOT NULL CHECK(length(content_hash)=64),
 raw_hash TEXT NOT NULL CHECK(length(raw_hash)=64),
 row_count INTEGER NOT NULL CHECK(row_count BETWEEN 1 AND 100),
 rows_json TEXT NOT NULL CHECK(json_valid(rows_json) AND json_array_length(rows_json)=row_count),
 totals_json TEXT NOT NULL CHECK(json_valid(totals_json)),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,id),
 UNIQUE(workspace_id,client_id,kind,channel,reference),
 UNIQUE(workspace_id,client_id,kind,channel,content_hash)
);
CREATE INDEX channel_settlement_list ON channel_settlement_statements(workspace_id,client_id,created_at,id);
CREATE TABLE channel_settlement_events(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL,
 client_id TEXT NOT NULL,
 statement_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100),
 kind TEXT NOT NULL CHECK(kind IN ('comparison','review')),
 decision TEXT CHECK(decision IN ('investigate','request_evidence','reviewed')),
 note TEXT NOT NULL CHECK(length(note)<=400),
 comparison_json TEXT CHECK(comparison_json IS NULL OR json_valid(comparison_json)),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((kind='comparison' AND comparison_json IS NOT NULL AND decision IS NULL AND note='') OR (kind='review' AND comparison_json IS NULL AND decision IS NOT NULL AND length(note)>0)),
 UNIQUE(workspace_id,client_id,statement_id,revision),
 FOREIGN KEY(workspace_id,client_id,statement_id) REFERENCES channel_settlement_statements(workspace_id,client_id,id) ON DELETE CASCADE
);
CREATE INDEX channel_settlement_event_kind ON channel_settlement_events(workspace_id,client_id,statement_id,kind,revision);
CREATE TRIGGER channel_settlement_source_immutable BEFORE UPDATE ON channel_settlement_statements
 BEGIN SELECT RAISE(ABORT,'channel_settlement_immutable'); END;
CREATE TRIGGER channel_settlement_events_immutable BEFORE UPDATE ON channel_settlement_events
 BEGIN SELECT RAISE(ABORT,'channel_settlement_immutable'); END;
