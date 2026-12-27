-- Tenant-scoped client/accountant conversations. The sequence is internal only:
-- timestamps may tie, so ordering and monotonic read pointers use the sequence.
CREATE TABLE client_messages(
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 author_id TEXT NOT NULL REFERENCES users(id),
 author_role TEXT NOT NULL CHECK(author_role IN ('accountant','client')),
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX client_messages_conversation ON client_messages(workspace_id,client_id,seq DESC);
CREATE INDEX client_messages_unread ON client_messages(workspace_id,client_id,author_role,seq);

CREATE TABLE client_message_reads(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 last_seen_seq INTEGER NOT NULL DEFAULT 0 CHECK(last_seen_seq>=0),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,client_id,user_id)
);
