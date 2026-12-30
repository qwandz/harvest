-- Dated facts are manual observations, not imported mandates.
CREATE TABLE tax_vector_events(
 id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),cui TEXT NOT NULL,attribute TEXT NOT NULL,
 seq INTEGER NOT NULL CHECK(seq>0),starts TEXT NOT NULL,ends TEXT,value TEXT NOT NULL,
 evidence TEXT NOT NULL,actor TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,cui,attribute,seq),
 CHECK(ends IS NULL OR ends>=starts)
);
CREATE INDEX tax_vector_timeline ON tax_vector_events(workspace_id,client_id,cui,attribute,starts DESC,seq DESC);
CREATE TRIGGER tax_vector_history_update BEFORE UPDATE ON tax_vector_events BEGIN SELECT RAISE(ABORT,'vector_immutable'); END;
CREATE TRIGGER tax_vector_history_delete BEFORE DELETE ON tax_vector_events BEGIN SELECT RAISE(ABORT,'vector_immutable'); END;
