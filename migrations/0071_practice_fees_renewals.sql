-- Private cabinet declarations, not accounting entries, invoices, or payment instructions.
CREATE TABLE practice_fee_charges (
 id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,client_id TEXT NOT NULL,period TEXT NOT NULL,
 label TEXT NOT NULL,reference TEXT NOT NULL,reference_key TEXT NOT NULL,
 currency TEXT NOT NULL CHECK(currency IN ('RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','HUF','DKK','BGN')),
 amount_minor INTEGER NOT NULL CHECK(amount_minor BETWEEN 1 AND 9999999999),
 charged_on TEXT NOT NULL,due_on TEXT NOT NULL CHECK(due_on>=charged_on),
 created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,reference_key)
);
CREATE INDEX practice_fee_scope ON practice_fee_charges(workspace_id,client_id,period,id);
CREATE TABLE practice_fee_events (
 id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,client_id TEXT NOT NULL,fee_id TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 100),previous_revision TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('receipt','reverse','void')),
 amount_minor INTEGER,receipt_on TEXT,reference TEXT,reference_key TEXT,reversal_of TEXT,
 note TEXT NOT NULL,created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(fee_id,ordinal),UNIQUE(reversal_of),
 CHECK((kind='receipt' AND amount_minor IS NOT NULL AND amount_minor BETWEEN 1 AND 9999999999 AND receipt_on IS NOT NULL AND reference_key IS NOT NULL AND reference IS NOT NULL AND reversal_of IS NULL)
 OR (kind='reverse' AND amount_minor IS NULL AND receipt_on IS NULL AND reference IS NULL AND reference_key IS NULL AND reversal_of IS NOT NULL)
 OR (kind='void' AND amount_minor IS NULL AND receipt_on IS NULL AND reference IS NULL AND reference_key IS NULL AND reversal_of IS NULL))
);
-- A receipt reference is consumed once per cabinet client even if later reversed.
CREATE UNIQUE INDEX practice_fee_receipt_reference ON practice_fee_events(workspace_id,client_id,reference_key) WHERE kind='receipt';
CREATE TRIGGER practice_fee_guard BEFORE INSERT ON practice_fee_events WHEN
 NOT EXISTS(SELECT 1 FROM practice_fee_charges f WHERE f.id=NEW.fee_id AND f.workspace_id=NEW.workspace_id AND f.client_id=NEW.client_id)
 OR NEW.ordinal<>coalesce((SELECT max(e.ordinal)+1 FROM practice_fee_events e WHERE e.fee_id=NEW.fee_id),1)
 OR NEW.previous_revision<>coalesce((SELECT e.id FROM practice_fee_events e WHERE e.fee_id=NEW.fee_id ORDER BY e.ordinal DESC LIMIT 1),NEW.fee_id)
 OR EXISTS(SELECT 1 FROM practice_fee_events e WHERE e.fee_id=NEW.fee_id AND e.kind='void')
 OR (NEW.kind='receipt' AND ((SELECT count(*) FROM practice_fee_events e WHERE e.fee_id=NEW.fee_id AND e.kind='receipt')>=49 OR NEW.receipt_on<(SELECT charged_on FROM practice_fee_charges WHERE id=NEW.fee_id)
 OR NEW.amount_minor+coalesce((SELECT sum(e.amount_minor) FROM practice_fee_events e WHERE e.fee_id=NEW.fee_id AND e.kind='receipt' AND NOT EXISTS(SELECT 1 FROM practice_fee_events r WHERE r.reversal_of=e.id)),0)>(SELECT amount_minor FROM practice_fee_charges WHERE id=NEW.fee_id)))
 OR (NEW.kind='reverse' AND NOT EXISTS(SELECT 1 FROM practice_fee_events e WHERE e.id=NEW.reversal_of AND e.fee_id=NEW.fee_id AND e.kind='receipt' AND e.workspace_id=NEW.workspace_id AND e.client_id=NEW.client_id AND NOT EXISTS(SELECT 1 FROM practice_fee_events r WHERE r.reversal_of=e.id)))
 OR (NEW.kind='void' AND EXISTS(SELECT 1 FROM practice_fee_events e WHERE e.fee_id=NEW.fee_id AND e.kind='receipt' AND NOT EXISTS(SELECT 1 FROM practice_fee_events r WHERE r.reversal_of=e.id)))
 BEGIN SELECT RAISE(ABORT,'practice_fee_guard'); END;
