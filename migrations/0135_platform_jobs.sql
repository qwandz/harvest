-- Scheduled platform work: one attempt a day each, visible and stoppable.
CREATE TABLE platform_jobs(
 name TEXT PRIMARY KEY CHECK(name IN ('news','forms')),
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 started_at INTEGER NOT NULL DEFAULT 0,
 finished_at INTEGER,
 success_at INTEGER,
 outcome TEXT NOT NULL DEFAULT 'never' CHECK(outcome IN ('never','running','ok','partial','failed')),
 requests INTEGER NOT NULL DEFAULT 0,
 detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO platform_jobs(name) VALUES('news'),('forms');
-- Public ANAF pages and files behind the indexed form versions.
CREATE TABLE anaf_form_watch(
 url TEXT PRIMARY KEY,
 code TEXT NOT NULL,
 label TEXT NOT NULL,
 reviewed TEXT NOT NULL,
 observed TEXT NOT NULL,
 changed_at TEXT,
 checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
