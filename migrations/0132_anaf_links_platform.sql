-- A single active, one-time ANAF authorization link per cabinet. Tokens and
-- state are stored only as SHA-256; no certificate or provider data is kept.
CREATE TABLE anaf_authorization_links(
 workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id),
 created_by TEXT NOT NULL REFERENCES users(id),
 app_revision TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE,
 expires INTEGER NOT NULL,
 state_hash TEXT UNIQUE,
 state_expires INTEGER,
 browser_hash TEXT,
 stage TEXT NOT NULL DEFAULT 'ready' CHECK(stage IN ('ready','started','failed','authorized')),
 reason TEXT,
 provider_error TEXT,
 http_status INTEGER,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Real-service access requested by a public cabinet and decided by the operator.
CREATE TABLE workspace_access_requests(
 workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id),
 requested_by TEXT NOT NULL REFERENCES users(id),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','declined')),
 requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decided_by TEXT REFERENCES users(id),
 decided_at TEXT
);
-- Unexpected failures keep a support code, never request contents or messages.
CREATE TABLE runtime_errors(
 code TEXT PRIMARY KEY,
 workspace_id TEXT,
 method TEXT NOT NULL,
 route TEXT NOT NULL,
 kind TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX runtime_error_time ON runtime_errors(created_at);
-- Daily counters for metered resources; amounts only, no content.
CREATE TABLE usage_daily(
 day TEXT NOT NULL,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 metric TEXT NOT NULL CHECK(metric IN ('stored_bytes','uploads','downloads','anaf_calls','connector_calls')),
 amount INTEGER NOT NULL CHECK(amount>=0),
 PRIMARY KEY(day,workspace_id,metric)
);
CREATE TABLE platform_limits(
 metric TEXT PRIMARY KEY CHECK(metric IN ('stored_bytes','uploads','downloads','anaf_calls','connector_calls')),
 monthly_limit INTEGER NOT NULL CHECK(monthly_limit>0),
 updated_by TEXT NOT NULL REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
