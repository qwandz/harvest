ALTER TABLE anaf_transport_grants ADD COLUMN last_list_at TEXT;
ALTER TABLE anaf_transport_grants ADD COLUMN last_list_days INTEGER;
CREATE TABLE registry_observations(
 id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 cui TEXT NOT NULL,operation_date TEXT NOT NULL,checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 outcome TEXT NOT NULL CHECK(outcome IN ('found','not_found','unavailable')),
 vat INTEGER CHECK(vat IN (0,1)),inactive INTEGER CHECK(inactive IN (0,1)),actor TEXT NOT NULL REFERENCES users(id)
);
CREATE INDEX registry_observations_scope ON registry_observations(workspace_id,client_id,cui,checked_at DESC);
