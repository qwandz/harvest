import {controlDocumentPeriod} from './control-centre.js';
import {validPeriod,accountingDay} from './workflow.js';
import {documentDataValid} from './document-integrity.js';
const path='/api/accountant/company-summary';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const docStatuses=['review','approved','exported','rejected'],taskStatuses=['open','submitted','done','cancelled'];
const countSql=(statuses,prefix='')=>statuses.map(x=>`COALESCE(SUM(status='${x}'),0) AS ${prefix}${x}`).join(',');
const pick=(r,prefix,statuses)=>Object.fromEntries(['total',...statuses].map(k=>[k,Number(r[prefix+k]??0)]));
export async function handleCompanyWorkspace(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!==path)return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,client=q.get('client'),period=q.get('period');
 h.ok([...q.keys()].every(k=>['client','period'].includes(k)&&q.getAll(k).length===1)&&uuid(client)&&validPeriod(period),'Alege firma și luna.');
 await h.checkClient(env,u,client);
 const token=h.tokenFrom(req);if(!token)throw h.err(401,'Sesiune invalidă.');const session=await h.sha(token);
 // A single read gives exact active-document and work-period totals for this
 // firm, independently of the browser's bounded list. It never marks read.
 const r=await h.first(env,`WITH firm_docs AS (SELECT status,${controlDocumentPeriod('d')} AS intake_period,${documentDataValid('d')} AS valid FROM documents d WHERE d.workspace_id=? AND d.client_id=?), docs AS (
  SELECT COUNT(*) AS d_total,${docStatuses.map(x=>`COALESCE(SUM(valid AND status='${x}'),0) AS d_${x}`).join(',')},COALESCE(SUM(NOT valid),0) AS d_invalid,
   COALESCE(SUM(intake_period=?),0) AS m_total,
   ${docStatuses.map(x=>`COALESCE(SUM(intake_period=? AND valid AND status='${x}'),0) AS m_${x}`).join(',')},COALESCE(SUM(intake_period=? AND NOT valid),0) AS m_invalid
  FROM firm_docs
 ), tasks AS (
  SELECT COUNT(*) AS t_total,${countSql(taskStatuses,'t_')},COALESCE(SUM(status IN ('open','submitted') AND due_date IS NOT NULL AND due_date<?),0) AS t_overdue
  FROM workflow_tasks WHERE workspace_id=? AND client_id=? AND period=?
 ), unread AS (
  SELECT COUNT(*) AS unread_messages FROM client_messages m LEFT JOIN client_message_reads r
    ON r.workspace_id=m.workspace_id AND r.client_id=m.client_id AND r.user_id=?
  WHERE m.workspace_id=? AND m.client_id=? AND m.author_role='client' AND m.seq>COALESCE(r.last_seen_seq,0)
 )
 SELECT docs.*,tasks.*,unread.* FROM docs,tasks,unread
 WHERE EXISTS(SELECT 1 FROM clients c JOIN users a ON a.workspace_id=c.workspace_id JOIN sessions s ON s.user_id=a.id
 WHERE c.id=? AND c.workspace_id=? AND a.id=? AND a.role='accountant' AND s.hash=? AND s.expires>?
 AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=a.id))`,u.workspace_id,client,period,...docStatuses.map(()=>period),period,accountingDay(),u.workspace_id,client,period,u.id,u.workspace_id,client,client,u.workspace_id,u.id,session,h.now());
 if(!r)throw h.err(403,'Firma sau sesiunea nu mai este disponibilă.');
 return h.json({client_id:client,period,documents:pick(r,'d_',[...docStatuses,'invalid']),month_documents:pick(r,'m_',[...docStatuses,'invalid']),tasks:{...pick(r,'t_',taskStatuses),overdue:Number(r.t_overdue)},unread_messages:Number(r.unread_messages)});
}
