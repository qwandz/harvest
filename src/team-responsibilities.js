import {readBoundedJSON} from './request-limits.js';
import {validPeriod} from './workflow.js';

export const RESPONSIBILITY_LIMITS=Object.freeze({page:25,candidates:100});
const base='/api/team-responsibilities';
const id=x=>typeof x==='string'&&x.length>0&&x.length<=80&&!/[\u0000-\u001f\u007f]/.test(x);
const revision=x=>x===null||(typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x));
const roleModes=['firms','tasks'];
const eligible=(user,client,workspace)=>`EXISTS(SELECT 1 FROM team_grants g JOIN team_members tm ON tm.user_id=g.user_id AND tm.workspace_id=g.workspace_id AND tm.active=1 JOIN users tu ON tu.id=tm.user_id AND tu.workspace_id=tm.workspace_id AND tu.role='client' AND tu.client_id IS NULL WHERE g.user_id=${user} AND g.client_id=${client} AND g.workspace_id=${workspace})`;
const ownerSession="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const candidates=`(SELECT json_group_array(json_object('id',id,'name',name)) FROM (SELECT tu.id,substr(tu.name,1,160) AS name FROM team_grants g JOIN team_members tm ON tm.user_id=g.user_id AND tm.workspace_id=g.workspace_id AND tm.active=1 JOIN users tu ON tu.id=tm.user_id AND tu.workspace_id=tm.workspace_id AND tu.role='client' AND tu.client_id IS NULL WHERE g.client_id=c.id AND g.workspace_id=c.workspace_id ORDER BY tu.name,tu.id LIMIT ${RESPONSIBILITY_LIMITS.candidates+1})) AS candidates_json`;
const state=(user,valid)=>user===null||user===undefined?'unassigned':valid?'active':'unavailable';
export function projectResponsibility(row,mode){
 const validCandidates=JSON.parse(row.candidates_json||'[]'),over_limit=validCandidates.length>RESPONSIBILITY_LIMITS.candidates;
 const result={id:row.id,client_id:row.client_id,client_name:row.client_name,revision:row.revision??null,updated_at:row.updated_at??null,candidates:over_limit?[]:validCandidates,candidates_over_limit:over_limit};
 if(mode==='firms')return {...result,primary_user_id:row.primary_user_id??null,primary_state:state(row.primary_user_id,row.primary_valid),backup_user_id:row.backup_user_id??null,backup_state:state(row.backup_user_id,row.backup_valid)};
 return {...result,title:row.title,period:row.period,status:row.status,due_date:row.due_date,assignee_user_id:row.assignee_user_id??null,assignee_state:state(row.assignee_user_id,row.assignee_valid)};
}
function shape(b,keys){return Object.keys(b).length===keys.length&&keys.every(k=>Object.hasOwn(b,k))}
export async function handleTeamResponsibilities(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(p!==base)throw h.err(404,'Operațiune inexistentă.');
 const sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 if(!await h.first(env,'SELECT 1 AS ok WHERE '+ownerSession,...sa))throw h.err(403,'Sesiune de cabinet indisponibilă.');
 if(m==='GET'){
  const mode=q.get('mode'),client=q.get('client')||'',after=q.get('after')||'',period=q.get('period')||'';
  h.ok(roleModes.includes(mode)&&(!client||id(client))&&(!after||id(after))&&(!period||(mode==='tasks'&&validPeriod(period)))&&[...q.keys()].every(k=>['mode','client','after','period'].includes(k)&&q.getAll(k).length===1),'Filtre nevalide.');
  if(client)await h.checkClient(env,u,client);
  const firms=mode==='firms';
  const projection=firms?`c.id,c.id AS client_id,r.primary_user_id,r.backup_user_id,${eligible('r.primary_user_id','c.id','c.workspace_id')} AS primary_valid,${eligible('r.backup_user_id','c.id','c.workspace_id')} AS backup_valid`:`t.id,c.id AS client_id,substr(t.title,1,240) AS title,t.period,t.status,t.due_date,r.assignee_user_id,${eligible('r.assignee_user_id','c.id','c.workspace_id')} AS assignee_valid`;
  const source=firms?'clients c LEFT JOIN firm_responsibilities r ON r.client_id=c.id AND r.workspace_id=c.workspace_id':'workflow_tasks t JOIN clients c ON c.id=t.client_id AND c.workspace_id=t.workspace_id LEFT JOIN task_responsibilities r ON r.task_id=t.id AND r.client_id=c.id AND r.workspace_id=c.workspace_id';
  const key=firms?'c.id':'t.id';
  const rows=await h.all(env,`SELECT ${projection},substr(c.name,1,160) AS client_name,r.revision,r.updated_at,${candidates} FROM ${source} WHERE c.workspace_id=? AND (?='' OR c.id=?) AND ${key}>? ${firms?'':"AND (?='' OR t.period=?)"} AND ${ownerSession} ORDER BY ${key} LIMIT ${RESPONSIBILITY_LIMITS.page+1}`,u.workspace_id,client,client,after,...(firms?[]:[period,period]),...sa);
  return h.json({mode,client,period,rows:rows.slice(0,RESPONSIBILITY_LIMITS.page).map(r=>projectResponsibility(r,mode)),next:rows.length>RESPONSIBILITY_LIMITS.page?rows[RESPONSIBILITY_LIMITS.page-1].id:null,limits:RESPONSIBILITY_LIMITS});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');
 h.ok(![...q.keys()].length,'Parametri nevalizi.');
 await h.limit(req,env,'team-responsibilities-'+u.id);
 const b=await readBoundedJSON(req,h.err,4096),firms=b.mode==='firms';
 const valueKeys=firms?['primary_user_id','backup_user_id']:['assignee_user_id'];
 h.ok(roleModes.includes(b.mode)&&shape(b,['mode','client_id','target_id','revision','confirm',...valueKeys])&&id(b.client_id)&&id(b.target_id)&&revision(b.revision)&&b.confirm===true&&valueKeys.every(k=>b[k]===null||id(b[k]))&&(!firms||b.target_id===b.client_id)&&(!firms||b.primary_user_id===null||b.primary_user_id!==b.backup_user_id),'Confirmă responsabilitatea și alege persoane distincte, deja autorizate.');
 const client=b.client_id,target=b.target_id,table=firms?'firm_responsibilities':'task_responsibilities',key=firms?'client_id':'task_id',next=h.uuid();
 await h.checkClient(env,u,client);
 if(!firms){
  const task=await h.first(env,'SELECT id,status FROM workflow_tasks WHERE id=? AND workspace_id=? AND client_id=?',target,u.workspace_id,client);
  if(!task)throw h.err(404,'Sarcină inexistentă.');
  if(b.assignee_user_id!==null&&!['open','submitted'].includes(task.status))throw h.err(409,'Sarcina închisă nu permite atribuiri noi.');
 }
 // Grant, entity scope, owner session and revision are checked again in the
 // atomic write. Clearing stale metadata is explicit and never deletes grants.
 const guards=['EXISTS(SELECT 1 FROM clients WHERE id=? AND workspace_id=?)',ownerSession];
 const args=[client,u.workspace_id,...sa];
 if(!firms){guards.push("EXISTS(SELECT 1 FROM workflow_tasks WHERE id=? AND workspace_id=? AND client_id=?"+(b.assignee_user_id===null?'':" AND status IN ('open','submitted')")+")");args.push(target,u.workspace_id,client)}
 for(const k of valueKeys)if(b[k]!==null){guards.push(eligible('?','?','?'));args.push(b[k],client,u.workspace_id)}
 const values=valueKeys.map(k=>b[k]);let stmt;
 if(b.revision===null){
  const cols=[...(firms?['client_id']:['task_id','client_id']),'workspace_id',...valueKeys,'revision','changed_by'],data=[...(firms?[client]:[target,client]),u.workspace_id,...values,next,u.id];
  stmt=h.sql(env,`INSERT INTO ${table}(${cols.join(',')}) SELECT ${cols.map(()=>'?').join(',')} WHERE ${guards.join(' AND ')} ON CONFLICT(${key}) DO NOTHING`,...data,...args);
 }else{
  stmt=h.sql(env,`UPDATE ${table} SET ${valueKeys.map(k=>k+'=?').join(',')},revision=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE ${key}=? AND client_id=? AND workspace_id=? AND revision=? AND ${guards.join(' AND ')}`,...values,next,u.id,target,client,u.workspace_id,b.revision,...args);
 }
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,firms?'team.firm_responsibility':'team.task_responsibility',target);
 try{await env.DB.batch([stmt,audit])}catch(e){if(/responsibility_scope|constraint failed/i.test(String(e.message)))throw h.err(409,'Responsabilitate indisponibilă. Reîncarcă lista și verifică accesul.');throw e}
 const saved=await h.first(env,`SELECT revision FROM ${table} WHERE ${key}=? AND workspace_id=? AND client_id=?`,target,u.workspace_id,client);
 if(!saved||saved.revision!==next)throw h.err(409,'Revizia, accesul sau sesiunea s-a modificat. Reîncarcă lista.');
 return h.json({revision:next},b.revision===null?201:200);
}
