import {accountingDay,validDueDate,validPeriod} from './workflow.js';
import {documentDataValid} from './document-integrity.js';

export const DAILY_REVIEW_LIMITS=Object.freeze({page:25,max_page:399});
export const DAILY_REVIEW_TYPES=Object.freeze(['document','request','message']);
export const DAILY_REVIEW_PRIORITIES=Object.freeze(['urgent','today','normal']);

// A private operational inbox, not a new task ledger or a fiscal status engine.
// SQL derives all rows from the same read snapshot. Text is limited to existing
// display labels—never message bodies, note/correction text, OCR, or amounts.
export async function handleDailyReview(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/daily-review')return null;
 if(!u)throw h.err(401,'Autentificare necesară.');
 h.accountant(u);
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,client=q.get('client')||'',type=q.get('type')||'',priority=q.get('priority')||'',p=q.get('page')??'0',lim=DAILY_REVIEW_LIMITS;
 h.ok([...q.keys()].every(k=>['client','type','priority','page'].includes(k)&&q.getAll(k).length===1)&&client.length<=80&&(!type||DAILY_REVIEW_TYPES.includes(type))&&(!priority||DAILY_REVIEW_PRIORITIES.includes(priority))&&/^(0|[1-9]\d{0,2})$/.test(p)&&Number(p)<=lim.max_page,'Filtre invalide pentru coada de lucru.');
 if(client)await h.checkClient(env,u,client);
 const today=accountingDay(),page=Number(p);
 const result=await h.first(env,`WITH selected AS(
 SELECT id,workspace_id,substr(name,1,160) AS client_name FROM clients WHERE workspace_id=? AND (?='' OR id=?)
 ), tasks AS (
 SELECT t.id,t.workspace_id,t.client_id,c.client_name,substr(t.title,1,160) AS title,t.kind,t.period,t.created_at,
 CASE WHEN length(t.due_date)=10 AND substr(t.due_date,1,2)='20' AND date(t.due_date,'+0 days')=t.due_date THEN t.due_date END AS due_date
 FROM workflow_tasks t JOIN selected c ON c.id=t.client_id AND c.workspace_id=t.workspace_id
 WHERE t.status IN ('open','submitted') AND t.kind IS NOT NULL
 ), linked AS(
 SELECT t.id AS task_id,d.id AS document_id,t.due_date,
 CASE WHEN d.status='rejected' THEN 'correction' WHEN ${documentDataValid('d')}=0 THEN 'unavailable' WHEN d.status IN ('approved','exported') THEN 'verified' ELSE 'received' END AS evidence
 FROM tasks t JOIN workflow_task_documents td ON td.task_id=t.id
 JOIN documents d ON d.id=td.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id AND d.kind=t.kind
 WHERE d.intake_period=t.period OR (d.intake_period IS NULL AND CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'$.date')='text' THEN substr(json_extract(d.data,'$.date'),1,7) END END=t.period)
 ), link_stats AS(
 SELECT task_id,count(*) AS total,sum(evidence='correction') AS correction,sum(evidence='unavailable') AS unavailable FROM linked GROUP BY task_id
 ), request_rows AS(
 SELECT 'request:'||t.id AS key,t.id,'request' AS type,t.client_id,t.client_name,t.title,t.period,t.due_date,t.created_at,t.kind,
 CASE WHEN COALESCE(s.correction,0)>0 THEN 'correction' WHEN COALESCE(s.unavailable,0)>0 THEN 'unavailable' ELSE 'waiting' END AS reason,0 AS unread_count
 FROM tasks t LEFT JOIN link_stats s ON s.task_id=t.id
 WHERE COALESCE(s.correction,0)>0 OR COALESCE(s.unavailable,0)>0 OR COALESCE(s.total,0)=0
 ), doc_flags AS(
 SELECT d.id,d.client_id,c.client_name,substr(d.name,1,160) AS title,
 COALESCE(d.intake_period,CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'$.date')='text' THEN substr(json_extract(d.data,'$.date'),1,7) END END) AS period,
 d.kind,d.created_at,CASE WHEN d.status='rejected' THEN 'correction' WHEN ${documentDataValid('d')}=0 THEN 'unavailable' ELSE 'review' END AS reason
 FROM documents d JOIN selected c ON c.id=d.client_id AND c.workspace_id=d.workspace_id
 WHERE d.status IN ('review','rejected') OR ${documentDataValid('d')}=0
 ), doc_rows AS(
 SELECT 'document:'||d.id AS key,d.id,'document' AS type,d.client_id,d.client_name,d.title,d.period,
 (SELECT min(l.due_date) FROM linked l WHERE l.document_id=d.id) AS due_date,d.created_at,d.kind,d.reason,0 AS unread_count
 FROM doc_flags d
 WHERE d.reason='review' OR NOT EXISTS(SELECT 1 FROM linked l JOIN request_rows r ON r.id=l.task_id WHERE l.document_id=d.id)
 ), message_rows AS(
 SELECT 'message:'||c.id AS key,c.id,'message' AS type,c.id AS client_id,c.client_name,'Mesaje necitite de la client' AS title,NULL AS period,NULL AS due_date,
 max(m.created_at) AS created_at,NULL AS kind,'unread' AS reason,count(m.seq) AS unread_count
 FROM selected c JOIN client_messages m ON m.workspace_id=c.workspace_id AND m.client_id=c.id AND m.author_role='client'
 LEFT JOIN client_message_reads r ON r.workspace_id=c.workspace_id AND r.client_id=c.id AND r.user_id=?
 WHERE m.seq>COALESCE(r.last_seen_seq,0) GROUP BY c.id,c.client_name
 ), all_rows AS(
 SELECT * FROM doc_rows UNION ALL SELECT * FROM request_rows UNION ALL SELECT * FROM message_rows
 ), ranked AS(
 SELECT *,CASE WHEN reason IN ('correction','unavailable') OR due_date<? THEN 'urgent' WHEN due_date=? OR type='message' THEN 'today' ELSE 'normal' END AS priority
 FROM all_rows
 ), filtered AS(
 SELECT * FROM ranked WHERE (?='' OR type=?) AND (?='' OR priority=?)
 ), page_rows AS(
 SELECT * FROM filtered ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'today' THEN 1 ELSE 2 END,
 CASE reason WHEN 'unavailable' THEN 0 WHEN 'correction' THEN 1 WHEN 'review' THEN 2 WHEN 'waiting' THEN 3 ELSE 4 END,
 COALESCE(due_date,'9999-12-31'),created_at,key LIMIT ${lim.page} OFFSET ?
 )
 SELECT (SELECT count(*) FROM ranked) AS matched,(SELECT count(*) FROM filtered) AS filtered,
 (SELECT json_group_object(type,n) FROM (SELECT type,count(*) AS n FROM ranked GROUP BY type)) AS counts_json,
 (SELECT json_group_object(priority,n) FROM (SELECT priority,count(*) AS n FROM ranked GROUP BY priority)) AS priority_json,
 (SELECT COALESCE(sum(unread_count),0) FROM ranked) AS unread_messages,
 (SELECT json_group_array(json_object('key',key,'id',id,'type',type,'client_id',client_id,'client_name',client_name,'title',title,'period',period,'due_date',due_date,'created_at',created_at,'priority',priority,'reason',reason,'kind',kind,'unread_count',unread_count)) FROM page_rows) AS rows_json`,
 u.workspace_id,client,client,u.id,today,today,type,type,priority,priority,page*lim.page);
 const counts=Object.assign(Object.fromEntries(DAILY_REVIEW_TYPES.map(k=>[k,0])),JSON.parse(result.counts_json));
 const priority_counts=Object.assign(Object.fromEntries(DAILY_REVIEW_PRIORITIES.map(k=>[k,0])),JSON.parse(result.priority_json));
 const rows=JSON.parse(result.rows_json).map(r=>({...r,period:validPeriod(r.period)?r.period:null,due_date:validDueDate(r.due_date)?r.due_date:null}));
 return h.json({today,client,type,priority,matched:result.matched,filtered:result.filtered,page,
 next:page<lim.max_page&&(page+1)*lim.page<result.filtered?page+1:null,
 truncated:result.filtered>(lim.max_page+1)*lim.page,counts,priority_counts,unread_messages:result.unread_messages,rows,limits:lim});
}
