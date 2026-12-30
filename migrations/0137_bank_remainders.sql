-- Explains the part of a transaction that belongs to no invoice. No accounting entry is made.
CREATE TABLE bank_remainders(
 id TEXT PRIMARY KEY,
 statement_id TEXT NOT NULL REFERENCES bank_statements(id) ON DELETE RESTRICT,
 row_index INTEGER NOT NULL CHECK(row_index>=0),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 kind TEXT NOT NULL CHECK(kind IN ('advance','refund','fx','fee')),
 amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>0),
 note TEXT NOT NULL CHECK(length(note) BETWEEN 3 AND 300),
 user_id TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(statement_id,row_index)
);
CREATE TRIGGER bank_remainder_guard BEFORE INSERT ON bank_remainders
WHEN NOT EXISTS(SELECT 1 FROM bank_statements s WHERE s.id=NEW.statement_id AND s.workspace_id=NEW.workspace_id AND NEW.row_index<s.row_count
  AND NEW.amount_cents=abs(json_extract(s.rows,'$['||NEW.row_index||'].cents'))-coalesce((SELECT sum(amount_cents) FROM bank_allocations a WHERE a.statement_id=s.id AND a.row_index=NEW.row_index),0))
 OR EXISTS(SELECT 1 FROM bank_links l WHERE l.statement_id=NEW.statement_id AND l.row_index=NEW.row_index)
BEGIN SELECT RAISE(ABORT,'bank_allocation_rest'); END;
CREATE TRIGGER bank_remainder_blocks_allocation BEFORE INSERT ON bank_allocations
WHEN EXISTS(SELECT 1 FROM bank_remainders r WHERE r.statement_id=NEW.statement_id AND r.row_index=NEW.row_index)
BEGIN SELECT RAISE(ABORT,'bank_allocation_rest'); END;
CREATE TRIGGER bank_remainder_blocks_removal BEFORE DELETE ON bank_allocations
WHEN EXISTS(SELECT 1 FROM bank_remainders r WHERE r.statement_id=OLD.statement_id AND r.row_index=OLD.row_index)
BEGIN SELECT RAISE(ABORT,'bank_allocation_rest'); END;
CREATE TRIGGER bank_remainder_blocks_link BEFORE INSERT ON bank_links
WHEN EXISTS(SELECT 1 FROM bank_remainders r WHERE r.statement_id=NEW.statement_id AND r.row_index=NEW.row_index)
BEGIN SELECT RAISE(ABORT,'bank_allocation_legacy_conflict'); END;
CREATE TRIGGER bank_remainder_keeps_statement BEFORE DELETE ON bank_statements
WHEN EXISTS(SELECT 1 FROM bank_remainders r WHERE r.statement_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'bank_allocation_legacy_conflict'); END;
