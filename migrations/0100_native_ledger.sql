-- Fictional RON pilot only. Immutable chart/opening and append-only event rows.
CREATE TABLE native_ledgers (
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 config TEXT NOT NULL CHECK(json_valid(config) AND json_type(config)='object' AND length(cast(config AS BLOB))<=600000),
 initial_revision TEXT NOT NULL UNIQUE,created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(workspace_id,client_id)
);
CREATE TABLE native_ledger_events (
 ledger_id TEXT NOT NULL REFERENCES native_ledgers(id),seq INTEGER NOT NULL CHECK(typeof(seq)='integer' AND seq BETWEEN 1 AND 500),
 event_id TEXT NOT NULL,event_json TEXT NOT NULL CHECK(json_valid(event_json) AND json_type(event_json)='object' AND length(cast(event_json AS BLOB))<=16384),
 previous_revision TEXT NOT NULL,revision TEXT NOT NULL UNIQUE,actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(ledger_id,seq),UNIQUE(ledger_id,event_id),UNIQUE(ledger_id,previous_revision)
);
CREATE TRIGGER native_ledger_insert_guard BEFORE INSERT ON native_ledgers WHEN
 NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR json_extract(NEW.config,'$.ledger_id') IS NOT NEW.id OR json_extract(NEW.config,'$.firm_id') IS NOT NEW.client_id
 OR json_type(NEW.config,'$.opening_confirmed') IS NOT 'true'
 BEGIN SELECT RAISE(ABORT,'native_ledger_guard'); END;
CREATE TRIGGER native_ledger_event_guard BEFORE INSERT ON native_ledger_events WHEN
 NOT EXISTS(SELECT 1 FROM native_ledgers l JOIN users u ON u.workspace_id=l.workspace_id WHERE l.id=NEW.ledger_id AND u.id=NEW.actor AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR json_extract(NEW.event_json,'$.id') IS NOT NEW.event_id
 OR NEW.seq IS NOT (SELECT coalesce(max(seq),0)+1 FROM native_ledger_events WHERE ledger_id=NEW.ledger_id)
 OR NEW.previous_revision IS NOT (SELECT coalesce((SELECT e.revision FROM native_ledger_events e WHERE e.ledger_id=l.id ORDER BY seq DESC LIMIT 1),l.initial_revision) FROM native_ledgers l WHERE l.id=NEW.ledger_id)
 OR NEW.revision=NEW.previous_revision
 BEGIN SELECT RAISE(ABORT,'native_ledger_guard'); END;
CREATE TRIGGER native_ledger_no_update BEFORE UPDATE ON native_ledgers BEGIN SELECT RAISE(ABORT,'native_ledger_immutable'); END;
CREATE TRIGGER native_ledger_no_delete BEFORE DELETE ON native_ledgers BEGIN SELECT RAISE(ABORT,'native_ledger_immutable'); END;
CREATE TRIGGER native_ledger_event_no_update BEFORE UPDATE ON native_ledger_events BEGIN SELECT RAISE(ABORT,'native_ledger_immutable'); END;
CREATE TRIGGER native_ledger_event_no_delete BEFORE DELETE ON native_ledger_events BEGIN SELECT RAISE(ABORT,'native_ledger_immutable'); END;
