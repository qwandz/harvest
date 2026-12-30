-- Optional nightly e-Factura import, off until the owner turns it on.
CREATE TABLE anaf_auto_sync(
 workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 frequency TEXT NOT NULL DEFAULT 'daily' CHECK(frequency IN ('daily','weekly')),
 budget INTEGER NOT NULL DEFAULT 200 CHECK(budget BETWEEN 20 AND 1000),
 state TEXT NOT NULL DEFAULT 'ready' CHECK(state IN ('ready','reauthorize')),
 owner_id TEXT NOT NULL REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE anaf_auto_runs(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 started_at INTEGER NOT NULL,
 outcome TEXT NOT NULL CHECK(outcome IN ('running','complete','partial','failed')),
 requests INTEGER NOT NULL DEFAULT 1,
 imported INTEGER NOT NULL DEFAULT 0,
 message TEXT NOT NULL DEFAULT ''
);
CREATE INDEX anaf_auto_runs_firm ON anaf_auto_runs(workspace_id,client_id,started_at DESC);
