-- Which program holds the official books of each firm, from which month. Every decision stays in history.
CREATE TABLE firm_books(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 50),
 system TEXT NOT NULL CHECK(system IN ('saga_c','saga_web','ciel','winmentor','other')),
 label TEXT NOT NULL DEFAULT '' CHECK(length(label)<=60 AND (system<>'other' OR length(label)>=2)),
 since TEXT NOT NULL CHECK(since GLOB '20[0-9][0-9]-[01][0-9]' AND substr(since,6,2) BETWEEN '01' AND '12'),
 actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(client_id,version)
);
CREATE TRIGGER firm_books_insert BEFORE INSERT ON firm_books
 WHEN NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
  OR NEW.version<>(SELECT coalesce(max(version),0)+1 FROM firm_books WHERE client_id=NEW.client_id)
 BEGIN SELECT RAISE(ABORT,'firm_books_guard'); END;
CREATE TRIGGER firm_books_no_update BEFORE UPDATE ON firm_books BEGIN SELECT RAISE(ABORT,'firm_books_guard'); END;
CREATE TRIGGER firm_books_no_delete BEFORE DELETE ON firm_books BEGIN SELECT RAISE(ABORT,'firm_books_guard'); END;
