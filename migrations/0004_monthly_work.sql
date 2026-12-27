CREATE TABLE workflow_tasks(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 period TEXT NOT NULL,
 title TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '',
 kind TEXT CHECK(kind IN ('invoice','receipt','z','bank','other')),
 due_date TEXT,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','submitted','done','cancelled')),
 template_key TEXT,
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(client_id,period,template_key)
);
CREATE INDEX workflow_by_period ON workflow_tasks(workspace_id,period,client_id,status);
CREATE TABLE workflow_task_documents(
 task_id TEXT NOT NULL REFERENCES workflow_tasks(id),
 document_id TEXT NOT NULL REFERENCES documents(id),
 PRIMARY KEY(task_id,document_id)
);
