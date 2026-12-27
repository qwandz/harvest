import {accountingDay} from './workflow.js';
export const REMINDER_PAGE=25;
const windows=new Set(['all','overdue','today','week','month']);
const sources=new Set(['all','task','obligation']);
export function reminderDates(date=new Date()){
 const today=accountingDay(date),after=days=>{const d=new Date(today+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)};
 return {today,week:after(7),month:after(30)};
}
export async function handleReminders(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/reminders')return null;
 if(u.role!=='accountant'&&u.role!=='client')throw h.err(403,'Acces nepermis.');
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams;h.ok([...q.keys()].every(k=>['client','window','source','page'].includes(k)&&q.getAll(k).length===1),'Filtre invalide.');
 const window=q.get('window')||'all',source=q.get('source')||'all',pageStr=q.get('page')||'1',page=Number(pageStr);
 h.ok(windows.has(window)&&sources.has(source)&&/^[1-9][0-9]{0,5}$/.test(pageStr),'Filtre invalide.');
 let client=q.get('client')||null;
 if(client)await h.checkClient(env,u,client);
 if(u.role==='client'){if(!u.client_id)throw h.err(403,'Acces nepermis.');client=u.client_id;}
 const dates=reminderDates(),validDate="due_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(due_date,'+0 days')=due_date";
 const clientGuard=client?' AND c.id=?':'',taskGuard=u.role==='client'?' AND t.kind IS NOT NULL':'';
 const args=[u.workspace_id,...(client?[client]:[]),u.workspace_id,...(client?[client]:[]),source,source,dates.today,dates.today,dates.today,dates.week,dates.today,dates.month];
 const windowFilter={all:'1=1',overdue:'due_date<?',today:'due_date=?',week:'due_date BETWEEN ? AND ?',month:'due_date BETWEEN ? AND ?'}[window];
 if(window==='overdue'||window==='today')args.push(dates.today);else if(window!=='all')args.push(dates.today,dates[window]);
 args.push(REMINDER_PAGE,(page-1)*REMINDER_PAGE);
 // One SQLite statement/snapshot for rows and all counts: no count/list race.
 // No notes, document metadata, references or internal task details returned to client.
 const rows=await h.all(env,`WITH eligible AS (
 SELECT 'task' AS source,t.id,t.client_id,c.name AS client_name,t.period,t.title,t.kind,t.due_date,t.status,NULL AS amount_cents,NULL AS category FROM workflow_tasks t JOIN clients c ON c.workspace_id=t.workspace_id AND c.id=t.client_id WHERE t.workspace_id=? AND t.status IN ('open','submitted') AND t.due_date IS NOT NULL${clientGuard}${taskGuard}
 UNION ALL
 SELECT 'obligation',o.id,o.client_id,c.name,o.period,o.title,NULL,o.due_date,o.state,o.amount_cents,o.category FROM hub_obligations o JOIN clients c ON c.workspace_id=o.workspace_id AND c.id=o.client_id WHERE o.workspace_id=? AND o.state='open'${clientGuard}
 ), scoped AS (SELECT * FROM eligible WHERE (${validDate}) AND (?='all' OR source=?)),
 counts AS (SELECT count(*) AS total,coalesce(sum(due_date<?),0) AS overdue,coalesce(sum(due_date=?),0) AS today,coalesce(sum(due_date>? AND due_date<=?),0) AS next_week,coalesce(sum(due_date>? AND due_date<=?),0) AS next_month FROM scoped),
 matching AS (SELECT * FROM scoped WHERE ${windowFilter}),
 matched AS (SELECT count(*) AS matching FROM matching),
 visible AS (SELECT * FROM matching ORDER BY due_date,client_id,source,id LIMIT ? OFFSET ?)
 SELECT visible.*,counts.*,matched.matching FROM counts CROSS JOIN matched LEFT JOIN visible ON 1=1 ORDER BY visible.due_date,visible.client_id,visible.source,visible.id`,...args);
 const {total,overdue,today,next_week,next_month,matching}=rows[0];
 const reminders=rows.filter(r=>r.id!=null).map(({total,overdue,today,next_week,next_month,matching,...r})=>r);
 return h.json({dates,counts:{total,overdue,today,next_week,next_month,matching},window,source,page,page_size:REMINDER_PAGE,reminders});
}
