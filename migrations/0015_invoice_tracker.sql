-- Manual receivable/payable subledger from accountant-reviewed documents.
-- Integer cents only. Payment entries are immutable; corrections append a
-- linked full reversal, never silently delete or overwrite a payment.
CREATE TABLE invoice_tracking(
 document_id TEXT PRIMARY KEY REFERENCES documents(id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 direction TEXT NOT NULL CHECK(direction IN ('incoming','outgoing')),
 basis TEXT NOT NULL CHECK(basis IN ('total','payable')),
 amount_cents INTEGER NOT NULL CHECK(amount_cents>0 AND amount_cents<=999999999999),
 currency TEXT NOT NULL,
 due_date TEXT NOT NULL,
 source_hash TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX invoice_tracking_scope ON invoice_tracking(workspace_id,client_id,document_id);
CREATE TABLE invoice_tracking_payments(
 id TEXT PRIMARY KEY,
 document_id TEXT NOT NULL REFERENCES invoice_tracking(document_id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 amount_cents INTEGER NOT NULL CHECK(amount_cents<>0 AND abs(amount_cents)<=999999999999),
 currency TEXT NOT NULL,
 paid_on TEXT NOT NULL,
 reversed_payment_id TEXT UNIQUE REFERENCES invoice_tracking_payments(id),
 reason TEXT NOT NULL DEFAULT '',
 recorded_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((amount_cents>0 AND reversed_payment_id IS NULL) OR (amount_cents<0 AND reversed_payment_id IS NOT NULL))
);
CREATE INDEX invoice_payments_scope ON invoice_tracking_payments(workspace_id,client_id,document_id,id);
CREATE TRIGGER invoice_tracking_payment_guard BEFORE INSERT ON invoice_tracking_payments BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM invoice_tracking t WHERE t.document_id=NEW.document_id
   AND t.workspace_id=NEW.workspace_id AND t.client_id=NEW.client_id AND t.currency=NEW.currency)
   THEN RAISE(ABORT,'invoice_tracking_scope') END;
 SELECT CASE WHEN NEW.amount_cents>0 AND
   NEW.amount_cents+COALESCE((SELECT SUM(p.amount_cents) FROM invoice_tracking_payments p
    WHERE p.document_id=NEW.document_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id),0)>
   (SELECT t.amount_cents FROM invoice_tracking t WHERE t.document_id=NEW.document_id)
   THEN RAISE(ABORT,'invoice_tracking_overpaid') END;
 SELECT CASE WHEN NEW.amount_cents<0 AND NOT EXISTS(
   SELECT 1 FROM invoice_tracking_payments p WHERE p.id=NEW.reversed_payment_id
   AND p.document_id=NEW.document_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id
   AND p.currency=NEW.currency AND p.amount_cents=-NEW.amount_cents
   AND NOT EXISTS(SELECT 1 FROM invoice_tracking_payments r WHERE r.reversed_payment_id=p.id))
   THEN RAISE(ABORT,'invoice_tracking_reversed') END;
END;
CREATE TRIGGER invoice_tracking_payment_no_update BEFORE UPDATE ON invoice_tracking_payments BEGIN
 SELECT RAISE(ABORT,'invoice_tracking_immutable');
END;
CREATE TRIGGER invoice_tracking_payment_no_delete BEFORE DELETE ON invoice_tracking_payments BEGIN
 SELECT RAISE(ABORT,'invoice_tracking_immutable');
END;
CREATE TRIGGER invoice_tracking_update_guard BEFORE UPDATE ON invoice_tracking
 WHEN (OLD.direction<>NEW.direction OR OLD.amount_cents<>NEW.amount_cents OR OLD.currency<>NEW.currency OR OLD.basis<>NEW.basis OR OLD.source_hash<>NEW.source_hash)
 AND EXISTS(SELECT 1 FROM invoice_tracking_payments p WHERE p.document_id=OLD.document_id
 AND p.workspace_id=OLD.workspace_id AND p.client_id=OLD.client_id AND p.amount_cents>0
 AND NOT EXISTS(SELECT 1 FROM invoice_tracking_payments r WHERE r.reversed_payment_id=p.id))
 BEGIN SELECT RAISE(ABORT,'invoice_tracking_has_payments'); END;
