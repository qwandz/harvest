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
export async function handleBulkWorkflow(req,env,u,h){
 const p=new URL(req.url).pathname;if(!['/api/tasks/bulk-preview','/api/tasks/bulk-template'].includes(p))return null;
 h.accountant(u);if(req.method!=='POST')return h.json({error:'Metodă neacceptată.'},405);
 await h.limit(req,env,'bulk-workflow-'+u.workspace_id);
 const b=await readBody(req,h);let plan;try{plan=selectedBulkProfile(b)}catch(e){throw h.err(400,e.message)}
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
 const insert="INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,kind,due_date,template_key,created_by) SELECT json_extract(j.value,'$.id'),?,c.id,?,json_extract(j.value,'$.title'),json_extract(j.value,'$.kind'),?,json_extract(j.value,'$.key'),? FROM json_each(?) j JOIN clients c ON c.id=json_extract(j.value,'$.client') AND c.workspace_id=? WHERE "+guard+" ON CONFLICT(client_id,period,template_key) DO NOTHING";
 // One audit entry per affected firm, containing only created counts.
 const audit="INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT json_extract(j.value,'$.audit'),?,?,'task.bulk_profile',t.client_id,?||' · '||?||' · '||count(*)||' sarcini' FROM json_each(?) j JOIN workflow_tasks t ON t.id=json_extract(j.value,'$.id') AND t.workspace_id=? GROUP BY t.client_id,json_extract(j.value,'$.audit')";
 await env.DB.batch([
  h.sql(env,insert,u.workspace_id,plan.period,plan.due_date,u.id,payload,u.workspace_id,session,u.id,h.now(),u.workspace_id,u.workspace_id,clientIds,firms.length),
  h.sql(env,audit,u.workspace_id,u.id,plan.profile,plan.period,payload,u.workspace_id)
 ]);
 const saved=await h.all(env,"SELECT t.client_id,count(*) AS n FROM json_each(?) j JOIN workflow_tasks t ON t.id=json_extract(j.value,'$.id') AND t.workspace_id=? GROUP BY t.client_id",payload,u.workspace_id);
 const counts=new Map(saved.map(x=>[x.client_id,x.n])),created=saved.reduce((n,x)=>n+x.n,0);
 if(!created){if(!await h.first(env,'SELECT hash FROM sessions WHERE user_id=? AND hash=? AND expires>?',u.id,session,h.now()))throw h.err(401,'Sesiunea a expirat. Autentifică-te din nou.');const remaining=await h.first(env,'SELECT count(*) AS n FROM clients WHERE workspace_id=? AND id IN (SELECT value FROM json_each(?))',u.workspace_id,clientIds);if(remaining.n!==firms.length)throw h.err(409,'Portofoliul s-a modificat. Reîncarcă previzualizarea.')}
 return h.json({created,skipped:expected-created,planned:expected,firms:firms.map(c=>({id:c.id,name:c.name,created:counts.get(c.id)||0,skipped:plan.tasks.length-(counts.get(c.id)||0)}))},201);
}
