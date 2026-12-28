-- Private review is evidence of manual assessment, never a bank link or posting.
CREATE TABLE bank_row_exception_reviews(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL,
 client_id TEXT NOT NULL,
 statement_id TEXT NOT NULL,
 account_id TEXT NOT NULL,
 row_index INTEGER NOT NULL CHECK(typeof(row_index)='integer' AND row_index BETWEEN 0 AND 499),
 version INTEGER NOT NULL CHECK(typeof(version)='integer' AND version>=1),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64),
 row_date TEXT NOT NULL,
 row_cents INTEGER NOT NULL CHECK(typeof(row_cents)='integer' AND row_cents<>0),
 disposition TEXT NOT NULL CHECK(disposition IN ('investigate','request_document','manual_other','reviewed')),
 note TEXT NOT NULL CHECK(length(note)<=300),
 reviewed_by TEXT NOT NULL REFERENCES users(id),
 reviewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,statement_id,row_index,version),
 FOREIGN KEY(workspace_id,client_id,account_id) REFERENCES bank_expected_accounts(workspace_id,client_id,id)
);
CREATE INDEX bank_exception_review_latest ON bank_row_exception_reviews(workspace_id,client_id,statement_id,row_index,version DESC);
CREATE TRIGGER bank_exception_review_no_update BEFORE UPDATE ON bank_row_exception_reviews BEGIN SELECT RAISE(ABORT,'bank_exception_review_immutable'); END;
CREATE TRIGGER bank_exception_review_no_delete BEFORE DELETE ON bank_row_exception_reviews BEGIN SELECT RAISE(ABORT,'bank_exception_review_immutable'); END;
