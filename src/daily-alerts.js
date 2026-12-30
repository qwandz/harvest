import {todayBoard} from './today-board.js';
import {openNoticesSQL} from './anaf-notices.js';
import {accountingDay,validDueDate} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';

export function alertWindow(now,lead){
 const today=accountingDay(now),until=new Date(today+'T00:00:00Z');
 until.setUTCDate(until.getUTCDate()+lead);
 return {today,through:until.toISOString().slice(0,10)};
}
const pendingSQL=`WITH items AS (
 SELECT client_id,workspace_id,'task' AS kind,title,due_date AS due,id,period FROM workflow_tasks WHERE workspace_id=? AND status IN ('open','submitted')
 UNION ALL SELECT client_id,workspace_id,'obligation',title,due_date,id,period FROM hub_obligations WHERE workspace_id=? AND state='open'
 UNION ALL SELECT client_id,workspace_id,'filing',form_code||' · '||report_period,due_date,id,work_month FROM declaration_work WHERE workspace_id=? AND state IN ('planned','prepared','rejected')
 UNION ALL SELECT client_id,workspace_id,kind,title,due,id,period FROM (${openNoticesSQL}) WHERE workspace_id=?
), pending AS (
 SELECT i.kind,i.title,i.due,i.id,i.period,i.client_id,c.name,EXISTS(SELECT 1 FROM team_grants g JOIN team_members m ON m.user_id=g.user_id AND m.workspace_id=g.workspace_id
  WHERE m.active=1 AND g.client_id=i.client_id AND g.workspace_id=i.workspace_id AND g.user_id=?) AS covered
 FROM items i JOIN clients c ON c.id=i.client_id AND c.workspace_id=i.workspace_id
 WHERE i.due<=? AND date(i.due,'+0 days')=i.due AND i.due GLOB '20??-??-??'
)`;
export const alertSQL=pendingSQL+`
SELECT *,count(*) OVER() AS total,sum(due<?) OVER() AS overdue,sum(due=?) OVER() AS today_count,
 sum(covered) OVER() AS delegated FROM pending ORDER BY due,name,kind,title LIMIT 12`;

/** Same work, counted per firm: feeds the badges on the menu and on each firm. */
export const trailSQL=pendingSQL+' SELECT kind,client_id,name,count(*) AS n,sum(due<=?) AS urgent,min(period) AS month FROM pending GROUP BY kind,client_id ORDER BY min(due),name LIMIT 1000';

