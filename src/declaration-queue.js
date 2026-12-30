import {validPeriod,accountingDay} from './workflow.js';

export const DECLARATION_QUEUE_CAP=250;
export const DECLARATION_QUEUE_SCOPES={month:'Luna selectată',unresolved:'Toate nerezolvate până la luna selectată',backlog:'Ultimele 12 luni (inclusiv luna selectată)'};
export const DECLARATION_QUEUE_FILTERS={all:'Toate fișele salvate',open:'De urmărit',overdue:'Termen salvat depășit · nepregătite/netransmise',due_today:'Termen salvat astăzi · nepregătite/netransmise',awaiting_receipt:'Recipisă de verificat',correction:'Necesită corectură',evidence_issue:'Fișier asociat indisponibil',completed:'Recipisă confirmată / neaplicabilă'};
export const declarationQueueStart=(month,scope)=>{
 if(scope==='unresolved')return '2000-01';
 if(scope==='month')return month;
 const y=Number(month.slice(0,4)),m=Number(month.slice(5,7)),n=Math.max(2000*12,y*12+m-1-11);
 return String(Math.floor(n/12))+'-'+String(n%12+1).padStart(2,'0');
};

// Operational labels reflect saved manual states only. A submitted declaration
// awaiting its receipt is never classified as an unsubmitted/overdue filing.
export function receiptWaitingDays(created,today){
 if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(created))return null;
 const at=new Date(created.replace(' ','T')+'Z');
 if(!Number.isFinite(+at))return null;
 return Math.max(0,(Date.parse(today)-Date.parse(accountingDay(at)))/86400000);
}
export function declarationQueueSummary(rows){
 return {total:rows.length,open:rows.filter(r=>r.is_open===1).length,overdue:rows.filter(r=>r.is_overdue===1).length,due_today:rows.filter(r=>r.is_due_today===1).length,awaiting_receipt:rows.filter(r=>r.state==='submitted').length,correction:rows.filter(r=>r.state==='rejected').length,evidence_issue:rows.filter(r=>r.evidence_issue===1).length,completed:rows.filter(r=>['accepted','not_required'].includes(r.state)).length};
}
const conditions={
 all:'1',open:'is_open=1',overdue:'is_overdue=1',due_today:'is_due_today=1',
 awaiting_receipt:"state='submitted'",correction:"state='rejected'",evidence_issue:'evidence_issue=1',completed:"state IN ('accepted','not_required')"
};
export async function handleDeclarationQueue(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/declaration-queue')return null;h.accountant(u);
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const pageValue=url.searchParams.get('page')??'0';
 h.ok(/^(0|[1-9]\d{0,4})$/.test(pageValue),'Pagină invalidă.');
 const page=Number(pageValue);
 const keys=[...url.searchParams.keys()],month=url.searchParams.get('month'),scope=url.searchParams.get('scope')??'month',filter=url.searchParams.get('filter')??'all',client=url.searchParams.get('client')||'';
 h.ok(keys.every(k=>['month','scope','filter','client','page'].includes(k))&&new Set(keys).size===keys.length&&validPeriod(month)&&Object.hasOwn(DECLARATION_QUEUE_SCOPES,scope)&&Object.hasOwn(DECLARATION_QUEUE_FILTERS,filter),'Filtrează după o lună și o stare validă.');
 if(client)await h.checkClient(env,u,client);
 const today=accountingDay(),from=declarationQueueStart(month,scope);
 const rows=await h.all(env,`WITH scoped AS (
   SELECT r.id,r.client_id,c.name AS client_name,c.cui,r.form_code,r.title,r.report_period,r.variant,r.work_month,r.due_date,r.state,
    CASE WHEN r.state='submitted' THEN (SELECT h.created_at FROM declaration_history h WHERE h.id=r.revision AND h.record_id=r.id) END AS submitted_at,
    (SELECT f.internal_due FROM declaration_followup f WHERE f.revision=r.revision) AS internal_due,
    (SELECT u.name FROM declaration_followup f JOIN users u ON u.id=f.actor WHERE f.revision=r.revision AND u.workspace_id=r.workspace_id) AS responsible,
    CASE WHEN dd.id IS NOT NULL THEN 1 ELSE 0 END AS declaration_available,
    CASE WHEN rd.id IS NOT NULL THEN 1 ELSE 0 END AS receipt_available
   FROM declaration_work r JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id
   LEFT JOIN documents dd ON dd.id=r.declaration_doc AND dd.workspace_id=r.workspace_id AND dd.client_id=r.client_id AND dd.kind='other' AND dd.status<>'rejected'
   LEFT JOIN documents rd ON rd.id=r.receipt_doc AND rd.workspace_id=r.workspace_id AND rd.client_id=r.client_id AND rd.kind='other' AND rd.status<>'rejected'
   WHERE r.workspace_id=? AND r.work_month BETWEEN ? AND ? ${client?'AND r.client_id=?':''}
  ), flagged AS (
   SELECT *,
    CASE WHEN state NOT IN ('accepted','not_required') THEN 1 ELSE 0 END AS is_open,
    CASE WHEN state IN ('planned','prepared') AND date(due_date)=due_date AND due_date<? THEN 1 ELSE 0 END AS is_overdue,
    CASE WHEN state IN ('planned','prepared') AND date(due_date)=due_date AND due_date=? THEN 1 ELSE 0 END AS is_due_today,
    CASE WHEN (state IN ('prepared','submitted','accepted','rejected') AND declaration_available=0)
      OR (state IN ('accepted','rejected') AND receipt_available=0) THEN 1 ELSE 0 END AS evidence_issue
   FROM scoped
  ), eligible AS (
   SELECT * FROM flagged WHERE ${scope==='unresolved'?'is_open=1 OR evidence_issue=1':'1'}
  ), totals AS (
   SELECT json_object(${Object.entries(conditions).map(([key,expr])=>"'"+key+"',count(CASE WHEN "+expr+" THEN 1 END)").join(',')}) AS counts FROM eligible
  ), selected AS (
   SELECT *,row_number() OVER(ORDER BY CASE WHEN evidence_issue=1 THEN 0 WHEN state='rejected' THEN 1 WHEN is_overdue=1 THEN 2 WHEN is_due_today=1 THEN 3 WHEN state='submitted' THEN 4 WHEN is_open=1 THEN 5 ELSE 6 END,
   coalesce(internal_due,substr(submitted_at,1,10),due_date),work_month,client_name COLLATE NOCASE,form_code,id) AS position
   FROM eligible WHERE ${conditions[filter]} ORDER BY position LIMIT ${DECLARATION_QUEUE_CAP+1} OFFSET ?) SELECT * FROM totals LEFT JOIN selected ON 1 ORDER BY position`,u.workspace_id,from,month,...(client?[client]:[]),today,today,page*DECLARATION_QUEUE_CAP);
 const counts=JSON.parse(rows[0].counts);
 const next=rows.length>DECLARATION_QUEUE_CAP,truncated=page>0||next,shown=rows.slice(0,DECLARATION_QUEUE_CAP).filter(x=>x.id).map(({counts,position,...r})=>({...r,waiting_days:receiptWaitingDays(r.submitted_at,today)}));
 return h.json({month,scope,filter,client,from,today,cap:DECLARATION_QUEUE_CAP,page,next,counts,matches:counts[filter],truncated,rows:shown,summary:declarationQueueSummary(shown)});
}
