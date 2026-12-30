-- Header data repeated in every declaration of a firm. Entered once, reused each month.
CREATE TABLE declaration_identity(
 client_id TEXT PRIMARY KEY REFERENCES clients(id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 cui TEXT NOT NULL,
 details TEXT NOT NULL CHECK(json_valid(details) AND length(details)<=4000),
 actor TEXT NOT NULL REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
