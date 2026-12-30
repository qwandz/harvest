-- Preserve a rolling result per firm, date window and ANAF registration.
CREATE TABLE anaf_sync_reports(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 days INTEGER NOT NULL CHECK(days BETWEEN 1 AND 366),
 revision TEXT NOT NULL,
 report TEXT NOT NULL CHECK(json_valid(report)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,client_id,days)
);
CREATE TABLE saga_import_attempts(
 export_id TEXT PRIMARY KEY REFERENCES exports(id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 actor TEXT NOT NULL REFERENCES users(id),
 started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 http_status INTEGER,
 retry_at INTEGER
);
CREATE INDEX saga_attempt_wait ON saga_import_attempts(workspace_id,retry_at);
