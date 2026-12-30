CREATE TABLE daily_alert_preferences(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 owner TEXT NOT NULL REFERENCES users(id),revision TEXT NOT NULL,
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 lead_days INTEGER NOT NULL CHECK(lead_days BETWEEN 0 AND 30),
 substitute TEXT REFERENCES users(id),starts TEXT,ends TEXT,
 PRIMARY KEY(workspace_id,owner),
 CHECK((substitute IS NULL AND starts IS NULL AND ends IS NULL) OR
       (substitute IS NOT NULL AND starts IS NOT NULL AND ends IS NOT NULL AND starts<=ends))
);
