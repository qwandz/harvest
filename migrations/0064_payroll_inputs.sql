-- Private, pseudonymous manual payroll inputs. No identity, salary or legal status.
CREATE TABLE payroll_employees (
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 employee_ref TEXT NOT NULL,
 contract_start TEXT NOT NULL,
 contract_end TEXT,
 daily_minutes INTEGER NOT NULL CHECK(typeof(daily_minutes)='integer' AND daily_minutes BETWEEN 1 AND 1440),
 version INTEGER NOT NULL DEFAULT 1 CHECK(typeof(version)='integer' AND version>=1),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(contract_end IS NULL OR contract_end>=contract_start),
 UNIQUE(workspace_id,client_id,id),
 UNIQUE(workspace_id,client_id,employee_ref)
);
CREATE TABLE payroll_monthly_time (
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL,
 client_id TEXT NOT NULL,
 employee_id TEXT NOT NULL,
 employee_version INTEGER NOT NULL CHECK(typeof(employee_version)='integer' AND employee_version>=1),
 month TEXT NOT NULL CHECK(length(month)=7),
 worked_minutes INTEGER NOT NULL CHECK(typeof(worked_minutes)='integer' AND worked_minutes>=0),
 absence_minutes INTEGER NOT NULL CHECK(typeof(absence_minutes)='integer' AND absence_minutes>=0),
 version INTEGER NOT NULL DEFAULT 1 CHECK(typeof(version)='integer' AND version>=1),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(worked_minutes+absence_minutes<=44640),
 UNIQUE(workspace_id,client_id,id),
 UNIQUE(workspace_id,client_id,employee_id,month),
 FOREIGN KEY(workspace_id,client_id,employee_id) REFERENCES payroll_employees(workspace_id,client_id,id) ON DELETE CASCADE
);
CREATE INDEX payroll_monthly_time_month ON payroll_monthly_time(workspace_id,client_id,month,id);
