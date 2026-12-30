import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {documentDataValid} from './document-integrity.js';
import {replacedSQL} from './document-corrections.js';
export const READINESS_LIMIT=500;
export const READINESS_STATUS=Object.freeze({correction:'Corecturi sau dovezi indisponibile',overdue:'Termene salvate depășite',review:'Documente / recipise de verificat',waiting:'Așteaptă documente sau confirmare',work:'Sarcini / declarații deschise',unplanned:'Planificare incompletă sau neîncepută',reviewed:'Fără blocaje în evidența selectată'});
export function classifyReadiness(r){
 if(r.corrections||r.invalid||r.decl_rejected||r.decl_evidence_issue)return 'correction';
 if(r.task_overdue||r.decl_overdue)return 'overdue';
 if(r.review||r.task_submitted||r.decl_awaiting)return 'review';
 if(r.task_waiting||r.packet_status!=='submitted')return 'waiting';
 if(r.task_open||r.decl_open)return 'work';
 if(!r.tasks_total||!r.decl_total)return 'unplanned';
 return 'reviewed';
}
/** Three different answers: nothing is known, nothing is due, or there is work. */
export function fiscalAnswer(r){
 if(!r.decl_total)return r.vector_seen?['unchecked','Aplicabilitate neverificată']:['incomplete','Profil fiscal necompletat'];
 return r.decl_not_required===r.decl_total?['none','Verificat, fără obligații']:r.decl_open?['open','Declarații în lucru']:['done','Declarații încheiate'];
}
const order=Object.keys(READINESS_STATUS);
export function readinessRows(rows){
 return rows.map(r=>({...r,next_date:[r.task_next,r.decl_next].filter(validDueDate).sort()[0]||null,priority:classifyReadiness(r)})).sort((a,b)=>order.indexOf(a.priority)-order.indexOf(b.priority)||(a.next_date||'9999').localeCompare(b.next_date||'9999')||a.name.localeCompare(b.name,'ro')||a.id.localeCompare(b.id));
}
export async function handleMonthlyReadiness(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/monthly-readiness')return null;h.accountant(u);if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,period=q.get('period'),client=q.get('client')||'';
 h.ok([...q.keys()].every(k=>['period','client','after'].includes(k)&&q.getAll(k).length===1)&&validPeriod(period),'Alege o lună de lucru.');
 if(client)await h.checkClient(env,u,client);
 const after=q.get('after')??'';
 h.ok(!after||(!client&&/^[a-zA-Z0-9_-]{1,100}$/.test(after)),'Poziție de reluare nevalidă.');
 const today=accountingDay(),rows=await h.all(env,`WITH selected AS (
 SELECT id,workspace_id,name,cui FROM clients WHERE workspace_id=? AND (?='' OR id=?) AND id>? ORDER BY id LIMIT ${READINESS_LIMIT+1}
 ), tasks AS (
 SELECT t.client_id,count(*) tasks_total,sum(t.status='done') task_done,sum(t.status<>'done') task_open,
 sum(t.kind IS NOT NULL AND t.status='open') task_waiting,sum(t.status='submitted') task_submitted,
 sum(t.status<>'done' AND t.due_date IS NOT NULL AND date(t.due_date,'+0 days')=t.due_date AND t.due_date<?) task_overdue,
 min(CASE WHEN t.status<>'done' AND date(t.due_date,'+0 days')=t.due_date THEN t.due_date END) task_next
 FROM workflow_tasks t JOIN selected c ON t.client_id=c.id AND t.workspace_id=c.workspace_id WHERE t.period=? AND t.status<>'cancelled' GROUP BY t.client_id
 ), docs AS (
 SELECT d.client_id,count(*) docs_total,sum(d.status='review' AND ${documentDataValid('d')}=1) review,sum(d.status='rejected') corrections,
 sum(d.status<>'rejected' AND ${documentDataValid('d')}=0) invalid,sum(d.status IN ('approved','exported') AND ${documentDataValid('d')}=1) verified
 FROM documents d JOIN selected c ON d.client_id=c.id AND d.workspace_id=c.workspace_id WHERE (d.intake_period=? OR (d.intake_period IS NULL AND substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,1,7)=?)) AND NOT ${replacedSQL('d')}
 GROUP BY d.client_id
 ), returns AS (
 SELECT r.client_id,count(*) decl_total,sum(r.state='not_required') decl_not_required,
 sum(r.state NOT IN ('accepted','not_required')) decl_open,sum(r.state='submitted') decl_awaiting,sum(r.state='rejected') decl_rejected,
 sum(r.state='accepted' AND doc.id IS NOT NULL AND receipt.id IS NOT NULL) decl_confirmed,
 sum((r.state IN ('prepared','submitted','accepted','rejected') AND doc.id IS NULL) OR (r.state IN ('accepted','rejected') AND receipt.id IS NULL)) decl_evidence_issue,
 sum(r.state IN ('planned','prepared') AND date(r.due_date,'+0 days')=r.due_date AND r.due_date<?) decl_overdue,
 min(CASE WHEN r.state IN ('planned','prepared') AND date(r.due_date,'+0 days')=r.due_date THEN r.due_date END) decl_next
 FROM declaration_work r JOIN selected c ON r.client_id=c.id AND r.workspace_id=c.workspace_id
 LEFT JOIN documents doc ON doc.id=r.declaration_doc AND doc.client_id=r.client_id AND doc.workspace_id=r.workspace_id AND doc.kind='other' AND doc.status<>'rejected' AND ${documentDataValid('doc')}=1
 LEFT JOIN documents receipt ON receipt.id=r.receipt_doc AND receipt.client_id=r.client_id AND receipt.workspace_id=r.workspace_id AND receipt.kind='other' AND receipt.status<>'rejected' AND ${documentDataValid('receipt')}=1
 WHERE r.work_month=? GROUP BY r.client_id
 )
 SELECT c.id,c.name,c.cui,
 EXISTS(SELECT 1 FROM tax_vector_events ve WHERE ve.workspace_id=c.workspace_id AND ve.client_id=c.id AND ve.cui=c.cui AND ve.starts<=date(?||'-01','+1 month','-1 day')) vector_seen,
 COALESCE(p.status,'draft') packet_status,p.submitted_at,
 COALESCE(t.tasks_total,0) tasks_total,COALESCE(t.task_done,0) task_done,COALESCE(t.task_open,0) task_open,
 COALESCE(t.task_waiting,0) task_waiting,COALESCE(t.task_submitted,0) task_submitted,COALESCE(t.task_overdue,0) task_overdue,t.task_next,
 COALESCE(d.docs_total,0) docs_total,COALESCE(d.review,0) review,COALESCE(d.corrections,0) corrections,COALESCE(d.invalid,0) invalid,COALESCE(d.verified,0) verified,
 COALESCE(r.decl_total,0) decl_total,COALESCE(r.decl_not_required,0) decl_not_required,COALESCE(r.decl_confirmed,0) decl_confirmed,
 COALESCE(r.decl_open,0) decl_open,COALESCE(r.decl_awaiting,0) decl_awaiting,COALESCE(r.decl_rejected,0) decl_rejected,COALESCE(r.decl_overdue,0) decl_overdue,COALESCE(r.decl_evidence_issue,0) decl_evidence_issue,r.decl_next
 FROM selected c LEFT JOIN monthly_packets p ON p.client_id=c.id AND p.workspace_id=c.workspace_id AND p.period=? LEFT JOIN tasks t ON t.client_id=c.id LEFT JOIN docs d ON d.client_id=c.id LEFT JOIN returns r ON r.client_id=c.id ORDER BY c.id`,u.workspace_id,client,client,after,today,period,period,period,today,period,period,period);
 if(q.has('after'))return h.json({period,today,rows:readinessRows(rows.slice(0,READINESS_LIMIT)),next:rows.length>READINESS_LIMIT?rows[READINESS_LIMIT-1].id:null});
 if(rows.length>READINESS_LIMIT)return h.json({period,today,rows:[],over_limit:true,limit:READINESS_LIMIT});
 return h.json({period,today,rows:readinessRows(rows),over_limit:false,limit:READINESS_LIMIT});
}