CREATE TRIGGER practice_fee_charge_limit BEFORE INSERT ON practice_fee_charges WHEN (SELECT count(*) FROM practice_fee_charges f WHERE f.workspace_id=NEW.workspace_id AND f.client_id=NEW.client_id)>=1000 BEGIN SELECT RAISE(ABORT,'practice_fee_limit'); END;
CREATE TRIGGER practice_fee_charge_u BEFORE UPDATE ON practice_fee_charges BEGIN SELECT RAISE(ABORT,'practice_fee_immutable'); END;
CREATE TRIGGER practice_fee_charge_d BEFORE DELETE ON practice_fee_charges BEGIN SELECT RAISE(ABORT,'practice_fee_immutable'); END;
CREATE TRIGGER practice_fee_event_u BEFORE UPDATE ON practice_fee_events BEGIN SELECT RAISE(ABORT,'practice_fee_immutable'); END;
CREATE TRIGGER practice_fee_event_d BEFORE DELETE ON practice_fee_events BEGIN SELECT RAISE(ABORT,'practice_fee_immutable'); END;

-- A private decision, never a new or edited contract, invoice, or signature.
CREATE TABLE practice_contract_renewals (
 id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,client_id TEXT NOT NULL,contract_id TEXT NOT NULL,
 source_revision TEXT NOT NULL,source_snapshot TEXT NOT NULL CHECK(json_valid(source_snapshot)),
 renewal_date TEXT NOT NULL,decision TEXT NOT NULL CHECK(decision IN ('review','continue','cancel')),
 reason TEXT NOT NULL,revision TEXT NOT NULL,version_no INTEGER NOT NULL DEFAULT 1 CHECK(version_no BETWEEN 1 AND 50),
 changed_by TEXT NOT NULL,changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,contract_id)
);
CREATE INDEX practice_renewal_scope ON practice_contract_renewals(workspace_id,client_id,contract_id);
CREATE TABLE practice_renewal_versions (
 renewal_id TEXT NOT NULL,workspace_id TEXT NOT NULL,client_id TEXT NOT NULL,version_no INTEGER NOT NULL,
 source_revision TEXT NOT NULL,source_snapshot TEXT NOT NULL,renewal_date TEXT NOT NULL,decision TEXT NOT NULL,
 reason TEXT NOT NULL,revision TEXT NOT NULL,changed_by TEXT NOT NULL,changed_at TEXT NOT NULL,
 PRIMARY KEY(renewal_id,version_no)
);
CREATE TRIGGER practice_renewal_guard_i BEFORE INSERT ON practice_contract_renewals WHEN NEW.version_no<>1 OR NOT EXISTS(SELECT 1 FROM commercial_contracts c WHERE c.id=NEW.contract_id AND c.workspace_id=NEW.workspace_id AND c.client_id=NEW.client_id AND c.revision=NEW.source_revision AND c.archived_at IS NULL) BEGIN SELECT RAISE(ABORT,'practice_renewal_guard'); END;
CREATE TRIGGER practice_renewal_guard_u BEFORE UPDATE ON practice_contract_renewals WHEN NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.contract_id<>OLD.contract_id OR NEW.version_no<>OLD.version_no+1 OR NEW.revision=OLD.revision OR NOT EXISTS(SELECT 1 FROM commercial_contracts c WHERE c.id=NEW.contract_id AND c.workspace_id=NEW.workspace_id AND c.client_id=NEW.client_id AND c.revision=NEW.source_revision AND c.archived_at IS NULL) BEGIN SELECT RAISE(ABORT,'practice_renewal_guard'); END;
CREATE TRIGGER practice_renewal_hist_i AFTER INSERT ON practice_contract_renewals BEGIN INSERT INTO practice_renewal_versions VALUES(NEW.id,NEW.workspace_id,NEW.client_id,NEW.version_no,NEW.source_revision,NEW.source_snapshot,NEW.renewal_date,NEW.decision,NEW.reason,NEW.revision,NEW.changed_by,NEW.changed_at); END;
CREATE TRIGGER practice_renewal_hist_u AFTER UPDATE ON practice_contract_renewals BEGIN INSERT INTO practice_renewal_versions VALUES(NEW.id,NEW.workspace_id,NEW.client_id,NEW.version_no,NEW.source_revision,NEW.source_snapshot,NEW.renewal_date,NEW.decision,NEW.reason,NEW.revision,NEW.changed_by,NEW.changed_at); END;
CREATE TRIGGER practice_renewal_d BEFORE DELETE ON practice_contract_renewals BEGIN SELECT RAISE(ABORT,'practice_renewal_immutable'); END;
CREATE TRIGGER practice_renewal_version_u BEFORE UPDATE ON practice_renewal_versions BEGIN SELECT RAISE(ABORT,'practice_renewal_immutable'); END;
CREATE TRIGGER practice_renewal_version_d BEFORE DELETE ON practice_renewal_versions BEGIN SELECT RAISE(ABORT,'practice_renewal_immutable'); END;
