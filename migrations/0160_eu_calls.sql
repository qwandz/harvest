-- Open calls for firms, read once a day from the EU Funding & Tenders portal. Public data, no workspace content.
CREATE TABLE eu_calls(
 id TEXT PRIMARY KEY CHECK(length(id) BETWEEN 1 AND 12 AND id NOT GLOB '*[^0-9]*'),
 title TEXT NOT NULL,
 project TEXT NOT NULL DEFAULT '',
 announcement TEXT NOT NULL,
 closes TEXT NOT NULL,
 explained TEXT,
 seen_at INTEGER NOT NULL
);
CREATE INDEX eu_calls_closes ON eu_calls(closes);
CREATE TABLE platform_jobs_next(
 name TEXT PRIMARY KEY CHECK(name IN ('news','forms','eu-calls')),
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 started_at INTEGER NOT NULL DEFAULT 0,
 finished_at INTEGER,
 success_at INTEGER,
 outcome TEXT NOT NULL DEFAULT 'never' CHECK(outcome IN ('never','running','ok','partial','failed')),
 requests INTEGER NOT NULL DEFAULT 0,
 detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO platform_jobs_next SELECT name,enabled,started_at,finished_at,success_at,outcome,requests,detail FROM platform_jobs;
DROP TABLE platform_jobs;
ALTER TABLE platform_jobs_next RENAME TO platform_jobs;
INSERT INTO platform_jobs(name) VALUES('eu-calls');
