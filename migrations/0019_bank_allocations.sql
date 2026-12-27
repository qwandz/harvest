-- An allocation is an audited reconciliation annotation only; no payment
-- records, bank transfer or accounting entry. Existing bank_links remain.
-- Per-document revision enables cheap stale detection without reading large
-- invoice JSON for every bank row. Exported vs approved is still eligible.
ALTER TABLE documents ADD COLUMN bank_revision TEXT NOT NULL DEFAULT '';
CREATE TRIGGER documents_bank_revision AFTER UPDATE OF data,status ON documents
 WHEN OLD.data<>NEW.data OR (OLD.status IN ('approved','exported'))<>(NEW.status IN ('approved','exported'))
 BEGIN UPDATE documents SET bank_revision=lower(hex(randomblob(16))) WHERE id=NEW.id; END;
CREATE TABLE bank_allocations(
 id TEXT PRIMARY KEY,
 statement_id TEXT NOT NULL REFERENCES bank_statements(id) ON DELETE RESTRICT,
 row_index INTEGER NOT NULL CHECK(row_index>=0),
 document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 direction TEXT NOT NULL CHECK(direction IN ('incoming','outgoing')),
 row_cents INTEGER NOT NULL CHECK(typeof(row_cents)='integer' AND row_cents<>0 AND abs(row_cents)<=100000000000),
 amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>0 AND amount_cents<=100000000000),
 invoice_cents INTEGER NOT NULL CHECK(typeof(invoice_cents)='integer' AND invoice_cents>0 AND invoice_cents<=999999999999),
 basis TEXT NOT NULL CHECK(basis IN ('total','payable')),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64),
 source_revision TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(statement_id,row_index,document_id)
);
CREATE INDEX bank_allocations_doc ON bank_allocations(document_id);
CREATE INDEX bank_allocations_scope ON bank_allocations(workspace_id,client_id,statement_id,row_index);
CREATE TRIGGER bank_allocations_guard BEFORE INSERT ON bank_allocations BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM bank_statements s JOIN documents d ON d.id=NEW.document_id AND d.workspace_id=s.workspace_id AND d.client_id=s.client_id
  JOIN users u ON u.id=NEW.user_id AND u.workspace_id=s.workspace_id AND u.role='accountant'
  WHERE s.id=NEW.statement_id AND s.workspace_id=NEW.workspace_id AND s.client_id=NEW.client_id
  AND d.bank_revision=NEW.source_revision AND d.kind='invoice' AND d.status IN ('approved','exported') AND json_valid(d.data)
  AND json_extract(d.data,'$.currency')='RON' AND NEW.row_index<s.row_count
  AND json_extract(s.rows,'$['||NEW.row_index||'].cents')=NEW.row_cents
  AND ((NEW.row_cents>0 AND NEW.direction='incoming') OR (NEW.row_cents<0 AND NEW.direction='outgoing'))
 ) THEN RAISE(ABORT,'bank_allocation_source') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM bank_links WHERE (statement_id=NEW.statement_id AND row_index=NEW.row_index) OR document_id=NEW.document_id)
 THEN RAISE(ABORT,'bank_allocation_legacy_conflict') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM bank_allocations a WHERE a.document_id=NEW.document_id AND (a.source_hash<>NEW.source_hash OR a.source_revision<>NEW.source_revision OR a.invoice_cents<>NEW.invoice_cents OR a.basis<>NEW.basis OR a.direction<>NEW.direction))
 THEN RAISE(ABORT,'bank_allocation_stale') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM bank_allocations a JOIN documents d ON d.id=a.document_id WHERE a.statement_id=NEW.statement_id AND a.row_index=NEW.row_index AND (d.bank_revision<>a.source_revision OR d.kind<>'invoice' OR d.status NOT IN ('approved','exported') OR a.row_cents<>NEW.row_cents)) THEN RAISE(ABORT,'bank_allocation_stale') END;
 SELECT CASE WHEN NEW.amount_cents+coalesce((SELECT sum(amount_cents) FROM bank_allocations WHERE statement_id=NEW.statement_id AND row_index=NEW.row_index),0)>abs(NEW.row_cents)
 OR NEW.amount_cents+coalesce((SELECT sum(amount_cents) FROM bank_allocations WHERE document_id=NEW.document_id),0)>NEW.invoice_cents
 THEN RAISE(ABORT,'bank_allocation_cap') END;
 SELECT CASE WHEN (SELECT count(*) FROM bank_allocations WHERE statement_id=NEW.statement_id AND row_index=NEW.row_index)>=20 OR
 (SELECT count(*) FROM bank_allocations WHERE document_id=NEW.document_id)>=50 OR (SELECT count(*) FROM bank_allocations WHERE statement_id=NEW.statement_id)>=1000 THEN RAISE(ABORT,'bank_allocation_cap') END;
END;
CREATE TRIGGER bank_allocations_immutable BEFORE UPDATE ON bank_allocations BEGIN SELECT RAISE(ABORT,'bank_allocation_immutable'); END;
CREATE TRIGGER bank_links_no_allocations BEFORE INSERT ON bank_links WHEN EXISTS(
 SELECT 1 FROM bank_allocations WHERE (statement_id=NEW.statement_id AND row_index=NEW.row_index) OR document_id=NEW.document_id
) BEGIN SELECT RAISE(ABORT,'bank_allocation_legacy_conflict'); END;
CREATE TRIGGER bank_links_update_no_allocations BEFORE UPDATE ON bank_links WHEN EXISTS(
 SELECT 1 FROM bank_allocations WHERE (statement_id=NEW.statement_id AND row_index=NEW.row_index) OR document_id=NEW.document_id
) BEGIN SELECT RAISE(ABORT,'bank_allocation_legacy_conflict'); END;
CREATE TRIGGER bank_statement_no_allocations BEFORE DELETE ON bank_statements WHEN EXISTS(
 SELECT 1 FROM bank_allocations WHERE statement_id=OLD.id
) BEGIN SELECT RAISE(ABORT,'bank_allocation_legacy_conflict'); END;
CREATE TRIGGER bank_allocated_invoice_guard BEFORE UPDATE OF data,status ON documents WHEN (OLD.data<>NEW.data OR (OLD.status IN ('approved','exported'))<>(NEW.status IN ('approved','exported'))) AND EXISTS(SELECT 1 FROM bank_allocations WHERE document_id=OLD.id) BEGIN SELECT RAISE(ABORT,'bank_allocation_stale'); END;
