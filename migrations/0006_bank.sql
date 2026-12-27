CREATE TABLE bank_statements(
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 user_id TEXT NOT NULL REFERENCES users(id), account TEXT NOT NULL, name TEXT NOT NULL, format TEXT NOT NULL CHECK(format IN ('csv','camt')),
 signature TEXT NOT NULL, source TEXT NOT NULL, rows TEXT NOT NULL, row_count INTEGER NOT NULL, date_from TEXT NOT NULL,date_to TEXT NOT NULL,
 credit INTEGER NOT NULL,debit INTEGER NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(client_id,account,signature)
);
CREATE INDEX bank_statements_client ON bank_statements(workspace_id,client_id,created_at);
CREATE TABLE bank_links(statement_id TEXT NOT NULL REFERENCES bank_statements(id) ON DELETE CASCADE, row_index INTEGER NOT NULL, document_id TEXT NOT NULL UNIQUE REFERENCES documents(id), user_id TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(statement_id,row_index));