export async function handleDailyAlerts(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/daily-alerts')return null;
 h.accountant(u);const w=u.workspace_id;
 if(req.method==='POST'){
  const b=await readBoundedJSON(req,h.err,2048);
  h.ok(b?.confirm===true&&typeof b.enabled==='boolean'&&Number.isInteger(b.lead_days)&&b.lead_days>=0&&b.lead_days<=30&&
   (b.revision===null||typeof b.revision==='string')&&
   (b.substitute===null&&b.starts===null&&b.ends===null||typeof b.substitute==='string'&&b.substitute&&validDueDate(b.starts)&&validDueDate(b.ends)&&b.starts<=b.ends),'Verifică intervalul, înlocuitorul și confirmarea.');
  const rev=h.uuid();
  if(b.cover===true)h.ok(b.enabled&&b.substitute&&b.ends>=accountingDay(),'Alege un înlocuitor activ și o perioadă care nu a expirat.');
  const [saved]=await env.DB.batch([
   h.sql(env,`INSERT INTO daily_alert_preferences(workspace_id,owner,revision,enabled,lead_days,substitute,starts,ends)
    SELECT ?,?,?,?,?,?,?,? WHERE (SELECT revision FROM daily_alert_preferences WHERE workspace_id=? AND owner=?) IS ?
    AND (? IS NULL OR EXISTS(SELECT 1 FROM team_members WHERE user_id=? AND workspace_id=? AND active=1))
    AND EXISTS(SELECT 1 FROM sessions s JOIN users a ON a.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND a.workspace_id=? AND a.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=a.id))
    ON CONFLICT(workspace_id,owner) DO UPDATE SET revision=excluded.revision,enabled=excluded.enabled,lead_days=excluded.lead_days,substitute=excluded.substitute,starts=excluded.starts,ends=excluded.ends`,
    w,u.id,rev,Number(b.enabled),b.lead_days,b.substitute,b.starts,b.ends,w,u.id,b.revision,b.substitute,b.substitute,w,await h.sha(h.tokenFrom(req)),u.id,h.now(),w),
   h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'alerts.updated',?,? WHERE changes()=1",h.uuid(),w,u.id,u.id,b.enabled?'enabled':'disabled')
   ,...(b.cover===true?[h.sql(env,`INSERT INTO task_cover_log(revision,workspace_id,owner,substitute,starts,ends)
    SELECT revision,workspace_id,owner,substitute,starts,ends FROM daily_alert_preferences
    WHERE changes()=1 AND workspace_id=? AND owner=? AND revision=?`,w,u.id,rev)]:[])
  ]);
  if(!saved.meta.changes)throw h.err(409,'Setările sau accesul colegului s-au schimbat. Redeschide calendarul.');
  return h.json({saved:true});
 }
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 if(url.searchParams.get('mode')==='board')return todayBoard(env,u,h,url);
 const prefs=await h.first(env,'SELECT enabled,lead_days,substitute,starts,ends,revision FROM daily_alert_preferences WHERE workspace_id=? AND owner=?',w,u.id)||
  {enabled:1,lead_days:3,substitute:null,starts:null,ends:null,revision:null};
 const dates=alertWindow(new Date(),prefs.lead_days);
 const away=prefs.substitute&&prefs.starts<=dates.today&&dates.today<=prefs.ends?prefs.substitute:null;
 const rows=prefs.enabled?await h.all(env,alertSQL,w,w,w,w,away,dates.through,dates.today,dates.today):[];
 const summary={...dates,enabled:!!prefs.enabled,total:rows[0]?.total??0,overdue:rows[0]?.overdue??0,todayCount:rows[0]?.today_count??0};
 if(url.searchParams.get('mode')==='summary')return h.json(summary);
 const team=await h.all(env,'SELECT a.id,a.name FROM team_members t JOIN users a ON a.id=t.user_id AND a.workspace_id=t.workspace_id WHERE t.workspace_id=? AND t.active=1 ORDER BY a.name',w);
 const history=url.searchParams.get('mode')==='settings'?await h.all(env,`SELECT l.starts,l.ends,l.created_at,u.name,
   l.revision=? AS current_plan,(SELECT count(*) FROM task_cover_items i WHERE i.revision=l.revision) AS total,
   (SELECT count(*) FROM eligible_task_cover e WHERE e.workspace_id=l.workspace_id AND e.owner=l.owner AND ? BETWEEN e.starts AND e.ends) AS active
   FROM task_cover_log l JOIN users u ON u.id=l.substitute AND u.workspace_id=l.workspace_id
   WHERE l.workspace_id=? AND l.owner=? ORDER BY l.rowid DESC LIMIT 10`,prefs.revision,dates.today,w,u.id):[];
 return h.json({...summary,prefs,team,away,history,covered:rows[0]?.delegated??0,rows:rows.map(({kind,title,due,name,covered})=>({kind,title,due,name,covered}))});
}

// A substitute sees only the assigned task counts their existing grants allow.
export const substituteSQL=`SELECT c.id,count(*) AS pending
 FROM daily_alert_preferences p JOIN team_members m ON m.user_id=p.substitute AND m.workspace_id=p.workspace_id AND m.active=1
 JOIN team_grants g ON g.user_id=m.user_id AND g.workspace_id=m.workspace_id
 JOIN clients c ON c.workspace_id=g.workspace_id AND c.id=g.client_id
 JOIN workflow_tasks t ON t.workspace_id=c.workspace_id AND t.client_id=c.id
 WHERE p.workspace_id=? AND p.substitute=? AND p.enabled=1 AND ? BETWEEN p.starts AND p.ends
 AND t.status IN ('open','submitted') AND date(t.due_date,'+0 days')=t.due_date AND t.due_date<=date(?,'+'||p.lead_days||' days')
 GROUP BY c.id`;
