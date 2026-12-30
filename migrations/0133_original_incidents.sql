-- A document row whose original cannot be read is an incident, not evidence.
CREATE TABLE original_incidents(
 document_id TEXT NOT NULL,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 kind TEXT NOT NULL CHECK(kind IN ('missing','size','altered')),
 name TEXT NOT NULL,
 period TEXT,
 detected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 resolved_at TEXT,
 resolved_by TEXT REFERENCES users(id),
 resolution TEXT CHECK(resolution IS NULL OR resolution IN ('found','restored')),
 PRIMARY KEY(document_id)
);
CREATE INDEX original_incidents_open ON original_incidents(workspace_id,client_id) WHERE resolved_at IS NULL;
CREATE TABLE original_checks(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 checked INTEGER NOT NULL,
 missing INTEGER NOT NULL,
 complete INTEGER NOT NULL CHECK(complete IN (0,1)),
 checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(client_id)
);
-- The month cannot be sealed on rows without originals.
CREATE TRIGGER month_seal_needs_originals BEFORE INSERT ON work_month_seals WHEN NEW.state='sealed' AND EXISTS(
 SELECT 1 FROM original_incidents i JOIN documents d ON d.id=i.document_id AND d.client_id=i.client_id
 WHERE i.workspace_id=NEW.workspace_id AND i.client_id=NEW.client_id AND i.resolved_at IS NULL AND (i.period=NEW.period OR i.period IS NULL))
BEGIN SELECT RAISE(ABORT,'original_incident_open'); END;
-- Closing a client's portal account keeps the accounting evidence and removes the person's sign-in data.
CREATE TABLE closed_portal_accounts(
 user_id TEXT PRIMARY KEY REFERENCES users(id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 closed_by TEXT NOT NULL REFERENCES users(id),
 closed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
