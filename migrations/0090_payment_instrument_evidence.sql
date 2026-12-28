-- Private cheque/promissory-note observations only. No financial/legal operation.
CREATE TABLE payment_instrument_evidence(
 id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 50),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 type TEXT NOT NULL CHECK(type IN ('cheque','promissory_note')),
 direction TEXT NOT NULL CHECK(direction IN ('received','issued')),
 reference_key TEXT NOT NULL CHECK(length(reference_key) BETWEEN 1 AND 80),
 data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object' AND length(data_json)<=4096),
 source_document_id TEXT,
 source_hash TEXT CHECK(source_hash IS NULL OR length(source_hash)=64),
 source_stamp TEXT CHECK(source_stamp IS NULL OR json_valid(source_stamp)),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(id,revision),
 CHECK((source_document_id IS NULL AND source_hash IS NULL AND source_stamp IS NULL) OR (source_document_id IS NOT NULL AND source_hash IS NOT NULL AND source_stamp IS NOT NULL)),
 CHECK(json_extract(data_json,'$.type') IS type AND json_extract(data_json,'$.direction') IS direction AND json_extract(data_json,'$.reference') IS reference_key)
);
CREATE INDEX payment_instrument_scope ON payment_instrument_evidence(workspace_id,client_id,id,revision);
CREATE INDEX payment_instrument_identity ON payment_instrument_evidence(workspace_id,client_id,type,direction,reference_key,id);
CREATE TRIGGER payment_instrument_guard BEFORE INSERT ON payment_instrument_evidence
 WHEN NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR EXISTS(SELECT 1 FROM payment_instrument_evidence r WHERE r.id=NEW.id AND (r.workspace_id<>NEW.workspace_id OR r.client_id<>NEW.client_id OR r.type<>NEW.type OR r.direction<>NEW.direction OR r.reference_key<>NEW.reference_key))
 OR EXISTS(SELECT 1 FROM payment_instrument_evidence r WHERE r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.type=NEW.type AND r.direction=NEW.direction AND r.reference_key=NEW.reference_key AND r.id<>NEW.id)
 OR EXISTS(SELECT 1 FROM payment_instrument_evidence r WHERE r.id=NEW.id AND json_extract(r.data_json,'$.outcome')='closed_private')
 OR NEW.revision<>COALESCE((SELECT MAX(r.revision)+1 FROM payment_instrument_evidence r WHERE r.id=NEW.id),1)
 OR (NEW.revision=1 AND (SELECT COUNT(*) FROM payment_instrument_evidence r WHERE r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.revision=1)>=500)
 BEGIN SELECT RAISE(ABORT,'payment_instrument_guard'); END;
CREATE TRIGGER payment_instrument_no_update BEFORE UPDATE ON payment_instrument_evidence BEGIN SELECT RAISE(ABORT,'payment_instrument_immutable'); END;
CREATE TRIGGER payment_instrument_no_delete BEFORE DELETE ON payment_instrument_evidence BEGIN SELECT RAISE(ABORT,'payment_instrument_immutable'); END;
