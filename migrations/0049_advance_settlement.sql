-- Private working advance settlement, never bank/cashbook, payroll or ledger.
CREATE TABLE advance_settlements (
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 holder TEXT NOT NULL CHECK(length(holder) BETWEEN 1 AND 120),
 reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 100),reference_key TEXT NOT NULL CHECK(length(reference_key) BETWEEN 1 AND 200),
 issued_on TEXT NOT NULL CHECK(issued_on GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(issued_on,'+0 days') IS issued_on),
 amount_text TEXT NOT NULL CHECK(length(amount_text) BETWEEN 1 AND 13),
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor BETWEEN 1 AND 999999999999),
 currency TEXT NOT NULL CHECK(currency IN ('RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN')),
 created_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,reference_key)
);
CREATE INDEX advance_settlement_scope ON advance_settlements(workspace_id,client_id,issued_on,id);
CREATE TABLE advance_settlement_entries (
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 advance_id TEXT NOT NULL REFERENCES advance_settlements(id),ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 200),
 kind TEXT NOT NULL CHECK(kind IN ('expense','return')),
 reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 100),reference_key TEXT NOT NULL CHECK(length(reference_key) BETWEEN 1 AND 200),
 entry_date TEXT NOT NULL CHECK(entry_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(entry_date,'+0 days') IS entry_date),
 amount_text TEXT NOT NULL CHECK(length(amount_text) BETWEEN 1 AND 13),
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor BETWEEN -999999999999 AND 999999999999 AND amount_minor<>0),
 reversal_of TEXT UNIQUE REFERENCES advance_settlement_entries(id),reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((reversal_of IS NULL AND amount_minor>0 AND reason='') OR (reversal_of IS NOT NULL AND amount_minor<0 AND length(trim(reason))>0)),
 UNIQUE(advance_id,ordinal)
);
CREATE INDEX advance_entry_refs ON advance_settlement_entries(workspace_id,client_id,reference_key,reversal_of);
CREATE INDEX advance_entry_scope ON advance_settlement_entries(advance_id,ordinal);
CREATE TRIGGER advance_settlement_insert BEFORE INSERT ON advance_settlements WHEN
 NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR (SELECT count(*) FROM advance_settlements WHERE workspace_id=NEW.workspace_id)>=1000
BEGIN SELECT RAISE(ABORT,'advance_settlement_guard'); END;
CREATE TRIGGER advance_entry_insert BEFORE INSERT ON advance_settlement_entries WHEN
 NOT EXISTS(SELECT 1 FROM advance_settlements a WHERE a.id=NEW.advance_id AND a.workspace_id=NEW.workspace_id AND a.client_id=NEW.client_id AND a.issued_on<=NEW.entry_date)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR NEW.ordinal<>coalesce((SELECT max(ordinal) FROM advance_settlement_entries WHERE advance_id=NEW.advance_id),0)+1
 OR (SELECT count(*) FROM advance_settlement_entries WHERE advance_id=NEW.advance_id AND reversal_of IS NULL)>=CASE WHEN NEW.reversal_of IS NULL THEN 100 ELSE 101 END
 OR coalesce((SELECT sum(amount_minor) FROM advance_settlement_entries WHERE advance_id=NEW.advance_id),0)+NEW.amount_minor NOT BETWEEN 0 AND (SELECT amount_minor FROM advance_settlements WHERE id=NEW.advance_id)
 OR (NEW.reversal_of IS NULL AND EXISTS(SELECT 1 FROM advance_settlement_entries e WHERE e.workspace_id=NEW.workspace_id AND e.client_id=NEW.client_id AND e.reference_key=NEW.reference_key AND e.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM advance_settlement_entries r WHERE r.reversal_of=e.id)))
 OR (NEW.reversal_of IS NOT NULL AND NOT EXISTS(SELECT 1 FROM advance_settlement_entries e WHERE e.id=NEW.reversal_of AND e.workspace_id=NEW.workspace_id AND e.client_id=NEW.client_id AND e.advance_id=NEW.advance_id AND e.reversal_of IS NULL AND e.kind=NEW.kind AND e.reference=NEW.reference AND e.reference_key=NEW.reference_key AND e.amount_text=NEW.amount_text AND e.amount_minor=-NEW.amount_minor AND e.entry_date<=NEW.entry_date))
BEGIN SELECT RAISE(ABORT,'advance_settlement_guard'); END;
CREATE TRIGGER advance_settlement_no_update BEFORE UPDATE ON advance_settlements BEGIN SELECT RAISE(ABORT,'advance_settlement_immutable'); END;
CREATE TRIGGER advance_settlement_no_delete BEFORE DELETE ON advance_settlements BEGIN SELECT RAISE(ABORT,'advance_settlement_immutable'); END;
CREATE TRIGGER advance_entry_no_update BEFORE UPDATE ON advance_settlement_entries BEGIN SELECT RAISE(ABORT,'advance_settlement_immutable'); END;
CREATE TRIGGER advance_entry_no_delete BEFORE DELETE ON advance_settlement_entries BEGIN SELECT RAISE(ABORT,'advance_settlement_immutable'); END;
