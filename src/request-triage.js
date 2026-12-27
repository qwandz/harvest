import {validPeriod,validDueDate} from './workflow.js';
import {documentDataValid} from './document-integrity.js';
import {requestEvidence} from './client-checklist.js';
export const TRIAGE_STATES=['waiting','received','verified','correction','unavailable','closed'];
export const TRIAGE_LIMITS={requests:500,page:25,links:5};
export async function handleRequestTriage(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/request-triage')return null;
 h.accountant(u);if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,period=q.get('period'),client=q.get('client')||'',state=q.get('state')||'',overdue=q.get('overdue')||'',page=q.get('page')||'0',lim=TRIAGE_LIMITS;
 h.ok([...q.keys()].every(k=>['period','client','state','overdue','page'].includes(k)&&q.getAll(k).length===1)&&validPeriod(period)&&(!state||TRIAGE_STATES.includes(state))&&(!overdue||overdue==='1')&&/^(0|[1-9]\d?)$/.test(page)&&Number(page)<lim.requests/lim.page,'Filtre nevalide.');
 if(client)await h.checkClient(env,u,client);
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));const today=parts.year+'-'+parts.month+'-'+parts.day;
 const row=await h.first(env,`WITH explicit AS(
 SELECT t.id,t.client_id,substr(c.name,1,160) AS client_name,t.kind,substr(t.title,1,160) AS title,t.status,
 CASE WHEN length(t.due_date)=10 AND substr(t.due_date,1,2)='20' AND date(t.due_date,'+0 days')=t.due_date THEN t.due_date END AS due_date
 FROM workflow_tasks t JOIN clients c ON c.id=t.client_id AND c.workspace_id=t.workspace_id
 WHERE t.workspace_id=? AND t.period=? AND t.kind IS NOT NULL AND t.status<>'cancelled' AND (?='' OR t.client_id=?)
 ), bounded AS(SELECT * FROM explicit WHERE (SELECT count(*) FROM explicit)<=${lim.requests}),
 linked AS(SELECT t.id AS task_id,d.id,substr(d.name,1,100) AS name,d.created_at,
 CASE WHEN d.status='rejected' THEN 'correction' WHEN ${documentDataValid('d')}=0 THEN 'unavailable' WHEN d.status IN ('approved','exported') THEN 'verified' ELSE 'received' END AS evidence
 FROM bounded t JOIN workflow_task_documents td ON td.task_id=t.id JOIN documents d ON d.id=td.document_id AND d.workspace_id=? AND d.client_id=t.client_id AND d.kind=t.kind
 WHERE d.intake_period=? OR (d.intake_period IS NULL AND CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'$.date')='text' THEN substr(json_extract(d.data,'$.date'),1,7) END END=?)),
 counts AS(SELECT task_id,count(*) AS total,sum(evidence='received') AS received,sum(evidence='verified') AS verified,sum(evidence='correction') AS correction,sum(evidence='unavailable') AS unavailable FROM linked GROUP BY task_id),
 stats AS(SELECT t.*,coalesce(l.total,0) AS total,coalesce(l.received,0) AS received,coalesce(l.verified,0) AS verified,coalesce(l.correction,0) AS correction,coalesce(l.unavailable,0) AS unavailable
 FROM bounded t LEFT JOIN counts l ON l.task_id=t.id),
 classified AS(SELECT *,CASE WHEN correction>0 THEN 'correction' WHEN unavailable>0 THEN 'unavailable' WHEN status='done' THEN 'closed' WHEN total=0 THEN 'waiting' WHEN verified=total THEN 'verified' ELSE 'received' END AS state,
 CASE WHEN status<>'done' AND due_date<? THEN 1 ELSE 0 END AS overdue FROM stats),
 filtered AS(SELECT * FROM classified WHERE (?='' OR state=?) AND (?='' OR overdue=1)),
 paged AS(SELECT * FROM filtered ORDER BY overdue DESC,CASE state WHEN 'correction' THEN 0 WHEN 'unavailable' THEN 1 WHEN 'waiting' THEN 2 WHEN 'received' THEN 3 WHEN 'verified' THEN 4 ELSE 5 END,coalesce(due_date,'9999-12-31'),client_id,id LIMIT ${lim.page} OFFSET ?)
 SELECT (SELECT count(*) FROM explicit) AS matched,(SELECT count(*) FROM filtered) AS filtered,
 (SELECT json_group_object(state,n) FROM (SELECT state,count(*) AS n FROM classified GROUP BY state)) AS counts_json,
 (SELECT count(*) FROM classified WHERE overdue=1) AS overdue_count,
 (SELECT json_group_array(json_object('id',p.id,'client_id',p.client_id,'client_name',p.client_name,'kind',p.kind,'title',p.title,'status',p.status,'due_date',p.due_date,'state',p.state,'overdue',p.overdue,'total',p.total,'received',p.received,'verified',p.verified,'correction',p.correction,'unavailable',p.unavailable,'documents',json((SELECT json_group_array(json_object('id',id,'name',name,'evidence',evidence)) FROM (SELECT * FROM linked WHERE task_id=p.id ORDER BY CASE evidence WHEN 'correction' THEN 0 WHEN 'unavailable' THEN 1 WHEN 'received' THEN 2 ELSE 3 END,created_at DESC,id DESC LIMIT ${lim.links}))))) FROM paged p) AS rows_json`,u.workspace_id,period,client,client,u.workspace_id,period,period,today,state,state,overdue,Number(page)*lim.page);
 if(row.matched>lim.requests)return h.json({period,client,matched:row.matched,over_limit:true,limits:lim});
 const counts=Object.fromEntries(TRIAGE_STATES.map(k=>[k,0]));Object.assign(counts,JSON.parse(row.counts_json));
 const rows=JSON.parse(row.rows_json).map(r=>({...r,due_date:validDueDate(r.due_date)?r.due_date:null,overdue:!!r.overdue,state:requestEvidence(r.status,r),documents_truncated:r.total>lim.links}));
 return h.json({period,client,today,matched:row.matched,filtered:row.filtered,counts,overdue_count:row.overdue_count,rows,page:Number(page),next:(Number(page)+1)*lim.page<row.filtered?Number(page)+1:null,limits:lim});
}
