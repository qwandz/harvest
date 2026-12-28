-- Manual expected bank accounts and statement-only arithmetic controls.
CREATE TABLE bank_expected_accounts(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 account_key TEXT NOT NULL,
 currency TEXT NOT NULL CHECK(length(currency)=3),
 expected_from TEXT NOT NULL,
 expected_to TEXT,
 version INTEGER NOT NULL DEFAULT 1 CHECK(typeof(version)='integer' AND version>=1),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(expected_to IS NULL OR expected_to>=expected_from),
 UNIQUE(workspace_id,client_id,id),
 UNIQUE(workspace_id,client_id,account_key,currency)
);
CREATE TABLE bank_statement_controls(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL,
 client_id TEXT NOT NULL,
 statement_id TEXT NOT NULL,
 account_id TEXT NOT NULL,
 account_version INTEGER NOT NULL CHECK(typeof(account_version)='integer' AND account_version>=1),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64),
 opening_reference TEXT NOT NULL,
 source_reference TEXT NOT NULL,
 period_from TEXT NOT NULL,
 period_to TEXT NOT NULL,
 opening_cents INTEGER NOT NULL CHECK(typeof(opening_cents)='integer'),
 credit_cents INTEGER NOT NULL CHECK(typeof(credit_cents)='integer' AND credit_cents>=0),
 debit_cents INTEGER NOT NULL CHECK(typeof(debit_cents)='integer' AND debit_cents>=0),
 closing_cents INTEGER NOT NULL CHECK(typeof(closing_cents)='integer'),
 difference_cents INTEGER NOT NULL CHECK(typeof(difference_cents)='integer' AND difference_cents=opening_cents+credit_cents-debit_cents-closing_cents),
 version INTEGER NOT NULL DEFAULT 1 CHECK(typeof(version)='integer' AND version>=1),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(period_to>=period_from),
 UNIQUE(workspace_id,client_id,id),
 UNIQUE(workspace_id,client_id,statement_id),
 FOREIGN KEY(workspace_id,client_id,account_id) REFERENCES bank_expected_accounts(workspace_id,client_id,id) ON DELETE CASCADE
);
CREATE INDEX bank_statement_controls_account ON bank_statement_controls(workspace_id,client_id,account_id,period_from,period_to);
-- Statement id intentionally not FK: deleting an imported statement leaves control stale.
