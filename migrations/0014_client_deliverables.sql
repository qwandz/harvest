-- Accountant-entered, explicitly confirmed fiscal reminders. No tax computation or payments.
CREATE TABLE hub_obligations(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 period TEXT NOT NULL,
 title TEXT NOT NULL,
 category TEXT NOT NULL,
 due_date TEXT NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents>0 AND amount_cents<=999999999999),
 state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','paid','withdrawn')),
 reference TEXT NOT NULL DEFAULT '',
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 confirmed_at TEXT,
 acknowledged_at TEXT,
 acknowledged_by TEXT REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX hub_obligations_by_period ON hub_obligations(workspace_id,client_id,period,state,due_date);
-- Explicitly published PDF reports retained privately, even after access is revoked.
CREATE TABLE hub_reports(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 period TEXT NOT NULL,
 title TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('balanta','jurnal','declaratie','recipisa','situatie','altul')),
 name TEXT NOT NULL,
 object_key TEXT NOT NULL UNIQUE,
 sha256 TEXT NOT NULL,
 size_bytes INTEGER NOT NULL CHECK(size_bytes>0 AND size_bytes<=10000000),
 state TEXT NOT NULL DEFAULT 'published' CHECK(state IN ('published','revoked')),
 published_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 revoked_at TEXT
);
CREATE INDEX hub_reports_by_period ON hub_reports(workspace_id,client_id,period,state,created_at);
CREATE UNIQUE INDEX hub_reports_published_duplicate ON hub_reports(workspace_id,client_id,period,kind,sha256) WHERE state='published';
