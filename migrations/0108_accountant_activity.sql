-- Personal, per-day history derives from the existing audit log.
CREATE INDEX IF NOT EXISTS audit_workspace_actor_time ON audit(workspace_id,user_id,created_at DESC);
