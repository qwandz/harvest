CREATE TABLE practice_fee_work(
 fee_id TEXT PRIMARY KEY NOT NULL REFERENCES practice_fee_charges(id),
 contract_id TEXT NOT NULL, contract_revision TEXT NOT NULL, contract_title TEXT NOT NULL,
 basis TEXT NOT NULL CHECK(basis IN ('subscription','extra')),
 task_id TEXT, task_title TEXT, seconds INTEGER, approval TEXT,
 CHECK((basis='subscription' AND task_id IS NULL AND seconds IS NULL AND approval IS NULL)
 OR (basis='extra' AND task_id IS NOT NULL AND seconds>=0 AND length(trim(approval)) BETWEEN 1 AND 160))
);
CREATE INDEX fee_work_contract ON practice_fee_work(contract_id,basis);
CREATE INDEX fee_work_task ON practice_fee_work(task_id);
CREATE TRIGGER fee_work_guard BEFORE INSERT ON practice_fee_work
WHEN NOT EXISTS(
 SELECT 1 FROM practice_fee_charges f JOIN commercial_contracts c
 ON c.id=NEW.contract_id AND c.workspace_id=f.workspace_id AND c.client_id=f.client_id
 WHERE f.id=NEW.fee_id AND c.archived_at IS NULL AND c.revision=NEW.contract_revision AND c.title=NEW.contract_title
 AND (c.start_date IS NULL OR substr(c.start_date,1,7)<=f.period)
 AND (c.end_date IS NULL OR substr(c.end_date,1,7)>=f.period)
 AND (NEW.basis='subscription' OR (
  NEW.approval IS NOT NULL AND NEW.seconds IS NOT NULL AND
  EXISTS(SELECT 1 FROM workflow_tasks t WHERE t.workspace_id=f.workspace_id AND t.client_id=f.client_id
   AND t.id=NEW.task_id AND t.period=f.period AND t.status='done' AND t.title=NEW.task_title)
  AND NEW.seconds=(SELECT coalesce(sum(s.effective_seconds),0) FROM owner_task_timer_sessions s
   WHERE s.task_id=NEW.task_id AND s.owner_id=f.created_by AND s.workspace_id=f.workspace_id
   AND s.client_id=f.client_id AND s.task_period=f.period AND s.state IN ('stopped','corrected'))
  AND NOT EXISTS(SELECT 1 FROM owner_task_timer_sessions s WHERE s.task_id=NEW.task_id AND s.workspace_id=f.workspace_id
   AND s.client_id=f.client_id AND s.owner_id=f.created_by AND s.state IN ('active','needs_review'))
 ))
 AND NOT EXISTS(SELECT 1 FROM practice_fee_work prior JOIN practice_fee_charges old ON old.id=prior.fee_id
  WHERE old.workspace_id=f.workspace_id AND old.client_id=f.client_id AND
   ((NEW.basis='subscription' AND prior.basis='subscription' AND prior.contract_id=NEW.contract_id AND old.period=f.period)
    OR (NEW.basis='extra' AND prior.task_id=NEW.task_id))
   AND NOT EXISTS(SELECT 1 FROM practice_fee_events e WHERE e.fee_id=old.id AND e.kind='void'))
)
BEGIN SELECT RAISE(ABORT,'practice_fee_guard'); END;
CREATE TRIGGER fee_work_u BEFORE UPDATE ON practice_fee_work BEGIN SELECT RAISE(ABORT,'practice_fee_immutable'); END;
CREATE TRIGGER fee_work_d BEFORE DELETE ON practice_fee_work BEGIN SELECT RAISE(ABORT,'practice_fee_immutable'); END;
