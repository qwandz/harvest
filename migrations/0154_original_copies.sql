-- One row for every stored original that has a second copy. Rows whose record is gone wait 30 days before the copy is removed.
CREATE TABLE original_copies(
 object_key TEXT PRIMARY KEY, workspace_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('copied','missing')), size INTEGER NOT NULL DEFAULT 0,
 copied_at INTEGER NOT NULL, checked_at INTEGER NOT NULL, orphan_since INTEGER
);
CREATE INDEX original_copies_checked ON original_copies(checked_at);
CREATE INDEX original_copies_workspace ON original_copies(workspace_id,state);
