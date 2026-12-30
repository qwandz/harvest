CREATE TABLE anaf_validation_reports (
 id TEXT PRIMARY KEY NOT NULL,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
 cui TEXT NOT NULL,
 sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 code TEXT NOT NULL,
 endpoint TEXT NOT NULL,
 checked_ms INTEGER NOT NULL,
 provider_status TEXT NOT NULL CHECK(provider_status IN ('ok','nok')),
 message_count INTEGER NOT NULL CHECK(message_count BETWEEN 0 AND 200),
 trace_id TEXT NOT NULL CHECK(length(trace_id)=32)
);
CREATE INDEX anaf_report_history ON anaf_validation_reports(workspace_id,client_id,document_id,cui,sha256,code,checked_ms DESC);
