-- Historical identifiers and fingerprints, not copies of document contents.
CREATE TABLE close_inventories(
 seal_id TEXT PRIMARY KEY NOT NULL REFERENCES work_month_seals(id),
 approved_by TEXT NOT NULL,
 originals INTEGER NOT NULL CHECK(originals>=0)
);
CREATE TABLE close_originals(
 seal_id TEXT NOT NULL REFERENCES close_inventories(seal_id),
 original_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL,
 kind TEXT NOT NULL,
 status TEXT NOT NULL,
 modified TEXT,
 PRIMARY KEY(seal_id,original_id)
);
CREATE TRIGGER close_capture AFTER INSERT ON work_month_seals WHEN NEW.state='sealed'
BEGIN
 INSERT INTO close_inventories(seal_id,approved_by,originals)
 SELECT NEW.id,(SELECT name FROM users WHERE id=NEW.actor AND workspace_id=NEW.workspace_id),count(*)
 FROM documents WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND intake_period=NEW.period;
 INSERT INTO close_originals(seal_id,original_id,fingerprint,kind,status,modified)
 SELECT NEW.id,id,sha256,kind,status,updated_at FROM documents
 WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND intake_period=NEW.period;
END;
CREATE TRIGGER close_originals_update BEFORE UPDATE ON close_originals
BEGIN SELECT RAISE(ABORT,'close_original_immutable'); END;
CREATE TRIGGER close_originals_delete BEFORE DELETE ON close_originals
BEGIN SELECT RAISE(ABORT,'close_original_immutable'); END;
CREATE TRIGGER close_inventories_update BEFORE UPDATE ON close_inventories
BEGIN SELECT RAISE(ABORT,'close_original_immutable'); END;
CREATE TRIGGER close_inventories_delete BEFORE DELETE ON close_inventories
BEGIN SELECT RAISE(ABORT,'close_original_immutable'); END;
