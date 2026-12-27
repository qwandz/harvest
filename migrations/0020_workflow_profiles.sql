-- Immutable cabinet-specific profile versions. Archiving never changes workflow_tasks.
CREATE TABLE cabinet_workflow_profiles(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 label TEXT NOT NULL,
 tasks TEXT NOT NULL CHECK(json_valid(tasks) AND json_type(tasks)='array' AND json_array_length(tasks) BETWEEN 1 AND 12),
 previous_id TEXT REFERENCES cabinet_workflow_profiles(id),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 archived_at TEXT,
 archive_event TEXT
);
CREATE INDEX cabinet_profile_scope ON cabinet_workflow_profiles(workspace_id,archived_at,created_at);
