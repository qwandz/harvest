-- Accounting and tax depreciation sheet for one asset. Every change is a new version.
CREATE TABLE asset_books(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 asset_id TEXT NOT NULL REFERENCES work_assets(id),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 50),
 data TEXT NOT NULL CHECK(json_valid(data) AND length(data)<=16000),
 actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(asset_id,version)
);
CREATE INDEX asset_books_scope ON asset_books(workspace_id,client_id,asset_id,version);
CREATE TRIGGER asset_books_guard BEFORE INSERT ON asset_books
 WHEN NOT EXISTS(SELECT 1 FROM work_assets a WHERE a.id=NEW.asset_id AND a.workspace_id=NEW.workspace_id AND a.client_id=NEW.client_id)
  OR NEW.version<>(SELECT coalesce(max(version),0)+1 FROM asset_books WHERE asset_id=NEW.asset_id)
 BEGIN SELECT RAISE(ABORT,'asset_book_guard'); END;
CREATE TRIGGER asset_books_no_change BEFORE UPDATE ON asset_books BEGIN SELECT RAISE(ABORT,'asset_book_immutable'); END;
CREATE TRIGGER asset_books_no_delete BEFORE DELETE ON asset_books BEGIN SELECT RAISE(ABORT,'asset_book_immutable'); END;
