-- Every fiscal rule version with its legal source. Versions are withdrawn, never edited or deleted.
CREATE TABLE fiscal_rule_versions(
 id TEXT PRIMARY KEY,
 rule TEXT NOT NULL CHECK(rule IN ('vat','payroll')),
 act TEXT NOT NULL CHECK(length(act) BETWEEN 3 AND 160),
 article TEXT NOT NULL CHECK(length(article) BETWEEN 1 AND 160),
 source_url TEXT NOT NULL,
 published TEXT,
 effective TEXT NOT NULL,
 first_period TEXT NOT NULL CHECK(length(first_period)=7),
 last_period TEXT NOT NULL CHECK(length(last_period)=7 AND last_period>=first_period),
 approved_by TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 withdrawn_at TEXT,withdrawn_by TEXT,reason TEXT,
 CHECK((withdrawn_at IS NULL)=(reason IS NULL))
);
INSERT INTO fiscal_rule_versions(id,rule,act,article,source_url,published,effective,first_period,last_period) VALUES
 ('RO-VAT-2025-08-01-2026-12-29-v1','vat','Codul fiscal, cotele din Legea 141/2025','art. 291 alin. (1), (2), (4)-(6)','https://static.anaf.ro/static/10/Anaf/legislatie/L_141_2025.pdf',NULL,'2025-08-01','2025-08','2026-12'),
 ('RO-PAYROLL-SECONDARY-2026-v1','payroll','Codul fiscal, ediția ANAF actualizată prin Legea 204/2026','art. 78, 138, 139, 156, 157, 220^3, 220^4','https://static.anaf.ro/static/10/Anaf/legislatie/Cod_fiscal_norme_2023.htm',NULL,'2026-01-01','2026-01','2026-11');
CREATE TRIGGER fiscal_rule_versions_keep BEFORE DELETE ON fiscal_rule_versions BEGIN SELECT RAISE(ABORT,'rule_version_kept'); END;
CREATE TRIGGER fiscal_rule_versions_fixed BEFORE UPDATE ON fiscal_rule_versions
WHEN OLD.withdrawn_at IS NOT NULL OR NEW.withdrawn_at IS NULL OR (NEW.id,NEW.rule,NEW.act,NEW.article,NEW.source_url,NEW.published,NEW.effective,NEW.first_period,NEW.last_period,NEW.approved_by) IS NOT (OLD.id,OLD.rule,OLD.act,OLD.article,OLD.source_url,OLD.published,OLD.effective,OLD.first_period,OLD.last_period,OLD.approved_by)
BEGIN SELECT RAISE(ABORT,'rule_version_fixed'); END;
