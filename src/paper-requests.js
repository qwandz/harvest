import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {controlDocumentPeriod} from './control-centre.js';
export const PAPERS={bank:'Extras bancar',invoice:'Facturi',receipt:'Bonuri',z:'Rapoarte Z'};
const KINDS=Object.keys(PAPERS),back=(p,n)=>{const [y,m]=p.split('-').map(Number),d=new Date(Date.UTC(y,m-1-n,1));return d.toISOString().slice(0,7)};
/** Missing = sent in one of the previous three months, neither received nor already asked for in this one. No history: nothing is guessed. */
export function missingPapers(rows,asked,period){
 const seen=new Set(rows.filter(r=>r.month<period).map(r=>r.kind)),got=new Set(rows.filter(r=>r.month===period).map(r=>r.kind)),open=new Set(asked);
 return {got:KINDS.filter(k=>got.has(k)),asked:KINDS.filter(k=>open.has(k)),missing:KINDS.filter(k=>seen.has(k)&&!got.has(k)&&!open.has(k)),history:seen.size>0};
}
export async function handlePaperRequests(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/paper-requests')return null;h.accountant(u);const w=u.workspace_id;
 if(req.method==='GET'){
  const period=url.searchParams.get('period');h.ok(validPeriod(period)&&[...url.searchParams.keys()].length===1,'Alege luna.');
  const months=JSON.stringify([0,1,2,3].map(n=>back(period,n))),month=controlDocumentPeriod('d');
  const [clients,docs,banks,tasks]=await Promise.all([
   h.all(env,"SELECT c.id,c.name,c.cui,EXISTS(SELECT 1 FROM users x WHERE x.workspace_id=c.workspace_id AND x.client_id=c.id AND x.role='client') AS account FROM clients c WHERE c.workspace_id=? ORDER BY c.name,c.id LIMIT 501",w),
   h.all(env,`SELECT DISTINCT d.client_id,d.kind,${month} AS month FROM documents d WHERE d.workspace_id=? AND d.kind IN ('bank','invoice','receipt','z') AND d.status<>'rejected' AND ${month} IN (SELECT value FROM json_each(?))`,w,months),
   h.all(env,"SELECT DISTINCT b.client_id,'bank' AS kind,m.value AS month FROM bank_statements b JOIN json_each(?) m ON substr(b.date_from,1,7)<=m.value AND substr(b.date_to,1,7)>=m.value WHERE b.workspace_id=?",months,w),
   h.all(env,"SELECT client_id,kind FROM workflow_tasks WHERE workspace_id=? AND period=? AND kind IN ('bank','invoice','receipt','z') AND status IN ('open','submitted')",w,period)]);
  const by=new Map(clients.map(c=>[c.id,{rows:[],asked:[]}]));for(const r of [...docs,...banks])by.get(r.client_id)?.rows.push(r);for(const t of tasks)by.get(t.client_id)?.asked.push(t.kind);
  return h.json({period,today:accountingDay(),truncated:clients.length>500,clients:clients.slice(0,500).map(c=>({id:c.id,name:c.name,cui:c.cui,account:!!c.account,...missingPapers(by.get(c.id).rows,by.get(c.id).asked,period)}))});
 }
 if(req.method!=='POST'||url.search)throw h.err(405,'Metodă nepermisă.');
 // One firm per call: a failed firm never undoes or repeats another one.
 const b=await readBoundedJSON(req,h.err,8192),c=await h.checkClient(env,u,String(b.client_id??'')),kinds=b.kinds,text=typeof b.message==='string'?b.message.trim():'';
 h.ok(b.confirm===true&&validPeriod(b.period)&&Array.isArray(kinds)&&kinds.length&&new Set(kinds).size===kinds.length&&kinds.every(k=>KINDS.includes(k))&&validDueDate(b.due_date)&&b.due_date>=accountingDay()&&text&&text.length<=1500,'Alege actele, un termen care nu a trecut și scrie mesajul.');
 if(!await h.first(env,"SELECT 1 AS yes FROM users WHERE workspace_id=? AND client_id=? AND role='client'",w,c.id))throw h.err(409,'Firma nu are încă un cont de client. Invit-o mai întâi.');
 const ids=kinds.map(()=>h.uuid()),list=JSON.stringify(ids);
 await env.DB.batch([
  ...kinds.map((k,i)=>h.sql(env,`INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,kind,due_date,template_key,created_by)
   SELECT ?,?,?,?,?,?,?,'paper:'||?||':'||(SELECT count(*) FROM workflow_tasks o WHERE o.client_id=? AND o.period=? AND o.template_key LIKE 'paper:'||?||':%' AND o.status IN ('done','cancelled')),?
   WHERE NOT EXISTS(SELECT 1 FROM workflow_tasks o WHERE o.workspace_id=? AND o.client_id=? AND o.period=? AND o.kind=? AND o.status IN ('open','submitted'))
   ON CONFLICT(client_id,period,template_key) DO NOTHING`,ids[i],w,c.id,b.period,PAPERS[k]+' · '+b.period.split('-').reverse().join('.'),k,b.due_date,k,c.id,b.period,k,u.id,w,c.id,b.period,k)),
  h.sql(env,"INSERT INTO client_messages(id,workspace_id,client_id,author_id,author_role,body) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM workflow_tasks WHERE id IN (SELECT value FROM json_each(?)))",h.uuid(),w,c.id,u.id,u.role,text,list),
  h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'papers.requested',?,? WHERE changes()=1",h.uuid(),w,u.id,c.id,b.period)]);
 const made=await h.all(env,'SELECT kind FROM workflow_tasks WHERE id IN (SELECT value FROM json_each(?))',list);
 return h.json({requested:made.map(x=>x.kind)},made.length?201:200);
}
