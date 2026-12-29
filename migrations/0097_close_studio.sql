-- Private work-draft month seal and calendar-year evidence dossier.
-- Does not post a journal, generate statutory reports or prevent fiscal actions.
CREATE TABLE work_month_seals(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 period TEXT NOT NULL CHECK(period GLOB '20[0-9][0-9]-[0-9][0-9]' AND date(period||'-01','+0 days') IS period||'-01'),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 20),
 state TEXT NOT NULL CHECK(state IN ('sealed','reopened')),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64 AND source_hash NOT GLOB '*[^0-9a-f]*'),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='array' AND length(snapshot)<=400000),
 report TEXT NOT NULL CHECK(json_valid(report) AND json_type(report)='object' AND length(report)<=102400),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 250),
 actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,period,version)
);
CREATE INDEX work_month_seals_latest ON work_month_seals(workspace_id,client_id,period,version DESC);
CREATE TRIGGER work_month_seals_guard BEFORE INSERT ON work_month_seals
 WHEN NOT EXISTS(SELECT 1 FROM clients c JOIN users u ON u.workspace_id=c.workspace_id WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id AND u.id=NEW.actor AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR NEW.version<>coalesce((SELECT max(version)+1 FROM work_month_seals WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND period=NEW.period),1)
 OR NEW.state IS NOT (CASE WHEN (SELECT state FROM work_month_seals WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND period=NEW.period ORDER BY version DESC LIMIT 1)='sealed' THEN 'reopened' ELSE 'sealed' END)
 OR (NEW.state='reopened' AND NOT EXISTS(SELECT 1 FROM work_month_seals p WHERE p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.period=NEW.period AND p.version=NEW.version-1 AND p.source_hash=NEW.source_hash AND p.snapshot=NEW.snapshot AND p.report=NEW.report))
 OR (NEW.state='sealed' AND NEW.version>=20)
 OR (NEW.state='sealed' AND (SELECT count(*) FROM work_month_seals WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=480)
 BEGIN SELECT RAISE(ABORT,'close_seal_guard'); END;
CREATE TRIGGER work_month_seals_no_change BEFORE UPDATE ON work_month_seals BEGIN SELECT RAISE(ABORT,'close_seal_immutable'); END;
CREATE TRIGGER work_month_seals_no_delete BEFORE DELETE ON work_month_seals BEGIN SELECT RAISE(ABORT,'close_seal_immutable'); END;
-- DB-level protections cover every code path editing, moving or archiving draft rows.
CREATE TRIGGER journal_drafts_closed_insert BEFORE INSERT ON journal_drafts
 WHEN (SELECT state FROM work_month_seals WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND period=substr(NEW.entry_date,1,7) ORDER BY version DESC LIMIT 1)='sealed'
 BEGIN SELECT RAISE(ABORT,'journal_work_month_sealed'); END;
CREATE TRIGGER journal_drafts_closed_update BEFORE UPDATE ON journal_drafts
 WHEN (SELECT state FROM work_month_seals WHERE workspace_id=OLD.workspace_id AND client_id=OLD.client_id AND period=substr(OLD.entry_date,1,7) ORDER BY version DESC LIMIT 1)='sealed'
 OR (SELECT state FROM work_month_seals WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND period=substr(NEW.entry_date,1,7) ORDER BY version DESC LIMIT 1)='sealed'
 BEGIN SELECT RAISE(ABORT,'journal_work_month_sealed'); END;
CREATE TABLE work_annual_dossiers(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 year TEXT NOT NULL CHECK(year GLOB '20[0-9][0-9]'),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 20),
 state TEXT NOT NULL CHECK(state IN ('draft','prepared')),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64 AND source_hash NOT GLOB '*[^0-9a-f]*'),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object' AND length(snapshot)<=102400),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 250),
 actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,year,version)
);
CREATE INDEX work_annual_dossiers_latest ON work_annual_dossiers(workspace_id,client_id,year,version DESC);
CREATE TRIGGER work_annual_dossier_guard BEFORE INSERT ON work_annual_dossiers
 WHEN NOT EXISTS(SELECT 1 FROM clients c JOIN users u ON u.workspace_id=c.workspace_id WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id AND u.id=NEW.actor AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR NEW.version<>coalesce((SELECT max(version)+1 FROM work_annual_dossiers WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND year=NEW.year),1)
 OR (SELECT count(*) FROM work_annual_dossiers WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=240
 BEGIN SELECT RAISE(ABORT,'close_annual_guard'); END;
CREATE TRIGGER work_annual_dossiers_no_change BEFORE UPDATE ON work_annual_dossiers BEGIN SELECT RAISE(ABORT,'close_annual_immutable'); END;
CREATE TRIGGER work_annual_dossiers_no_delete BEFORE DELETE ON work_annual_dossiers BEGIN SELECT RAISE(ABORT,'close_annual_immutable'); END;
