CREATE TABLE z_devices (
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 serial TEXT NOT NULL,
 driver TEXT NOT NULL,
 first_day TEXT NOT NULL,
 last_day TEXT,
 revision TEXT NOT NULL UNIQUE,
 updated_by TEXT NOT NULL REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(last_day IS NULL OR first_day<=last_day),
 UNIQUE(workspace_id,client_id,serial,first_day)
);
CREATE TABLE z_device_days (
 id INTEGER PRIMARY KEY,
 device_id TEXT NOT NULL REFERENCES z_devices(id),
 day TEXT NOT NULL,
 classification TEXT NOT NULL CHECK(classification IN ('inactive','review')),
 reason TEXT NOT NULL,
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX z_device_days_lookup ON z_device_days(device_id,day,id DESC);
