-- Private reconciliation only: no payroll calculation, statutory balance or medical evidence.
CREATE TABLE payroll_absence_evidence (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, client_id TEXT NOT NULL,
 employee_id TEXT NOT NULL, month TEXT NOT NULL CHECK(length(month)=7),
 employee_version INTEGER NOT NULL CHECK(employee_version>0),
 time_id TEXT NOT NULL, time_version INTEGER NOT NULL CHECK(time_version>0),
 leave_minutes INTEGER NOT NULL CHECK(leave_minutes BETWEEN 0 AND 44640),
 other_minutes INTEGER NOT NULL CHECK(other_minutes BETWEEN 0 AND 44640),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_by TEXT NOT NULL REFERENCES users(id),
 UNIQUE(workspace_id,client_id,employee_id,month),
 FOREIGN KEY(workspace_id,client_id,employee_id) REFERENCES payroll_employees(workspace_id,client_id,id),
 FOREIGN KEY(workspace_id,client_id,time_id) REFERENCES payroll_monthly_time(workspace_id,client_id,id)
);
CREATE TRIGGER payroll_absence_evidence_identity BEFORE UPDATE ON payroll_absence_evidence
 WHEN NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.employee_id<>OLD.employee_id OR NEW.month<>OLD.month OR NEW.version<>OLD.version+1
 BEGIN SELECT RAISE(ABORT,'payroll_evidence_identity'); END;
CREATE TRIGGER payroll_absence_evidence_keep BEFORE DELETE ON payroll_absence_evidence
 BEGIN SELECT RAISE(ABORT,'payroll_evidence_immutable'); END;

CREATE TABLE payroll_handoff_snapshots (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 month TEXT NOT NULL CHECK(length(month)=7), source_hash TEXT NOT NULL CHECK(length(source_hash)=64),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot)), exception_count INTEGER NOT NULL CHECK(exception_count>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, created_by TEXT NOT NULL REFERENCES users(id),
 signed_at TEXT, signed_by TEXT REFERENCES users(id),
 CHECK((signed_at IS NULL AND signed_by IS NULL) OR (signed_at IS NOT NULL AND signed_by IS NOT NULL AND exception_count=0)),
 UNIQUE(workspace_id,client_id,month,source_hash)
);
CREATE INDEX payroll_handoff_list ON payroll_handoff_snapshots(workspace_id,client_id,month,created_at DESC,id);
CREATE TRIGGER payroll_handoff_only_sign BEFORE UPDATE ON payroll_handoff_snapshots
 WHEN OLD.signed_at IS NOT NULL OR NEW.signed_at IS NULL OR NEW.signed_by IS NULL OR
 NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.month<>OLD.month OR
 NEW.source_hash<>OLD.source_hash OR NEW.snapshot<>OLD.snapshot OR NEW.exception_count<>OLD.exception_count OR NEW.created_at<>OLD.created_at OR NEW.created_by<>OLD.created_by
 BEGIN SELECT RAISE(ABORT,'payroll_handoff_immutable'); END;
CREATE TRIGGER payroll_handoff_keep BEFORE DELETE ON payroll_handoff_snapshots
 BEGIN SELECT RAISE(ABORT,'payroll_handoff_immutable'); END;
