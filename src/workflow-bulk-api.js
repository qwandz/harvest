import {isCustomProfile,makeCabinetProfile,profileFromRow,CUSTOM_PROFILE_LIMIT,CUSTOM_ACTIVE_LIMIT} from './cabinet-profiles.js';
import {selectedBulkProfile} from './workflow-profiles.js';
const BODY_LIMIT=16_000;
async function readBody(req,h){
 h.ok((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()==='application/json','Cerere JSON necesară.');
 if(Number(req.headers.get('Content-Length'))>BODY_LIMIT)throw h.err(413,'Cererea este prea mare.');
 if(!req.body)throw h.err(400,'Date invalide.');
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>BODY_LIMIT){await reader.cancel();throw h.err(413,'Cererea este prea mare.')}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}catch(e){if(e.status)throw e;throw h.err(400,'Date invalide.')}finally{reader.releaseLock()}
 try{return JSON.parse(text)}catch{throw h.err(400,'Date JSON invalide.')}
}
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const profileRow=(env,h,u,id)=>h.first(env,'SELECT * FROM cabinet_workflow_profiles WHERE workspace_id=? AND id=?',u.workspace_id,id);
async function manageProfiles(req,env,u,h,p){
 h.accountant(u);
 if(req.method==='GET'&&p==='/api/tasks/profiles'){
  const rows=await h.all(env,'SELECT * FROM cabinet_workflow_profiles WHERE workspace_id=? ORDER BY archived_at IS NOT NULL,created_at DESC,id',u.workspace_id);
  return h.json({profiles:rows.map(profileFromRow),limits:{total:CUSTOM_PROFILE_LIMIT,active:CUSTOM_ACTIVE_LIMIT}});
 }
 if(req.method!=='POST')return h.json({error:'Metodă neacceptată.'},405);
 await h.limit(req,env,'cabinet-profiles-'+u.workspace_id);
 const b=await readBody(req,h),session=await h.sha(h.tokenFrom(req)),guardArgs=[session,u.id,h.now(),u.workspace_id];
 if(p==='/api/tasks/profiles/archive'){
  h.ok(b&&Object.keys(b).every(k=>['id','confirm'].includes(k))&&isCustomProfile(b.id)&&b.confirm===true,'Confirmă arhivarea profilului.');
  const old=await profileRow(env,h,u,b.id);if(!old)throw h.err(404,'Profil inexistent.');if(old.archived_at)throw h.err(409,'Profilul este deja arhivat.');
  const event=h.uuid();
  await env.DB.batch([
   h.sql(env,"UPDATE cabinet_workflow_profiles SET archived_at=CURRENT_TIMESTAMP,archive_event=? WHERE workspace_id=? AND id=? AND archived_at IS NULL AND "+ownerGuard,event,u.workspace_id,b.id,...guardArgs),
   h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,workspace_id,?,'task.profile_archive',id,'' FROM cabinet_workflow_profiles WHERE workspace_id=? AND id=? AND archive_event=?",h.uuid(),u.id,u.workspace_id,b.id,event)
  ]);
  if((await profileRow(env,h,u,b.id))?.archive_event!==event)throw h.err(409,'Profilul sau sesiunea s-a modificat.');
  return h.json({archived:true});
 }
 let prev=null;if(b?.replace_id!=null){h.ok(isCustomProfile(b.replace_id),'Versiune invalidă.');prev=profileFromRow(await profileRow(env,h,u,b.replace_id));if(!prev)throw h.err(404,'Profil inexistent.');if(prev.archived_at)throw h.err(409,'Versiunea este arhivată.');}
 let data;try{data=makeCabinetProfile(b,prev,h.uuid)}catch(e){throw h.err(400,e.message)}
 const id='custom_'+h.uuid();
 const insert="INSERT INTO cabinet_workflow_profiles(id,workspace_id,label,tasks,previous_id,created_by) SELECT ?,?,?,?,?,? WHERE "+ownerGuard+" AND (SELECT count(*) FROM cabinet_workflow_profiles WHERE workspace_id=?)<? AND ((? IS NULL AND (SELECT count(*) FROM cabinet_workflow_profiles WHERE workspace_id=? AND archived_at IS NULL)<?) OR (? IS NOT NULL AND EXISTS(SELECT 1 FROM cabinet_workflow_profiles WHERE workspace_id=? AND id=? AND archived_at IS NULL)))";
 const stmts=[h.sql(env,insert,id,u.workspace_id,data.label,JSON.stringify(data.tasks),prev?.id||null,u.id,...guardArgs,u.workspace_id,CUSTOM_PROFILE_LIMIT,prev?.id||null,u.workspace_id,CUSTOM_ACTIVE_LIMIT,prev?.id||null,u.workspace_id,prev?.id||null)];
 if(prev)stmts.push(h.sql(env,"UPDATE cabinet_workflow_profiles SET archived_at=CURRENT_TIMESTAMP,archive_event=? WHERE workspace_id=? AND id=? AND archived_at IS NULL AND EXISTS(SELECT 1 FROM cabinet_workflow_profiles WHERE workspace_id=? AND id=? AND previous_id=?)",id,u.workspace_id,prev.id,u.workspace_id,id,prev.id));
 stmts.push(h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,workspace_id,?,'task.profile_create',id,CASE WHEN previous_id IS NULL THEN 'nou' ELSE 'versiune nouă' END FROM cabinet_workflow_profiles WHERE workspace_id=? AND id=?",h.uuid(),u.id,u.workspace_id,id));
 await env.DB.batch(stmts);
 const row=await profileRow(env,h,u,id);if(!row)throw h.err(409,'Limita de profiluri a fost atinsă (10 active, 30 versiuni totale) sau versiunea ori sesiunea s-a modificat.');
 return h.json({profile:profileFromRow(row)},201);
}
export async function handleBulkWorkflow(req,env,u,h){
 const p=new URL(req.url).pathname;if(['/api/tasks/profiles','/api/tasks/profiles/archive'].includes(p))return manageProfiles(req,env,u,h,p);if(!['/api/tasks/bulk-preview','/api/tasks/bulk-template'].includes(p))return null;
 h.accountant(u);if(req.method!=='POST')return h.json({error:'Metodă neacceptată.'},405);
 await h.limit(req,env,'bulk-workflow-'+u.workspace_id);
 const b=await readBody(req,h);let plan;let custom=null;if(isCustomProfile(b?.profile)){custom=profileFromRow(await profileRow(env,h,u,b.profile));if(!custom)throw h.err(404,'Profil inexistent.');if(custom.archived_at)throw h.err(409,'Profilul a fost arhivat. Reîncarcă lista.');}try{plan=selectedBulkProfile(b,custom)}catch(e){throw h.err(400,e.message)}
 const clientIds=JSON.stringify(plan.client_ids),keys=JSON.stringify(plan.tasks.map(t=>t.key));
 const firms=await h.all(env,'SELECT id,name FROM clients WHERE workspace_id=? AND id IN (SELECT value FROM json_each(?)) ORDER BY name,id',u.workspace_id,clientIds);
 if(firms.length!==plan.client_ids.length)throw h.err(404,'Una dintre firme nu există în cabinet.');
 const expected=firms.length*plan.tasks.length;
 if(p.endsWith('/bulk-preview')){
  const prior=await h.all(env,'SELECT client_id,template_key,title,kind,due_date,status FROM workflow_tasks WHERE workspace_id=? AND period=? AND client_id IN (SELECT value FROM json_each(?)) AND template_key IN (SELECT value FROM json_each(?))',u.workspace_id,plan.period,clientIds,keys);
  const existing=new Map(prior.map(t=>[t.client_id+':'+t.template_key,t]));
  return h.json({period:plan.period,profile:plan.profile,due_date:plan.due_date,planned:expected,existing:prior.length,proposed:expected-prior.length,firms:firms.map(c=>({...c,tasks:plan.tasks.map(t=>{const old=existing.get(c.id+':'+t.key);return old?{key:t.key,title:old.title,kind:old.kind,due_date:old.due_date,status:old.status,existing:true}:{key:t.key,title:t.title,kind:t.kind,due_date:plan.due_date,status:'open',existing:false}})}))});
 }
 h.ok(b.confirm===true,'Confirmă explicit firmele, perioada și sarcinile selectate.');
 const session=await h.sha(h.tokenFrom(req)),rows=[];for(const c of firms){const audit=h.uuid();for(const t of plan.tasks)rows.push({id:h.uuid(),audit,client:c.id,key:t.key,title:t.title,kind:t.kind})}
 const payload=JSON.stringify(rows),guard="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id)) AND (SELECT count(*) FROM clients WHERE workspace_id=? AND id IN (SELECT value FROM json_each(?)))=?";
 const profileGuard=custom?" AND EXISTS(SELECT 1 FROM cabinet_workflow_profiles WHERE workspace_id=? AND id=? AND archived_at IS NULL)":"";
 const insert="INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,kind,due_date,template_key,created_by) SELECT json_extract(j.value,'$.id'),?,c.id,?,json_extract(j.value,'$.title'),json_extract(j.value,'$.kind'),?,json_extract(j.value,'$.key'),? FROM json_each(?) j JOIN clients c ON c.id=json_extract(j.value,'$.client') AND c.workspace_id=? WHERE "+guard+profileGuard+" ON CONFLICT(client_id,period,template_key) DO NOTHING";
 // One audit entry per affected firm, containing only created counts.
 const audit="INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT json_extract(j.value,'$.audit'),?,?,'task.bulk_profile',t.client_id,?||' · '||?||' · '||count(*)||' sarcini' FROM json_each(?) j JOIN workflow_tasks t ON t.id=json_extract(j.value,'$.id') AND t.workspace_id=? GROUP BY t.client_id,json_extract(j.value,'$.audit')";
 await env.DB.batch([
  h.sql(env,insert,u.workspace_id,plan.period,plan.due_date,u.id,payload,u.workspace_id,session,u.id,h.now(),u.workspace_id,u.workspace_id,clientIds,firms.length,...(custom?[u.workspace_id,custom.id]:[])),
  h.sql(env,audit,u.workspace_id,u.id,plan.profile,plan.period,payload,u.workspace_id)
 ]);
 const saved=await h.all(env,"SELECT t.client_id,count(*) AS n FROM json_each(?) j JOIN workflow_tasks t ON t.id=json_extract(j.value,'$.id') AND t.workspace_id=? GROUP BY t.client_id",payload,u.workspace_id);
 const counts=new Map(saved.map(x=>[x.client_id,x.n])),created=saved.reduce((n,x)=>n+x.n,0);
 if(!created){if(custom&&(await profileRow(env,h,u,custom.id))?.archived_at)throw h.err(409,'Profilul a fost arhivat. Reîncarcă lista.');if(!await h.first(env,'SELECT hash FROM sessions WHERE user_id=? AND hash=? AND expires>?',u.id,session,h.now()))throw h.err(401,'Sesiunea a expirat. Autentifică-te din nou.');const remaining=await h.first(env,'SELECT count(*) AS n FROM clients WHERE workspace_id=? AND id IN (SELECT value FROM json_each(?))',u.workspace_id,clientIds);if(remaining.n!==firms.length)throw h.err(409,'Portofoliul s-a modificat. Reîncarcă previzualizarea.')}
 return h.json({created,skipped:expected-created,planned:expected,firms:firms.map(c=>({id:c.id,name:c.name,created:counts.get(c.id)||0,skipped:plan.tasks.length-(counts.get(c.id)||0)}))},201);
}
