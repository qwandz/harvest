-- Private single-order picking/packing snapshots and event-specific inspected returns.
-- Each event is exclusive to one RMA identity; revisions replace the cumulative observation, never sum revisions.
CREATE TABLE sales_warehouse_evidence(
 id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 50),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 mode TEXT NOT NULL CHECK(mode IN ('pickpack','rma')),
 order_id TEXT NOT NULL,
 order_revision TEXT NOT NULL,
 event_id TEXT,
 total_milli INTEGER NOT NULL CHECK(typeof(total_milli)='integer' AND total_milli BETWEEN 0 AND 999999999),
 data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object' AND length(data_json)<=4096),
 source_json TEXT NOT NULL CHECK(json_valid(source_json) AND json_type(source_json)='object' AND length(source_json)<=4096),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(id,revision),
 CHECK((mode='pickpack' AND event_id IS NULL) OR (mode='rma' AND event_id IS NOT NULL AND total_milli>0))
);
CREATE INDEX sales_warehouse_scope ON sales_warehouse_evidence(workspace_id,client_id,mode,id,revision);
CREATE UNIQUE INDEX sales_warehouse_one_pickpack ON sales_warehouse_evidence(workspace_id,client_id,order_id) WHERE mode='pickpack' AND revision=1;
CREATE UNIQUE INDEX sales_warehouse_one_rma ON sales_warehouse_evidence(workspace_id,client_id,event_id) WHERE mode='rma' AND revision=1;
CREATE TRIGGER sales_warehouse_evidence_guard BEFORE INSERT ON sales_warehouse_evidence
 WHEN NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR EXISTS(SELECT 1 FROM sales_warehouse_evidence r WHERE r.id=NEW.id AND (r.workspace_id<>NEW.workspace_id OR r.client_id<>NEW.client_id OR r.mode<>NEW.mode OR r.order_id<>NEW.order_id OR r.event_id IS NOT NEW.event_id))
 OR NEW.revision<>COALESCE((SELECT MAX(r.revision)+1 FROM sales_warehouse_evidence r WHERE r.id=NEW.id),1)
 OR NOT EXISTS(SELECT 1 FROM commercial_work_plans p WHERE p.id=NEW.order_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.mode='orders' AND COALESCE((SELECT e.id FROM commercial_work_events e WHERE e.plan_id=p.id ORDER BY e.ordinal DESC LIMIT 1),p.id)=NEW.order_revision
 AND ((NEW.mode='pickpack' AND NEW.total_milli<=p.quantity_milli AND NOT EXISTS(SELECT 1 FROM commercial_work_events e WHERE e.plan_id=p.id AND e.kind='archive')) OR (NEW.mode='rma' AND EXISTS(SELECT 1 FROM commercial_work_events e WHERE e.plan_id=p.id AND e.id=NEW.event_id AND e.kind='fulfill' AND e.quantity_milli>=NEW.total_milli AND NOT EXISTS(SELECT 1 FROM commercial_work_events z WHERE z.reversal_of=e.id)))))
 BEGIN SELECT RAISE(ABORT,'sales_warehouse_evidence_guard'); END;
CREATE TRIGGER sales_warehouse_immutable_update BEFORE UPDATE ON sales_warehouse_evidence
 BEGIN SELECT RAISE(ABORT,'sales_warehouse_evidence_immutable'); END;
CREATE TRIGGER sales_warehouse_immutable_delete BEFORE DELETE ON sales_warehouse_evidence
 WHEN EXISTS(SELECT 1 FROM clients c WHERE c.id=OLD.client_id AND c.workspace_id=OLD.workspace_id)
 BEGIN SELECT RAISE(ABORT,'sales_warehouse_evidence_immutable'); END;
