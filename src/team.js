import {staffFunding} from './funding.js';
import {substituteSQL} from './daily-alerts.js';
import {accountingDay} from './workflow.js';
import {readBoundedJSON,REQUEST_LIMITS} from './request-limits.js';
// Fail-closed collaborator access. Never dispatch collaborators to legacy
// accountant/client routes. Account/MFA helpers authorize self-only operations.
const self=new Set(['GET /api/me','POST /api/logout','GET /api/account/sessions','POST /api/account/password','POST /api/account/sessions/revoke','GET /api/mfa/status','POST /api/mfa/start','POST /api/mfa/enable','POST /api/mfa/disable','POST /api/mfa/recovery']);
const staffReads=new Set(['GET /api/staff/clients','GET /api/staff/documents','GET /api/staff/tasks','GET /api/staff/funding']);
const filePattern=/^\/api\/staff\/documents\/([a-f0-9-]+)\/file$/;
export function allowedStaffRoute(p,m){return self.has(m+' '+p)||staffReads.has(m+' '+p)||(m==='GET'&&filePattern.test(p))}
const body=(req,h)=>readBoundedJSON(req,h.err,REQUEST_LIMITS.auth);
const grantSQL='JOIN team_grants g ON g.client_id=c.id AND g.workspace_id=c.workspace_id JOIN team_members tm ON tm.user_id=g.user_id AND tm.workspace_id=g.workspace_id AND tm.active=1';
const scopeArgs=(u,client)=>[u.workspace_id,u.id,client];
async function granted(env,u,client,h){
 const c=await h.first(env,'SELECT c.id,c.name,c.cui FROM clients c '+grantSQL+' WHERE c.workspace_id=? AND g.user_id=? AND c.id=?',...scopeArgs(u,client));
 if(!c)throw h.err(404,'Firma nu este atribuită contului tău.');return c;
}
async function validatedClients(env,u,value,h,required=false){
 h.ok(Array.isArray(value)&&value.length<51&&(!required||value.length>0)&&new Set(value).size===value.length&&value.every(x=>typeof x==='string'&&x.length>0&&x.length<=80),'Selectează până la 50 de firme distincte.');
 for(const id of value)await h.checkClient(env,u,id);return value;
}
const actorAudit=(h,env,u,action,target,condition,args)=>h.sql(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE '+condition,h.uuid(),u.workspace_id,u.id,action,target,'',...args);
export async function redeemTeam(req,env,h){
 if(await h.me(req,env))throw h.err(409,'Deconectează-te înainte de activarea contului.');
 await h.limit(req,env,'team-redeem');const b=await body(req,h);
 h.ok(typeof b.code==='string'&&/^[a-f0-9]{64}$/.test(b.code),'Invitație invalidă.');
 const hash=await h.sha(b.code),i=await h.first(env,"SELECT id,workspace_id,email FROM team_invites WHERE hash=? AND state='pending' AND expires>?",hash,h.now());
 if(!i)throw h.err(400,'Invitație invalidă sau expirată.');
 const alias=h.username(b.username),name=h.clean(b.name,100);
 h.ok(name&&h.validUsername(alias)&&h.passwordOk(b.password)&&b.password===b.password_confirmation,'Completează numele, utilizatorul și parolele identice (12–128 de caractere).');
 if(await h.first(env,'SELECT id FROM users WHERE email=? OR username=?',i.email,alias))throw h.err(409,'Contul sau utilizatorul există deja.');
 const id=h.uuid(),revision=h.uuid(),password=await h.pwhash(b.password);
 try{await env.DB.batch([
  h.sql(env,"UPDATE team_invites SET state='redeemed',claimed_user_id=? WHERE id=? AND hash=? AND state='pending' AND expires>?",id,i.id,hash,h.now()),
  h.sql(env,"INSERT INTO users(id,workspace_id,email,username,name,role,password_hash) SELECT ?,workspace_id,email,?,?,'client',? FROM team_invites WHERE id=? AND state='redeemed' AND claimed_user_id=?",id,alias,name,password,i.id,id),
  h.sql(env,'INSERT INTO team_members(user_id,workspace_id,revision) SELECT id,workspace_id,? FROM users WHERE id=? AND client_id IS NULL AND role=\'client\'',revision,id),
  h.sql(env,'INSERT INTO team_grants(user_id,workspace_id,client_id) SELECT tm.user_id,tm.workspace_id,g.client_id FROM team_members tm JOIN team_invites i ON i.claimed_user_id=tm.user_id AND i.workspace_id=tm.workspace_id JOIN team_invite_grants g ON g.invitation_id=i.id WHERE tm.user_id=? AND i.id=?',id,i.id),
  h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,workspace_id,user_id,'team.joined',user_id,'' FROM team_members WHERE user_id=?",h.uuid(),id)
 ])}catch(e){if(await h.first(env,'SELECT id FROM users WHERE email=? OR username=?',i.email,alias))throw h.err(409,'Contul sau utilizatorul există deja.');throw e}
 if(!await h.first(env,'SELECT user_id FROM team_members WHERE user_id=? AND workspace_id=? AND active=1',id,i.workspace_id))throw h.err(409,'Invitația nu mai este disponibilă.');
 return h.login(req,env,{id,workspace_id:i.workspace_id,email:i.email,username:alias,name,role:'collaborator',client_id:null},password,'');
}
export async function handleTeam(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method;
 if(u.role==='collaborator'){
  if(!allowedStaffRoute(p,m))throw h.err(403,'Accesul colaboratorului este limitat la firmele atribuite.');
  if(p==='/api/staff/clients'&&m==='GET'){
   const clients=await h.all(env,'SELECT c.id,c.name,c.cui FROM clients c '+grantSQL+' WHERE c.workspace_id=? AND g.user_id=? ORDER BY c.name LIMIT 100',u.workspace_id,u.id);
   if(url.searchParams.get('coverage')!=='1')return h.json({clients});
   const today=accountingDay(),rows=await h.all(env,substituteSQL,u.workspace_id,u.id,today,today);
   const pending=new Map(rows.map(x=>[x.id,x.pending]));
   return h.json({clients:clients.map(c=>({...c,cover:pending.get(c.id)||0}))});
  }
  if((p==='/api/staff/documents'||p==='/api/staff/tasks')&&m==='GET'){
   const c=await granted(env,u,url.searchParams.get('client'),h),after=url.searchParams.get('after')||'';
   h.ok(after.length<=80,'Cursor invalid.');
   const documents=p.endsWith('/documents'),cols=documents?"d.id,d.name,d.kind,d.status,d.created_at,d.intake_period,CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data)<>'object' THEN 'invalid_json' END ELSE 'invalid_json' END AS data_issue":'d.id,d.period,d.title,d.kind,d.due_date,d.status,EXISTS(SELECT 1 FROM task_responsibilities tr WHERE tr.task_id=d.id AND tr.workspace_id=d.workspace_id AND tr.client_id=d.client_id AND tr.assignee_user_id=g.user_id AND tm.active=1) AS assigned_to_me';
   const source=documents?'documents':'workflow_tasks';
   const cover=!documents&&url.searchParams.get('coverage')==='1';
   const extra=cover?',(SELECT e.ends FROM eligible_task_cover e WHERE e.workspace_id=d.workspace_id AND e.client_id=d.client_id AND e.task_id=d.id AND e.substitute=g.user_id AND ? BETWEEN e.starts AND e.ends) AS cover_until':'';
   const rows=await h.all(env,'SELECT '+cols+extra+' FROM '+source+' d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id '+grantSQL+' WHERE c.workspace_id=? AND g.user_id=? AND c.id=? AND d.id>? ORDER BY d.id LIMIT 101',...(cover?[accountingDay()]:[]),...scopeArgs(u,c.id),after);
   return h.json({rows:rows.slice(0,100),next:rows.length>100?rows[99].id:null});
  }
  if(p==='/api/staff/funding'&&m==='GET'){const c=await granted(env,u,url.searchParams.get('client'),h);return h.json({rows:await staffFunding(env,h,u.workspace_id,c.id)})}
  const file=filePattern.exec(p);
  if(file&&m==='GET'){
   const d=await h.first(env,'SELECT d.id,d.client_id,d.workspace_id,d.object_key,d.name,d.mime FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id '+grantSQL+' WHERE c.workspace_id=? AND g.user_id=? AND d.id=?',u.workspace_id,u.id,file[1]);
   if(!d||d.object_key!==d.workspace_id+'/'+d.client_id+'/'+d.id)throw h.err(404,'Document inexistent sau indisponibil.');
   await h.limit(req,env,'team-document-download-'+u.id);
   const f=await env.FILES.get(d.object_key);if(!f)throw h.err(404,'Original indisponibil.');
   const current=await h.sha(h.tokenFrom(req));
   const recorded=await h.first(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM team_grants g JOIN team_members tm ON tm.user_id=g.user_id AND tm.workspace_id=g.workspace_id AND tm.active=1 JOIN sessions s ON s.user_id=g.user_id WHERE g.workspace_id=? AND g.user_id=? AND g.client_id=? AND s.hash=? AND s.expires>?) RETURNING id',h.uuid(),u.workspace_id,u.id,'team.document_downloaded',d.id,'',u.workspace_id,u.id,d.client_id,current,h.now());
   if(!recorded){await f.body?.cancel?.().catch(()=>{});throw h.err(404,'Document inexistent sau indisponibil.');}
   return new Response(f.body,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(d.name),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':'sandbox'}});
  }
  return null; // Known self-only routes handled before this dispatcher.
 }
 const ownerRoutes=new Set(['/api/team','/api/team/invite','/api/team/invite/revoke','/api/team/assign','/api/team/disable']);
 if(!ownerRoutes.has(p)){if(p.startsWith('/api/staff/'))throw h.err(403,'Doar colaboratorii autorizați au acces.');return null;}
 h.accountant(u);
 const current=await h.sha(h.tokenFrom(req)),session='EXISTS(SELECT 1 FROM sessions WHERE hash=? AND user_id=? AND expires>?)',sessionArgs=()=>[current,u.id,h.now()];
 if(p==='/api/team'&&m==='GET'){
  const members=await h.all(env,'SELECT tm.user_id AS id,tm.active,tm.revision,tm.created_at,u.name,u.username,u.email FROM team_members tm JOIN users u ON u.id=tm.user_id AND u.workspace_id=tm.workspace_id WHERE tm.workspace_id=? ORDER BY tm.created_at DESC LIMIT 100',u.workspace_id);
  const grants=await h.all(env,'SELECT g.user_id,g.client_id,c.name FROM team_grants g JOIN clients c ON c.id=g.client_id AND c.workspace_id=g.workspace_id WHERE g.workspace_id=?',u.workspace_id);
  const invitations=await h.all(env,"SELECT id,email,expires FROM team_invites WHERE workspace_id=? AND state='pending' AND expires>? ORDER BY expires DESC LIMIT 20",u.workspace_id,h.now());
  const invitationGrants=await h.all(env,"SELECT g.invitation_id,c.id AS client_id,c.name FROM team_invite_grants g JOIN team_invites i ON i.id=g.invitation_id JOIN clients c ON c.id=g.client_id AND c.workspace_id=i.workspace_id WHERE i.workspace_id=? AND i.state='pending' AND i.expires>?",u.workspace_id,h.now());
  return h.json({members:members.map(x=>({...x,grants:grants.filter(g=>g.user_id===x.id)})),invitations:invitations.map(x=>({...x,grants:invitationGrants.filter(g=>g.invitation_id===x.id)})),max_staff:u.access_mode==='pilot'?3:100});
 }
 if(m!=='POST'||p==='/api/team')return h.json({error:'Metodă neacceptată.'},405);
 await h.limit(req,env,'team-manage-'+u.id);const b=await body(req,h);h.ok(b.confirm===true,'Confirmă operațiunea.');
 if(p==='/api/team/invite'){
  await h.limit(req,env,'team-invite-'+u.workspace_id);
  const clients=await validatedClients(env,u,b.client_ids,h,true),pilot=u.access_mode==='pilot',id=h.uuid(),token=h.rand(),hash=await h.sha(token),email=pilot?'staff-'+id+'@example.invalid':h.email(b.email);
  h.ok(h.validEmail(email),'Email valid obligatoriu.');
  if(await h.first(env,'SELECT id FROM users WHERE email=?',email))throw h.err(409,'Acest email are deja un cont.');
  const n=h.now(),cap=pilot?3:100,inviteCap=pilot?3:20,lifetime=pilot?12:1000;
  await env.DB.batch([
   h.sql(env,"INSERT INTO team_invites(id,hash,workspace_id,email,expires) SELECT ?,?,?,?,? WHERE "+session+" AND (SELECT COUNT(*) FROM team_members WHERE workspace_id=?)+(SELECT COUNT(*) FROM team_invites WHERE workspace_id=? AND state='pending' AND expires>?)<? AND (SELECT COUNT(*) FROM team_invites WHERE workspace_id=? AND state='pending' AND expires>?)<? AND (SELECT COUNT(*) FROM team_invites WHERE workspace_id=?)<? AND NOT EXISTS(SELECT 1 FROM team_invites WHERE workspace_id=? AND email=? AND state='pending' AND expires>?)",id,hash,u.workspace_id,email,n+604800,...sessionArgs(),u.workspace_id,u.workspace_id,n,cap,u.workspace_id,n,inviteCap,u.workspace_id,lifetime,u.workspace_id,email,n),
   ...clients.map(c=>h.sql(env,'INSERT INTO team_invite_grants(invitation_id,client_id) SELECT id,? FROM team_invites WHERE id=? AND workspace_id=?',c,id,u.workspace_id)),
   actorAudit(h,env,u,'team.invited',id,'EXISTS(SELECT 1 FROM team_invites WHERE id=? AND workspace_id=?)',[id,u.workspace_id])
  ]);
  if(!await h.first(env,'SELECT id FROM team_invites WHERE id=? AND workspace_id=?',id,u.workspace_id))throw h.err(409,'Limita de colaboratori/invitații a fost atinsă sau există deja o invitație activă.');
  return h.json({link:url.origin+'/#team-invite='+token,expires_days:7},201);
 }
 if(p==='/api/team/invite/revoke'){
  const invite=await h.first(env,"SELECT id FROM team_invites WHERE id=? AND workspace_id=? AND state='pending' AND expires>?",String(b.invitation_id??'').slice(0,80),u.workspace_id,h.now());
  if(!invite)throw h.err(404,'Invitație inexistentă.');
  await env.DB.batch([h.sql(env,"UPDATE team_invites SET state='revoked' WHERE id=? AND workspace_id=? AND state='pending' AND "+session,invite.id,u.workspace_id,...sessionArgs()),actorAudit(h,env,u,'team.invite_revoked',invite.id,'changes()=1',[])]);
  return h.json({ok:true});
 }
 const member=await h.first(env,'SELECT user_id,revision,active FROM team_members WHERE user_id=? AND workspace_id=?',String(b.user_id??'').slice(0,80),u.workspace_id);
 if(!member)throw h.err(404,'Colaborator inexistent.');
 if(!member.active||member.revision!==b.revision)throw h.err(409,'Accesul s-a modificat. Reîncarcă lista.');
 const rev=h.uuid(),guard='EXISTS(SELECT 1 FROM team_members WHERE user_id=? AND workspace_id=? AND revision=?)',args=[member.user_id,u.workspace_id,rev];
 const disabled=p==='/api/team/disable',clients=disabled?[]:await validatedClients(env,u,b.client_ids,h);
 await env.DB.batch([
  h.sql(env,'UPDATE team_members SET revision=?'+(disabled?',active=0':'')+' WHERE user_id=? AND workspace_id=? AND active=1 AND revision=? AND '+session,rev,member.user_id,u.workspace_id,member.revision,...sessionArgs()),
  h.sql(env,'DELETE FROM team_grants WHERE user_id=? AND workspace_id=? AND '+guard,member.user_id,u.workspace_id,...args),
  ...clients.map(c=>h.sql(env,'INSERT INTO team_grants(user_id,workspace_id,client_id) SELECT user_id,workspace_id,? FROM team_members WHERE user_id=? AND workspace_id=? AND revision=? AND active=1',c,...args)),
  ...(disabled?[h.sql(env,'DELETE FROM sessions WHERE user_id=? AND '+guard,member.user_id,...args)]:[]),
  actorAudit(h,env,u,disabled?'team.disabled':'team.assigned',member.user_id,guard,args)
 ]);
 if(!await h.first(env,'SELECT user_id FROM team_members WHERE user_id=? AND workspace_id=? AND revision=?',...args))throw h.err(409,'Accesul s-a modificat. Reîncarcă lista.');
 return h.json({ok:true});
}
