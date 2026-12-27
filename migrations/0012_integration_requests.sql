-- Support requests belong to their submitter. Contact and details are encrypted.
CREATE TABLE integration_requests (
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 request_key TEXT NOT NULL,
 software TEXT NOT NULL,
 encrypted TEXT NOT NULL,
 email_state TEXT NOT NULL DEFAULT 'pending' CHECK(email_state IN ('pending','sending','accepted','unknown')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,user_id,request_key)
);
CREATE INDEX integration_request_owner ON integration_requests(workspace_id,user_id,created_at DESC);
CREATE INDEX integration_request_day ON integration_requests(created_at);
