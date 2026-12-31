import {validPeriod,validDueDate} from './workflow.js';
import {documentDataValid} from './document-integrity.js';
import {replacedSQL} from './document-corrections.js';
export const CLIENT_CHECKLIST_LIMITS=Object.freeze({requests:100,documents:200,links:10});
export const CLIENT_EVIDENCE_LABELS={received:'Primit · în verificare',verified:'Verificat de contabil',correction:'Corectură solicitată',unavailable:'Date indisponibile'};
export function requestEvidence(status,counts){
 if(counts.correction>0)return 'correction';
 if(counts.unavailable>0)return 'unavailable';
 if(status==='done')return 'closed';
 if(!counts.total)return 'waiting';
 if(counts.verified===counts.total)return 'verified';
 return 'received';
}
// Papers for a month are collected in the next one: what is still owed must not vanish when the month changes.
export async function otherMonthsOwed(h,env,u,client,period){
 const rows=await h.all(env,`SELECT period,count(*) AS n FROM (
 SELECT t.period AS period FROM workflow_tasks t WHERE t.workspace_id=?1 AND t.client_id=?2 AND t.kind IS NOT NULL AND t.status='open' AND NOT EXISTS(SELECT 1 FROM workflow_task_documents td WHERE td.task_id=t.id)
 UNION ALL
 SELECT coalesce(d.intake_period,CASE WHEN json_valid(d.data) THEN substr(json_extract(d.data,'$.date'),1,7) END) FROM documents d WHERE d.workspace_id=?1 AND d.client_id=?2 AND d.status='rejected' AND d.client_correction IS NOT NULL AND NOT ${replacedSQL('d')}
 ) WHERE period IS NOT NULL AND period<>?3 GROUP BY period ORDER BY period DESC LIMIT 12`,u.workspace_id,client,period);
 return rows.filter(r=>validPeriod(r.period)).slice(0,3).map(r=>({period:r.period,count:r.n}));
}
export async function handleClientChecklist(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/client/checklist')return null;
 if(u.role!=='client'||!u.client_id)throw h.err(403,'Doar clientul poate consulta lista proprie.');
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,period=q.get('period'),filter=q.get('evidence')||'total',page=q.get('page')||'0';
 const conditions={total:'1',verified:"evidence='verified'",received:"evidence='received'",attention:"evidence IN ('correction','unavailable')"};
 h.ok([...q.keys()].every(k=>['period','evidence','page'].includes(k)&&q.getAll(k).length===1)&&Object.hasOwn(conditions,filter)&&/^(0|[1-9][0-9]{0,4})$/.test(page)&&validPeriod(period),'Alege o lună validă.');
 const c=await h.checkClient(env,u,u.client_id),lim=CLIENT_CHECKLIST_LIMITS;
 // One SQL snapshot. No internal tasks, free-text notes, OCR text, amounts,
 // account mappings, credentials, or data from other clients are returned.
 // Legacy fallback matches monthly dossier grouping; invalid JSON cannot
 // accidentally choose a month. Unassigned counts are disclosed separately.
 const row=await h.first(env,`WITH scoped AS(
 SELECT d.id,d.kind,substr(d.name,1,240) AS name,d.status,d.created_at,d.intake_period,
 CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'$.date')='text' THEN substr(json_extract(d.data,'$.date'),1,7) END END AS legacy_month,
 CASE WHEN d.status='rejected' THEN 'correction' WHEN ${documentDataValid('d')}=0 THEN 'unavailable' WHEN d.status IN ('approved','exported') THEN 'verified' ELSE 'received' END AS evidence,
 CASE WHEN d.status='rejected' THEN substr(d.client_correction,1,1000) END AS correction_message
 FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND NOT ${replacedSQL('d')}
 ), month_docs AS (SELECT * FROM scoped WHERE intake_period=? OR (intake_period IS NULL AND legacy_month=?)),
 explicit AS (SELECT id,kind,period,substr(title,1,160) AS title,status,due_date FROM workflow_tasks WHERE workspace_id=? AND client_id=? AND period=? AND kind IS NOT NULL AND status<>'cancelled'),
 request_page AS (SELECT * FROM explicit ORDER BY CASE status WHEN 'submitted' THEN 0 WHEN 'open' THEN 1 ELSE 2 END,coalesce(due_date,'9999-12-31'),id LIMIT ${lim.requests}),
 docs_page AS (SELECT * FROM month_docs WHERE ${conditions[filter]} ORDER BY CASE evidence WHEN 'correction' THEN 0 WHEN 'unavailable' THEN 1 WHEN 'received' THEN 2 ELSE 3 END,created_at DESC,id DESC LIMIT ${lim.documents} OFFSET ${Number(page)*lim.documents}),
 link_rows AS (SELECT t.id AS task_id,d.id,substr(d.name,1,100) AS name,d.kind,d.status,d.evidence,d.created_at FROM request_page t JOIN workflow_task_documents td ON td.task_id=t.id JOIN month_docs d ON d.id=td.document_id AND d.kind=t.kind),
 link_counts AS (SELECT t.id AS task_id,count(*) AS total,sum(d.evidence='received') AS received,sum(d.evidence='verified') AS verified,sum(d.evidence='correction') AS correction,sum(d.evidence='unavailable') AS unavailable FROM explicit t JOIN workflow_task_documents td ON td.task_id=t.id JOIN month_docs d ON d.id=td.document_id AND d.kind=t.kind GROUP BY t.id),
 all_request_states AS (SELECT CASE WHEN coalesce(l.correction,0)>0 THEN 'correction' WHEN coalesce(l.unavailable,0)>0 THEN 'unavailable' WHEN t.status='done' THEN 'closed' WHEN coalesce(l.total,0)=0 THEN 'waiting' WHEN l.verified=l.total THEN 'verified' ELSE 'received' END AS evidence FROM explicit t LEFT JOIN link_counts l ON l.task_id=t.id),
 ranked AS (SELECT *,row_number() OVER(PARTITION BY task_id ORDER BY CASE evidence WHEN 'correction' THEN 0 WHEN 'unavailable' THEN 1 WHEN 'received' THEN 2 ELSE 3 END,created_at DESC,id DESC) AS rn FROM link_rows),
 request_payload AS (SELECT t.*,coalesce(l.total,0) AS total,coalesce(l.received,0) AS received,coalesce(l.verified,0) AS verified,coalesce(l.correction,0) AS correction,coalesce(l.unavailable,0) AS unavailable,
 (SELECT json_group_array(json_object('id',d.id,'name',d.name,'kind',d.kind,'status',d.status,'evidence',d.evidence,'created_at',d.created_at)) FROM (SELECT * FROM ranked WHERE task_id=t.id AND rn<=${lim.links} ORDER BY rn) d) AS linked_json
 FROM request_page t LEFT JOIN link_counts l ON l.task_id=t.id)
 SELECT
 (SELECT count(*) FROM explicit) AS request_count,(SELECT count(*) FROM explicit WHERE status='done') AS closed_count,
 (SELECT json_object('waiting',count(CASE WHEN evidence='waiting' THEN 1 END),'received',count(CASE WHEN evidence='received' THEN 1 END),'correction',count(CASE WHEN evidence='correction' THEN 1 END),'verified',count(CASE WHEN evidence='verified' THEN 1 END),'closed',count(CASE WHEN evidence='closed' THEN 1 END),'unavailable',count(CASE WHEN evidence='unavailable' THEN 1 END)) FROM all_request_states) AS request_states_json,
 (SELECT count(*) FROM month_docs) AS total,(SELECT count(*) FROM month_docs WHERE kind='z') AS z,(SELECT count(*) FROM month_docs WHERE kind='invoice') AS invoice,
 (SELECT count(*) FROM month_docs WHERE evidence='received') AS received,(SELECT count(*) FROM month_docs WHERE evidence='verified') AS verified,(SELECT count(*) FROM month_docs WHERE evidence='correction') AS correction,(SELECT count(*) FROM month_docs WHERE evidence='unavailable') AS unavailable,
 (SELECT count(*) FROM scoped WHERE intake_period IS NULL AND (legacy_month IS NULL OR length(legacy_month)<>7 OR coalesce(date(legacy_month||'-01','+0 days'),'')<>legacy_month||'-01')) AS unassigned,
 (SELECT status FROM monthly_packets WHERE workspace_id=? AND client_id=? AND period=?) AS packet_status,
 (SELECT submitted_at FROM monthly_packets WHERE workspace_id=? AND client_id=? AND period=?) AS submitted_at,
 (SELECT json_group_array(json_object('id',id,'kind',kind,'period',period,'title',title,'status',status,'due_date',due_date,'total',total,'received',received,'verified',verified,'correction',correction,'unavailable',unavailable,'documents',json(coalesce(linked_json,'[]')))) FROM request_payload) AS requests_json,
 (SELECT json_group_array(json_object('id',id,'name',name,'kind',kind,'status',status,'created_at',created_at,'evidence',evidence,'correction_message',correction_message)) FROM docs_page) AS documents_json`,u.workspace_id,c.id,period,period,u.workspace_id,c.id,period,u.workspace_id,c.id,period,u.workspace_id,c.id,period);
 const requests=JSON.parse(row.requests_json).map(r=>{const counts={total:r.total,received:r.received,verified:r.verified,correction:r.correction,unavailable:r.unavailable};return {id:r.id,title:r.title,kind:r.kind,period:r.period,due_date:validDueDate(r.due_date)?r.due_date:null,status:r.status,can_upload:r.status==='open'||r.status==='submitted',state:requestEvidence(r.status,counts),counts,document_count:r.total,documents:r.documents,documents_truncated:r.total>lim.links};});
 const documents=JSON.parse(row.documents_json);
 return h.json({period,packet:{status:row.packet_status==='submitted'?'submitted':'draft',submitted_at:row.submitted_at,total:row.total,z:row.z,invoice:row.invoice,received:row.received,verified:row.verified,correction:row.correction,unavailable:row.unavailable,unassigned:row.unassigned},requests,request_count:row.request_count,closed_count:row.closed_count,request_states:JSON.parse(row.request_states_json),requests_truncated:row.request_count>lim.requests,documents,documents_truncated:row.total>lim.documents,other_months:await otherMonthsOwed(h,env,u,c.id,period),limits:lim});
}
