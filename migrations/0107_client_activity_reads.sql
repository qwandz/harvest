-- Per-accountant acknowledgement of a client-uploaded document notification.
-- Acknowledgement only affects display; never changes document review status.
CREATE TABLE client_activity_document_reads (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
 seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,user_id,document_id)
);
CREATE INDEX client_activity_messages ON client_messages(workspace_id,author_role,created_at DESC,seq DESC);
CREATE INDEX client_activity_documents ON documents(workspace_id,source,created_at DESC,id);
CREATE INDEX client_activity_unreviewed ON documents(workspace_id,source,status,created_at DESC,id);
