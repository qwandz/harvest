-- Cabinet-wide chronological declaration views. Read-only queries, no data changes.
CREATE INDEX declaration_queue_scope ON declaration_work(workspace_id,work_month,due_date,id);
