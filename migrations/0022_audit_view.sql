-- Read-only viewer access paths; preserve every existing audit record.
CREATE INDEX audit_workspace_tail ON audit(workspace_id);
CREATE INDEX audit_workspace_time ON audit(workspace_id,created_at DESC);
CREATE INDEX audit_workspace_action_time ON audit(workspace_id,action,created_at DESC);
