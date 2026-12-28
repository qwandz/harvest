-- Private daily retail tender observations, not fiscal POS or bank settlements.
CREATE TABLE retail_tender_reviews(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL,
 document_id TEXT NOT NULL,
 source_identity TEXT NOT NULL,
 day TEXT NOT NULL CHECK(length(day)=10 AND date(day,'+0 days')=day),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=4096),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version BETWEEN 1 AND 100),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','reviewed','cancelled')),
 reason TEXT,
 created_by TEXT NOT NULL,
 changed_by TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,document_id),
 UNIQUE(workspace_id,client_id,source_identity)
);
CREATE INDEX retail_tender_day ON retail_tender_reviews(workspace_id,client_id,day,created_at DESC,id);
CREATE TABLE retail_tender_versions(
 review_id TEXT NOT NULL REFERENCES retail_tender_reviews(id),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 100),
 source_hash TEXT NOT NULL,
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=4096),
 state TEXT NOT NULL CHECK(state IN ('pending','reviewed','cancelled')),
 reason TEXT,
 changed_by TEXT NOT NULL,
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(review_id,version)
);
CREATE TRIGGER retail_tender_review_insert_guard BEFORE INSERT ON retail_tender_reviews
 WHEN NEW.version<>1 OR NEW.state<>'pending'
 BEGIN SELECT RAISE(ABORT,'Retail tender initial revision invalid'); END;
CREATE TRIGGER retail_tender_review_update_guard BEFORE UPDATE ON retail_tender_reviews
 WHEN OLD.state='cancelled' OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id
 OR NEW.document_id<>OLD.document_id OR NEW.source_identity<>OLD.source_identity OR NEW.day<>OLD.day
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1
 BEGIN SELECT RAISE(ABORT,'Retail tender revision or identity invalid'); END;
CREATE TRIGGER retail_tender_review_insert AFTER INSERT ON retail_tender_reviews
 BEGIN INSERT INTO retail_tender_versions(review_id,version,source_hash,snapshot,state,reason,changed_by)
 VALUES(NEW.id,NEW.version,NEW.source_hash,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by); END;
CREATE TRIGGER retail_tender_review_update AFTER UPDATE ON retail_tender_reviews
 BEGIN INSERT INTO retail_tender_versions(review_id,version,source_hash,snapshot,state,reason,changed_by)
 VALUES(NEW.id,NEW.version,NEW.source_hash,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by); END;
CREATE TRIGGER retail_tender_versions_update BEFORE UPDATE ON retail_tender_versions
 BEGIN SELECT RAISE(ABORT,'Retail tender versions are immutable'); END;
CREATE TRIGGER retail_tender_versions_delete BEFORE DELETE ON retail_tender_versions
 BEGIN SELECT RAISE(ABORT,'Retail tender versions are immutable'); END;
