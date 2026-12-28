-- Private client-scoped replenishment review; never a purchasing or stock ledger.
CREATE TABLE stock_replenishment (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 revision TEXT NOT NULL CHECK(length(revision)=36),
 stock_revision TEXT NOT NULL CHECK(length(stock_revision) IN (0,36)),
 product_count INTEGER NOT NULL CHECK(product_count BETWEEN 0 AND 100),
 location_count INTEGER NOT NULL CHECK(location_count BETWEEN 0 AND 20),
 state TEXT NOT NULL CHECK(state IN ('draft','reviewed')),
 lines_json TEXT NOT NULL CHECK(length(lines_json)<=32000 AND json_valid(lines_json) AND json_type(lines_json)='array' AND json_array_length(lines_json)<=100),
 updated_by TEXT NOT NULL REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,client_id)
);
