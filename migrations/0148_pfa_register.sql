-- Single-entry register for sole traders. The regime and every category are human decisions, kept forever.
CREATE TABLE pfa_regimes(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 year INTEGER NOT NULL CHECK(year BETWEEN 2020 AND 2099),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 20),
 regime TEXT NOT NULL CHECK(regime IN ('real','norma')),
 vat INTEGER NOT NULL CHECK(vat IN (0,1)),
 actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(client_id,year,version)
);
CREATE TRIGGER pfa_regime_insert BEFORE INSERT ON pfa_regimes
 WHEN NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
  OR NOT EXISTS(SELECT 1 FROM client_profiles WHERE client_id=NEW.client_id AND workspace_id=NEW.workspace_id AND (legal_form IN ('pfa','ii','if') OR legal_form='professional' AND NEW.regime='real'))
  OR NEW.version<>(SELECT coalesce(max(version),0)+1 FROM pfa_regimes WHERE client_id=NEW.client_id AND year=NEW.year)
 BEGIN SELECT RAISE(ABORT,'pfa_guard'); END;
CREATE TRIGGER pfa_regime_no_update BEFORE UPDATE ON pfa_regimes BEGIN SELECT RAISE(ABORT,'pfa_guard'); END;
CREATE TRIGGER pfa_regime_no_delete BEFORE DELETE ON pfa_regimes BEGIN SELECT RAISE(ABORT,'pfa_guard'); END;
CREATE TABLE pfa_lines(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 line_key TEXT NOT NULL CHECK(length(line_key) BETWEEN 10 AND 90),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 50),
 category TEXT NOT NULL CHECK(category IN ('income','owner_in','loan_in','not_income','expense','limited','car','personal','asset','loan_out','not_deductible','transfer','separate')),
 vat_cents INTEGER NOT NULL DEFAULT 0 CHECK(typeof(vat_cents)='integer' AND vat_cents>=0),
 actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(client_id,line_key,version)
);
CREATE TRIGGER pfa_line_insert BEFORE INSERT ON pfa_lines
 WHEN NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
  OR NEW.version<>(SELECT coalesce(max(version),0)+1 FROM pfa_lines WHERE client_id=NEW.client_id AND line_key=NEW.line_key)
 BEGIN SELECT RAISE(ABORT,'pfa_guard'); END;
CREATE TRIGGER pfa_line_no_update BEFORE UPDATE ON pfa_lines BEGIN SELECT RAISE(ABORT,'pfa_guard'); END;
CREATE TRIGGER pfa_line_no_delete BEFORE DELETE ON pfa_lines BEGIN SELECT RAISE(ABORT,'pfa_guard'); END;
