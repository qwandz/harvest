ALTER TABLE saft_validation_evidence ADD COLUMN report_version TEXT;
ALTER TABLE saft_validation_evidence ADD COLUMN issue_location TEXT;
CREATE TRIGGER saft_report_scope BEFORE INSERT ON saft_validation_evidence
WHEN NEW.report_version IS NULL OR NEW.report_version<>NEW.validator_version
 OR (NEW.reported_status<>'no_errors_reported' AND length(trim(coalesce(NEW.issue_location,'')))=0)
BEGIN SELECT RAISE(ABORT,'saft_validation_guard'); END;
