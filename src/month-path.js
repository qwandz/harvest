// One firm, one month, five stages. Only counts and the first item that needs a person.
import {validPeriod,accountingDay} from './workflow.js';
import {controlDocumentPeriod} from './control-centre.js';
import {replacedSQL} from './document-corrections.js';
const PAGE=300;
export async function handleMonthPath(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/month-path')return null;h.accountant(u);if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const period=url.searchParams.get('period'),after=url.searchParams.get('after')||'',only=url.searchParams.get('client')||'';h.ok(validPeriod(period)&&after.length<=100&&only.length<=100,'Alege luna.');
 const rows=await h.all(env,`WITH c AS (SELECT id,workspace_id FROM clients WHERE workspace_id=?1 AND id>?2 AND (?5='' OR id=?5) ORDER BY id LIMIT ${PAGE+1}),
 docs AS (SELECT d.client_id,count(*) docs,sum(d.status='review') review,min(CASE WHEN d.status='review' THEN d.created_at||'|'||d.id END) first_review,
  sum(d.status='approved' AND d.kind='invoice') approved,sum(d.status='exported') exported
  FROM documents d JOIN c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.status<>'rejected' AND (${controlDocumentPeriod('d')})=?3 AND NOT ${replacedSQL('d')} GROUP BY d.client_id),
 ask AS (SELECT t.client_id,count(*) asked FROM workflow_tasks t JOIN c ON c.id=t.client_id AND c.workspace_id=t.workspace_id WHERE t.period=?3 AND t.kind IS NOT NULL AND t.status='open' GROUP BY t.client_id),
 lines AS (SELECT s.client_id,s.id,s.date_from,r.key i,abs(json_extract(r.value,'$.cents')) cents
  FROM bank_statements s JOIN c ON c.id=s.client_id AND c.workspace_id=s.workspace_id JOIN json_each(s.rows) r WHERE s.date_from<=?3||'-31' AND s.date_to>=?3||'-01' AND substr(json_extract(r.value,'$.date'),1,7)=?3),
 bank AS (SELECT client_id,count(*) bank_rows,sum(open) bank_open,min(CASE WHEN open THEN date_from||'|'||id END) first_bank FROM (SELECT l.*,
  NOT EXISTS(SELECT 1 FROM bank_links k WHERE k.statement_id=l.id AND k.row_index=l.i)
  AND l.cents>coalesce((SELECT sum(a.amount_cents) FROM bank_allocations a WHERE a.statement_id=l.id AND a.row_index=l.i),0)+coalesce((SELECT m.amount_cents FROM bank_remainders m WHERE m.statement_id=l.id AND m.row_index=l.i),0) open FROM lines l) GROUP BY client_id),
 decl AS (SELECT r.client_id,count(*) decl,sum(r.state NOT IN ('accepted','not_required')) decl_open,sum(r.state='rejected' OR (r.state IN ('planned','prepared') AND r.due_date<?4)) decl_late
  FROM declaration_work r JOIN c ON c.id=r.client_id AND c.workspace_id=r.workspace_id WHERE r.work_month=?3 GROUP BY r.client_id)
 SELECT c.id,coalesce(docs,0) docs,coalesce(review,0) review,substr(first_review,instr(first_review,'|')+1) first_review,coalesce(approved,0) approved,coalesce(exported,0) exported,coalesce(asked,0) asked,
  coalesce(bank_rows,0) bank_rows,coalesce(bank_open,0) bank_open,substr(first_bank,instr(first_bank,'|')+1) first_bank,coalesce(decl,0) decl,coalesce(decl_open,0) decl_open,coalesce(decl_late,0) decl_late
 FROM c LEFT JOIN docs ON docs.client_id=c.id LEFT JOIN ask ON ask.client_id=c.id LEFT JOIN bank ON bank.client_id=c.id LEFT JOIN decl ON decl.client_id=c.id ORDER BY c.id`,u.workspace_id,after,period,accountingDay(),only);
 return h.json({rows:rows.slice(0,PAGE),next:rows.length>PAGE?rows[PAGE-1].id:null});
}
