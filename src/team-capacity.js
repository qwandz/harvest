import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate} from './workflow.js';
export const TEAM_CAPACITY_LIMITS=Object.freeze({page:25,members:100,firms:50,handoverFirms:20,requests:1000,tasks:5000,minutes:44640});
const base='/api/team-capacity',L=TEAM_CAPACITY_LIMITS;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const text=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x);
const minutes=(n,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=L.minutes;
const bodyFields=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&b.confirm===true&&Object.keys(b).every(k=>keys.includes(k)||k==='confirm');
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const active="EXISTS(SELECT 1 FROM team_members tm JOIN users u ON u.id=tm.user_id AND u.workspace_id=tm.workspace_id WHERE tm.workspace_id=? AND tm.user_id=? AND tm.active=1)";
const taskScope=`FROM task_responsibilities tr JOIN workflow_tasks t ON t.id=tr.task_id AND t.workspace_id=tr.workspace_id AND t.client_id=tr.client_id
 JOIN clients c ON c.id=t.client_id AND c.workspace_id=t.workspace_id
 JOIN team_members tm ON tm.user_id=tr.assignee_user_id AND tm.workspace_id=tr.workspace_id AND tm.active=1
 JOIN team_grants g ON g.user_id=tm.user_id AND g.workspace_id=tm.workspace_id AND g.client_id=t.client_id
 LEFT JOIN team_task_estimates e ON e.workspace_id=tr.workspace_id AND e.task_id=tr.task_id AND e.client_id=tr.client_id AND e.user_id=tr.assignee_user_id AND e.assignment_revision=tr.revision`;
const taskScopeFilter="tr.workspace_id=? AND tr.assignee_user_id=? AND t.period=? AND t.status<>'cancelled'";
const sharedFirm=`SELECT c.id,c.name FROM clients c
 JOIN team_grants ga ON ga.workspace_id=c.workspace_id AND ga.client_id=c.id
 JOIN team_grants gb ON gb.workspace_id=c.workspace_id AND gb.client_id=c.id
 JOIN team_members a ON a.workspace_id=ga.workspace_id AND a.user_id=ga.user_id AND a.active=1
 JOIN team_members b ON b.workspace_id=gb.workspace_id AND b.user_id=gb.user_id AND b.active=1
 WHERE c.workspace_id=? AND ga.user_id=? AND gb.user_id=?`;
const allShared=`NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE j.value NOT IN (SELECT c.id FROM (${sharedFirm}) c))`;
const rowKeys="id,source_user_id,target_user_id,absence_start,absence_end,client_ids,note,state,review_note,revision,created_at,updated_at";
const handoverRow=r=>({...r,client_ids:JSON.parse(r.client_ids)});
export function workloadSummary(available,assigned,estimated,planned){
 return {available_minutes:available,task_count:assigned,estimated_count:estimated,unestimated_count:assigned-estimated,planned_minutes:planned,
 remaining_minutes:available===null||assigned!==estimated?null:available-planned,
 overloaded:available===null?null:planned>available?true:assigned!==estimated?null:false};
}
export function validHandover(b){
 return uuid(b.source_user_id)&&uuid(b.target_user_id)&&b.source_user_id!==b.target_user_id&&validDueDate(b.absence_start)&&validDueDate(b.absence_end)&&b.absence_end>=b.absence_start&&Date.parse(b.absence_end)-Date.parse(b.absence_start)<=365*86400000&&text(b.note,500)&&Array.isArray(b.client_ids)&&b.client_ids.length>=1&&b.client_ids.length<=L.handoverFirms&&new Set(b.client_ids).size===b.client_ids.length&&b.client_ids.every(uuid);
}
async function requireMember(env,u,h,id){if(!await h.first(env,'SELECT 1 AS ok WHERE '+active,u.workspace_id,id))throw h.err(404,'Colaborator activ indisponibil.')}
async function write(env,u,h,stmt,event,id,revision,table,where,args,create=false){
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,id);
 try{const results=await env.DB.batch([stmt,audit]);if(results?.[0]?.meta?.changes===0)throw h.err(409,'Revizia, accesul sau limita s-a schimbat. Reîncarcă.')}catch(e){if(/handover_guard|handover_immutable|UNIQUE constraint failed: team_|CHECK constraint failed/.test(String(e.message)))throw h.err(409,'Revizia sau limita s-a schimbat.');throw e}
 const current=await h.first(env,'SELECT revision FROM '+table+' WHERE workspace_id=? AND '+where,u.workspace_id,...args);
 if(current?.revision!==revision)throw h.err(409,'Revizia sau accesul s-a schimbat. Reîncarcă.');
 return h.json({revision},create?201:200);
}
export async function handleTeamCapacity(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()],ws=u?.workspace_id;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);if(u.role!=='accountant')throw h.err(403,'Doar titularul cabinetului.');
 const only=(...allow)=>keys.every(k=>allow.includes(k)&&q.getAll(k).length===1),after=q.get('after')||'',page=rows=>({rows:rows.slice(0,L.page),next:rows.length>L.page?rows[L.page-1].id:null});
 if(m==='GET'&&p===base+'/members'){
  h.ok(only(),'Parametri nevalizi.');
  const members=await h.all(env,'SELECT tm.user_id AS id,u.name FROM team_members tm JOIN users u ON u.id=tm.user_id AND u.workspace_id=tm.workspace_id WHERE tm.workspace_id=? AND tm.active=1 ORDER BY u.name,tm.user_id LIMIT 101',ws);
  if(members.length>L.members)throw h.err(409,'Limita colaboratorilor a fost depășită.');
  return h.json({members,limits:L});
 }
 if(m==='GET'&&p===base+'/firms'){
  const source=q.get('source'),target=q.get('target');h.ok(only('source','target')&&uuid(source)&&uuid(target)&&source!==target,'Alege doi colaboratori diferiți.');
  await requireMember(env,u,h,source);await requireMember(env,u,h,target);
  const firms=await h.all(env,sharedFirm+' ORDER BY c.name,c.id LIMIT 51',ws,source,target);
  if(firms.length>L.firms)throw h.err(409,'Limita firmelor a fost depășită.');
  return h.json({firms});
 }
 if(m==='GET'&&p===base){
  const user=q.get('member'),period=q.get('period');h.ok(only('member','period','after')&&uuid(user)&&validPeriod(period)&&(!after||uuid(after)),'Alege colaboratorul, luna și pagina.');
  await requireMember(env,u,h,user);
  const r=await h.first(env,`WITH scoped AS(SELECT t.id,t.title,t.status,t.client_id,c.name AS client_name,t.period,tr.revision AS assignment_revision,e.revision AS estimate_revision,e.minutes ${taskScope} WHERE ${taskScopeFilter} LIMIT 5001),
  stats AS(SELECT count(*) AS assigned,count(minutes) AS estimated,coalesce(sum(minutes),0) AS planned FROM scoped),
  paged AS(SELECT * FROM scoped WHERE id>? ORDER BY id LIMIT 26)
  SELECT assigned,estimated,planned,
  (SELECT available_minutes FROM team_month_capacity WHERE workspace_id=? AND user_id=? AND period=?) AS available,
  (SELECT revision FROM team_month_capacity WHERE workspace_id=? AND user_id=? AND period=?) AS capacity_revision,
  (SELECT json_group_array(json_object('id',id,'title',title,'status',status,'client_id',client_id,'client_name',client_name,'period',period,'assignment_revision',assignment_revision,'estimate_revision',estimate_revision,'minutes',minutes)) FROM paged) AS task_rows
  FROM stats`,ws,user,period,after,ws,user,period,ws,user,period);
  if(r.assigned>L.tasks)throw h.err(409,'Peste 5.000 de sarcini pentru colaborator și lună; totalul nu este afișat.');
  return h.json({member:user,period,capacity_revision:r.capacity_revision,summary:workloadSummary(r.available,r.assigned,r.estimated,r.planned),...page(JSON.parse(r.task_rows))});
 }
 if(m==='GET'&&p===base+'/handovers'){
  h.ok(only('after')&&(!after||uuid(after)),'Cursor nevalid.');
  const rows=await h.all(env,'SELECT '+rowKeys+' FROM team_handover_requests WHERE workspace_id=? AND id>? ORDER BY id LIMIT 26',ws,after);
  return h.json(page(rows.map(handoverRow)));
 }
 const review=p.match(/^\/api\/team-capacity\/handovers\/([a-f0-9-]{36})\/(review|history)$/);
 if(review&&m==='GET'&&review[2]==='history'){
  h.ok(only()&&uuid(review[1]),'Cerere nevalidă.');
  if(!await h.first(env,'SELECT id FROM team_handover_requests WHERE workspace_id=? AND id=?',ws,review[1]))throw h.err(404,'Cerere inexistentă.');
  return h.json({versions:await h.all(env,'SELECT version_no,state,review_note,changed_at,changed_by,revision FROM team_handover_history WHERE workspace_id=? AND request_id=? ORDER BY version_no LIMIT 2',ws,review[1])});
 }
 h.ok(only(),'Parametri nevalizi.');
 if(m!=='POST'||![base+'/availability',base+'/estimates',base+'/handovers'].includes(p)&&!(review&&review[2]==='review'))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'team-capacity-'+ws);
 const b=await readBoundedJSON(req,h.err,8192),revision=h.uuid(),sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),ws];let stmt;
 if(p===base+'/availability'){
  h.ok(bodyFields(b,['member','period','available_minutes','revision'])&&uuid(b.member)&&validPeriod(b.period)&&minutes(b.available_minutes)&&(b.revision===null||uuid(b.revision)),'Confirmă colaboratorul, luna, minutele disponibile și revizia.');
  await requireMember(env,u,h,b.member);
  if(b.revision===null)stmt=h.sql(env,'INSERT INTO team_month_capacity(workspace_id,user_id,period,available_minutes,revision,changed_by) SELECT ?,?,?,?,?,? WHERE '+session+' AND '+active,ws,b.member,b.period,b.available_minutes,revision,u.id,...sa,ws,b.member);
  else stmt=h.sql(env,'UPDATE team_month_capacity SET available_minutes=?,revision=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND user_id=? AND period=? AND revision=? AND '+session+' AND '+active,b.available_minutes,revision,u.id,ws,b.member,b.period,b.revision,...sa,ws,b.member);
  return write(env,u,h,stmt,'team.capacity_planned',b.member,revision,'team_month_capacity','user_id=? AND period=?',[b.member,b.period],b.revision===null);
 }
 if(p===base+'/estimates'){
  h.ok(bodyFields(b,['task_id','member','period','minutes','assignment_revision','revision'])&&uuid(b.task_id)&&uuid(b.member)&&validPeriod(b.period)&&minutes(b.minutes)&&uuid(b.assignment_revision)&&(b.revision===null||uuid(b.revision)),'Confirmă sarcina, responsabilul, luna și minutele estimate.');
  const filter=taskScopeFilter+' AND tr.task_id=? AND tr.revision=?',args=[ws,b.member,b.period,b.task_id,b.assignment_revision];
  const current=await h.first(env,'SELECT t.client_id,e.revision AS estimate_revision '+taskScope+' WHERE '+filter,...args);
  if(!current)throw h.err(404,'Sarcină atribuită indisponibilă.');
  if(current.estimate_revision!==b.revision)throw h.err(409,'Estimarea s-a modificat.');
  // A stale estimate from an earlier assignment is replaced only if the current assignment still matches.
  stmt=h.sql(env,`INSERT INTO team_task_estimates(workspace_id,task_id,client_id,user_id,assignment_revision,minutes,revision,changed_by)
  SELECT ?,?,?,?,?,?,?,? WHERE ${session} AND EXISTS(SELECT 1 ${taskScope} WHERE ${filter} AND e.revision IS ?)
  ON CONFLICT(workspace_id,task_id) DO UPDATE SET client_id=excluded.client_id,user_id=excluded.user_id,assignment_revision=excluded.assignment_revision,minutes=excluded.minutes,revision=excluded.revision,changed_by=excluded.changed_by,updated_at=CURRENT_TIMESTAMP`,ws,b.task_id,current.client_id,b.member,b.assignment_revision,b.minutes,revision,u.id,...sa,...args,b.revision);
  return write(env,u,h,stmt,'team.task_estimated',b.task_id,revision,'team_task_estimates','task_id=?',[b.task_id],b.revision===null);
 }
 if(p===base+'/handovers'){
  h.ok(bodyFields(b,['source_user_id','target_user_id','absence_start','absence_end','client_ids','note'])&&validHandover(b),'Confirmă absența (maximum 366 zile), doi colaboratori și 1–20 firme comune, cu notă privată.');
  const id=h.uuid(),ids=JSON.stringify(b.client_ids),sharedArgs=[ids,ws,b.source_user_id,b.target_user_id];
  stmt=h.sql(env,`INSERT INTO team_handover_requests(id,workspace_id,source_user_id,target_user_id,absence_start,absence_end,client_ids,note,revision,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${session} AND ${allShared} AND (SELECT count(*) FROM team_handover_requests WHERE workspace_id=?)<1000`,id,ws,b.source_user_id,b.target_user_id,b.absence_start,b.absence_end,ids,b.note.trim(),revision,u.id,u.id,...sa,...sharedArgs,ws);
  return write(env,u,h,stmt,'team.handover_requested',id,revision,'team_handover_requests','id=?',[id],true);
 }
 const id=review[1];
 h.ok(uuid(id)&&bodyFields(b,['revision','state','review_note'])&&uuid(b.revision)&&['approved','rejected'].includes(b.state)&&text(b.review_note,500),'Confirmă decizia și nota de revizuire.');
 const row=await h.first(env,'SELECT '+rowKeys+' FROM team_handover_requests WHERE workspace_id=? AND id=?',ws,id);
 if(!row)throw h.err(404,'Cerere inexistentă.');if(row.state!=='pending'||row.revision!==b.revision)throw h.err(409,'Cererea a fost deja revizuită.');
 // Approval requires every selected firm and both active grants at commit time. Rejection never grants access.
 stmt=h.sql(env,`UPDATE team_handover_requests SET state=?,review_note=?,revision=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND id=? AND state='pending' AND revision=? AND ${session} AND (?='rejected' OR ${allShared})`,b.state,b.review_note.trim(),revision,u.id,ws,id,b.revision,...sa,b.state,row.client_ids,ws,row.source_user_id,row.target_user_id);
 return write(env,u,h,stmt,'team.handover_reviewed',id,revision,'team_handover_requests','id=?',[id]);
}
