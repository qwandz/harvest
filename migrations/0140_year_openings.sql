-- The new year's opening balances, tied to the exact approved year-end dossier. Append-only.
CREATE TABLE year_openings(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 year TEXT NOT NULL CHECK(year GLOB '20[0-9][0-9]'),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 20),
 dossier_id TEXT NOT NULL REFERENCES work_annual_dossiers(id),
 dossier_hash TEXT NOT NULL CHECK(length(dossier_hash)=64),
 state TEXT NOT NULL CHECK(state IN ('matched','explained')),
 result TEXT NOT NULL CHECK(json_valid(result) AND length(result)<=400000),
 reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=250),
 actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,year,version),
 CHECK(state='matched' OR length(reason)>=5)
);
CREATE TRIGGER year_openings_guard BEFORE INSERT ON year_openings
 WHEN NOT EXISTS(SELECT 1 FROM work_annual_dossiers d WHERE d.id=NEW.dossier_id AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id AND d.year=NEW.year AND d.state='prepared' AND d.source_hash=NEW.dossier_hash
  AND d.version=(SELECT max(version) FROM work_annual_dossiers WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND year=NEW.year))
 BEGIN SELECT RAISE(ABORT,'year_opening_guard'); END;
CREATE TRIGGER year_openings_no_change BEFORE UPDATE ON year_openings BEGIN SELECT RAISE(ABORT,'year_opening_immutable'); END;
CREATE TRIGGER year_openings_no_delete BEFORE DELETE ON year_openings BEGIN SELECT RAISE(ABORT,'year_opening_immutable'); END;
