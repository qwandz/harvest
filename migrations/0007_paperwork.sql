ALTER TABLE documents ADD COLUMN intake_period TEXT CHECK(intake_period IS NULL OR intake_period GLOB '20[0-9][0-9]-[0-1][0-9]');
CREATE INDEX documents_intake ON documents(workspace_id,client_id,intake_period,kind,status);
CREATE TABLE monthly_packets(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 period TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','submitted')),
 submitted_at TEXT, submitted_by TEXT REFERENCES users(id), note TEXT NOT NULL DEFAULT '',
 PRIMARY KEY(workspace_id,client_id,period)
);
-- Only confirmed daily Z records with a verified serial and report number get a new uniqueness key.
CREATE UNIQUE INDEX approved_z_unique ON documents(client_id,duplicate_key) WHERE duplicate_key LIKE 'Z|%' AND kind='z' AND status IN ('approved','exported');
