import {readBoundedJSON} from './request-limits.js';
import {validDueDate,accountingDay} from './workflow.js';
export const PRACTICE_PROJECT_LIMITS=Object.freeze({projects:1000,templates:100,instances:10,steps:20,versions:50,page:25});
const base='/api/practice-projects-work',projectStates=['planned','active','completed','cancelled'],stepStates=['pending','done','cancelled'];
const uuid=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const raw=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x);
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const fields=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(x=>keys.includes(x));
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const tables={projects:'practice_projects_work',templates:'practice_project_templates',steps:'practice_project_steps'};
const cols={projects:'id,client_id,reference,title,state,start_date,end_date,document_id,revision,archived_at,created_at,updated_at',templates:'id,title,steps,revision,archived_at,created_at,updated_at',steps:'id,client_id,project_id,instance_id,position,title,criteria,due_date,state,revision,created_at,updated_at'};
const singular={projects:'project',templates:'template',steps:'step'};
const project=(kind,r)=>kind==='templates'?{...r,steps:JSON.parse(r.steps)}:r;
async function find(env,u,h,kind,id){
 const r=await h.first(env,'SELECT '+cols[kind]+' FROM '+tables[kind]+' WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!r)throw h.err(404,'Fișă inexistentă.');return project(kind,r);
}
async function details(env,u,h,id){
 const p=await find(env,u,h,'projects',id),instances=await h.all(env,'SELECT id,template_id,template_revision,template_title,project_revision,snapshot,created_at FROM practice_project_instances WHERE workspace_id=? AND client_id=? AND project_id=? ORDER BY created_at,id LIMIT 11',u.workspace_id,p.client_id,id);
 const steps=await h.all(env,'SELECT '+cols.steps+' FROM practice_project_steps WHERE workspace_id=? AND client_id=? AND project_id=? ORDER BY instance_id,position LIMIT 201',u.workspace_id,p.client_id,id);
 if(instances.length>10||steps.length>200)throw h.err(409,'Limita proiectului a fost depășită.');
 return {project:p,instances:instances.map(i=>({...i,snapshot:JSON.parse(i.snapshot)})),steps};
}
function projectInput(b,h){
 h.ok(raw(b.title,160)&&projectStates.includes(b.state)&&validDueDate(b.start_date)&&(b.end_date===null||validDueDate(b.end_date)&&b.end_date>=b.start_date)&&(b.document_id===null||uuid(b.document_id)),'Completează titlul, starea, datele și originalul opțional.');
 return [b.title.trim(),b.state,b.start_date,b.end_date,b.document_id];
}
function templateInput(b,h){
 h.ok(raw(b.title,160)&&key(b.title).length<=240&&Array.isArray(b.steps)&&b.steps.length>=1&&b.steps.length<=20,'Completează titlul și 1–20 pași.');
 const steps=b.steps.map(s=>{h.ok(fields(s,['title','criteria'])&&raw(s.title,160)&&raw(s.criteria,240),'Completează titlul și criteriul fiecărui pas.');return {title:s.title.trim(),criteria:s.criteria.trim()}});
 return [b.title.trim(),key(b.title),JSON.stringify(steps)];
}
async function write(env,h,stmts){try{await env.DB.batch(stmts)}catch(e){if(/practice_project_guard|practice_project_immutable|UNIQUE constraint failed: practice_project|CHECK constraint failed/.test(String(e.message)))throw h.err(409,'Date duplicate, revizie modificată, interval incompatibil sau limită atinsă.');throw e;}}
export async function handlePracticeProjectsWork(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()],today=accountingDay(),limits=PRACTICE_PROJECT_LIMITS;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(p===base&&m==='GET'){
  const client=q.get('client'),pageText=q.get('page')??'0',page=Number(pageText);
  h.ok(uuid(client)&&/^\d{1,2}$/.test(pageText)&&page<40&&keys.every(k=>['client','page'].includes(k)&&q.getAll(k).length===1),'Alege firma și pagina.');await h.checkClient(env,u,client);
  const projects=await h.all(env,'SELECT '+cols.projects+' FROM practice_projects_work WHERE workspace_id=? AND client_id=? ORDER BY archived_at IS NOT NULL,created_at DESC,id LIMIT 26 OFFSET ?',u.workspace_id,client,page*limits.page);
  const templates=await h.all(env,'SELECT '+cols.templates+' FROM practice_project_templates WHERE workspace_id=? ORDER BY archived_at IS NOT NULL,title_key LIMIT 101',u.workspace_id);
  const documents=await h.all(env,"SELECT id,name FROM documents WHERE workspace_id=? AND client_id=? AND status<>'rejected' ORDER BY created_at DESC,id LIMIT 101",u.workspace_id,client);
  if(templates.length>100)throw h.err(409,'Limita modelelor a fost depășită.');
  return h.json({today,projects:projects.slice(0,limits.page),templates:templates.map(r=>project('templates',r)),documents:documents.slice(0,100),documents_truncated:documents.length>100,limits,page,next:projects.length>limits.page?page+1:null});
 }
 h.ok(keys.length===0,'Parametri nevalizi.');
 const match=p.match(/^\/api\/practice-projects-work\/(projects|templates|steps)(?:\/([a-f0-9-]{36})(?:\/(history|archive|preview|instantiate|review))?)?$/),kind=match?.[1],id=match?.[2],suffix=match?.[3];
 if(!kind||(id&&!uuid(id)))throw h.err(404,'Operațiune inexistentă.');
 if(id&&suffix==='history'&&m==='GET'){
  const row=await find(env,u,h,kind,id),versions=await h.all(env,'SELECT version_no,revision,reason,snapshot,changed_at FROM practice_project_versions WHERE entity_kind=? AND entity_id=? ORDER BY version_no DESC LIMIT 51',singular[kind],id);
  return h.json({row,versions:versions.map(v=>({...v,snapshot:JSON.parse(v.snapshot)})),limit:limits.versions});
 }
 if(id&&!suffix&&m==='GET'&&kind==='projects')return h.json(await details(env,u,h,id));
 const create=!id&&!suffix&&m==='POST'&&kind!=='steps',edit=id&&!suffix&&m==='PATCH'&&kind!=='steps',archive=id&&suffix==='archive'&&m==='POST'&&kind!=='steps',instantiate=id&&kind==='projects'&&['preview','instantiate'].includes(suffix)&&m==='POST',review=id&&kind==='steps'&&suffix==='review'&&m==='POST';
 if(!create&&!edit&&!archive&&!instantiate&&!review)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'practice-projects-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,16000),newId=id||h.uuid(),revision=h.uuid(),sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 let stmt,event;
 if(instantiate){
  const saving=suffix==='instantiate';
  h.ok(fields(b,['project_revision','template_id','template_revision','dates',...(saving?['confirm']:[])])&&(!saving||b.confirm===true)&&uuid(b.project_revision)&&uuid(b.template_id)&&uuid(b.template_revision)&&Array.isArray(b.dates),'Confirmă proiectul, modelul și datele manuale.');
  const p=await find(env,u,h,'projects',id),t=await find(env,u,h,'templates',b.template_id);
  if(p.revision!==b.project_revision||p.state!=='active'||p.archived_at||t.revision!==b.template_revision||t.archived_at)throw h.err(409,'Proiectul sau modelul nu mai este disponibil.');
  h.ok(b.dates.length===t.steps.length&&b.dates.every(d=>validDueDate(d)&&d>=p.start_date&&(!p.end_date||d<=p.end_date)),'Introdu fiecare dată validă în intervalul proiectului.');
  if(await h.first(env,'SELECT id FROM practice_project_instances WHERE project_id=? AND template_id=?',id,t.id))throw h.err(409,'Modelul a fost deja aplicat acestui proiect.');
  const steps=t.steps.map((s,i)=>({...s,position:i+1,due_date:b.dates[i]}));
  if(!saving)return h.json({steps,template_id:t.id,template_revision:t.revision,project_revision:p.revision});
  const instance=h.uuid(),snapshot=steps.map(s=>({...s,id:h.uuid(),revision:h.uuid()}));
  stmt=h.sql(env,'INSERT INTO practice_project_instances(id,workspace_id,client_id,project_id,template_id,project_revision,template_revision,template_title,snapshot,created_by) SELECT ?,?,?,?,?,?,?,?,?,? WHERE '+session,instance,u.workspace_id,p.client_id,p.id,t.id,p.revision,t.revision,t.title,JSON.stringify(snapshot),u.id,...sa);
  await write(env,h,[stmt,h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'practice_projects.instantiated',instance)]);
  if(!await h.first(env,'SELECT id FROM practice_project_instances WHERE id=? AND workspace_id=?',instance,u.workspace_id))throw h.err(409,'Sesiunea s-a modificat.');
  return h.json({instance_id:instance,steps:snapshot.map(x=>({...x,state:'pending'}))},201);
 }
 h.ok(b.confirm===true,'Confirmă salvarea.');
 if(create){
  if(kind==='projects'){
   h.ok(fields(b,['client','reference','title','state','start_date','end_date','document_id','confirm'])&&uuid(b.client)&&raw(b.reference,100)&&key(b.reference).length<=200,'Completează firma și referința unică.');
   await h.checkClient(env,u,b.client);const v=projectInput(b,h);
   stmt=h.sql(env,'INSERT INTO practice_projects_work(id,workspace_id,client_id,reference,reference_key,title,state,start_date,end_date,document_id,revision,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE '+session,newId,u.workspace_id,b.client,b.reference.trim(),key(b.reference),...v,revision,u.id,u.id,...sa);
   event='practice_projects.project_created';
  }else{
   h.ok(fields(b,['title','steps','confirm']),'Date incomplete.');const v=templateInput(b,h);
   stmt=h.sql(env,'INSERT INTO practice_project_templates(id,workspace_id,title,title_key,steps,revision,created_by,changed_by) SELECT ?,?,?,?,?,?,?,? WHERE '+session,newId,u.workspace_id,...v,revision,u.id,u.id,...sa);event='practice_projects.template_created';
  }
 }else{
  h.ok(uuid(b.revision)&&raw(b.reason,180),'Confirmă revizia și motivul.');
  const old=await find(env,u,h,kind,id);
  if(old.revision!==b.revision||old.archived_at)throw h.err(409,'Fișa s-a modificat sau a fost arhivată.');
  let assignments,args;
  if(archive){h.ok(fields(b,['revision','reason','confirm']),'Date incomplete.');assignments='archived_at=CURRENT_TIMESTAMP';args=[];event='practice_projects.'+singular[kind]+'_archived';}
  else if(review){
   h.ok(fields(b,['revision','reason','state','confirm'])&&stepStates.includes(b.state),'Alege starea pasului.');
   if(old.state===b.state)throw h.err(409,'Stare neschimbată.');
   assignments='state=?';args=[b.state];event='practice_projects.step_reviewed';
  }else if(kind==='projects'){
   h.ok(fields(b,['revision','reason','title','state','start_date','end_date','document_id','confirm']),'Date incomplete.');args=projectInput(b,h);assignments='title=?,state=?,start_date=?,end_date=?,document_id=?';event='practice_projects.project_updated';
  }else{
   h.ok(fields(b,['revision','reason','title','steps','confirm']),'Date incomplete.');args=templateInput(b,h);assignments='title=?,title_key=?,steps=?';event='practice_projects.template_updated';
  }
  stmt=h.sql(env,'UPDATE '+tables[kind]+' SET '+assignments+',revision=?,reason=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND '+session,...args,revision,b.reason.trim(),u.id,id,u.workspace_id,b.revision,...sa);
 }
 await write(env,h,[stmt,h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,newId)]);
 const found=await h.first(env,'SELECT revision FROM '+tables[kind]+' WHERE id=? AND workspace_id=?',newId,u.workspace_id);
 if(!found||found.revision!==revision)throw h.err(409,'Sesiunea sau revizia s-a modificat.');
 return h.json({[singular[kind]]:await find(env,u,h,kind,newId)},create?201:200);
}
