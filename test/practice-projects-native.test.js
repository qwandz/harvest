import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';

test('native D1 private projects, reusable milestones, explicit dates, scope, CAS, immutable history',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'projects-synthetic'},host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),env={DB:db},origin='https://example.invalid';
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
 const a=crypto.randomUUID(),b=crypto.randomUUID(),foreign=crypto.randomUUID();
 for(const w of ['w','other'])await db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(w,w).run();
 for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(id,w,'Synthetic '+id,cui).run();
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w',a,'client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  await db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').bind(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused').run();
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');await db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(hash,id,Math.floor(Date.now()/1000)+3600).run();
 }
 await db.batch([db.prepare("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')"),db.prepare("INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w',?)").bind(a)]);
 let n=0;const call=async(path,method='GET',data=null,status=200,who='a')=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++n),...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  if(status!==null)assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {status:r.status,...await r.json()};
 };
 const base='/practice-projects-work',query=base+'?client='+a,doc=crypto.randomUUID(),otherDoc=crypto.randomUUID();
 const source=(id,client)=>db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data) VALUES(?,'w',?,'owner','upload','other','Synthetic original','application/pdf',?,?,'review','{}')").bind(id,client,id,id).run();
 await source(doc,a);await source(otherDoc,b);
 const protectedTables=['workflow_tasks','workflow_task_documents','monthly_packets','hub_obligations','client_messages','documents','journal_drafts','exports'];
 const snapshot=async()=>Object.fromEntries(await Promise.all(protectedTables.map(async t=>[t,JSON.stringify((await db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()).results)])));
 const before=await snapshot();
 const create={client:a,reference:'PROJECT 01',title:'Private engagement',state:'planned',start_date:'2025-01-01',end_date:'2025-12-31',document_id:doc,confirm:true};
 for(const bad of [{state:'filed'},{start_date:'2025-02-30'},{end_date:'2024-12-31'},{reference:''},{confirm:false},{title:'bad\x00'}])await call(base+'/projects','POST',{...create,...bad},400);
 await call(base+'/projects','POST',{...create,document_id:otherDoc},409);await call(base+'/projects','POST',{...create,client:foreign},404);await call(base+'/projects','POST',create,403,'b');await call(base+'/projects','POST',create,403,'c');
 const p=(await call(base+'/projects','POST',create,201)).project,path=base+'/projects/'+p.id;
 await call(base+'/projects','POST',{...create,reference:' project 01 '},409);
 await call(query,'GET',null,403,'b');await call(query,'GET',null,403,'c');await call(query,'GET',null,401,'');await call(query,'GET',null,404,'d');await call(path,'GET',null,404,'d');
 const tmpl={title:'Private workflow model',steps:[{title:'Collect',criteria:'Explicit check A'},{title:'Verify',criteria:'Explicit check B'}],confirm:true};
 for(const bad of [{steps:[]},{steps:[{title:'Missing'}]},{steps:[{title:'A',criteria:'B',due_date:'2025-01-01'}]},{confirm:false}])await call(base+'/templates','POST',{...tmpl,...bad},400);
 const t=(await call(base+'/templates','POST',tmpl,201)).template,tpath=base+'/templates/'+t.id;
 await call(base+'/templates','POST',{...tmpl,title:' private workflow model '},409);
 await call(tpath+'/history','GET',null,404,'d');
 const preview={project_revision:p.revision,template_id:t.id,template_revision:t.revision,dates:['2025-02-01','2025-03-01']};
 await call(path+'/preview','POST',preview,409); // planned project
 const edit={revision:p.revision,title:p.title,state:'active',start_date:p.start_date,end_date:p.end_date,document_id:doc,reason:'Activate privately',confirm:true};
 const active=(await call(path,'PATCH',edit)).project;await call(path,'PATCH',edit,409);
 const input={...preview,project_revision:active.revision};
 for(const bad of [{dates:['2025-02-01']},{dates:['2025-02-30','2025-03-01']},{dates:['2024-12-01','2025-03-01']},{dates:['2025-02-01','2026-01-01']}])await call(path+'/preview','POST',{...input,...bad},400);
 const pre=await call(path+'/preview','POST',input);assert.equal(pre.steps.length,2);assert.equal(pre.steps[0].due_date,'2025-02-01');assert.equal((await call(path)).steps.length,0);
 const attempts=await Promise.all([call(path+'/instantiate','POST',{...input,confirm:true},null),call(path+'/instantiate','POST',{...input,confirm:true},null)]);
 assert.deepEqual(attempts.map(x=>x.status).sort(),[201,409]);
 let d=await call(path);assert.equal(d.instances.length,1);assert.equal(d.steps.length,2);assert.equal(d.steps[0].title,'Collect');assert.equal(d.steps[1].due_date,'2025-03-01');assert(d.steps.every(s=>s.state==='pending'));
 const updatedTemplate=(await call(tpath,'PATCH',{revision:t.revision,title:'Revised model',steps:[{title:'Replacement',criteria:'New criterion'}],reason:'Private template change',confirm:true})).template;
 d=await call(path);assert.equal(d.instances[0].template_revision,t.revision);assert.equal(d.steps[0].title,'Collect');assert.equal(d.steps.length,2);
 await call(path+'/preview','POST',{...input,template_revision:updatedTemplate.revision,dates:['2025-02-01']},409);
 const first=d.steps[0],stepPath=base+'/steps/'+first.id,stepInput={revision:first.revision,state:'done',reason:'Private check',confirm:true};
 const stepAttempts=await Promise.all([call(stepPath+'/review','POST',stepInput,null),call(stepPath+'/review','POST',stepInput,null)]);
 assert.deepEqual(stepAttempts.map(x=>x.status).sort(),[200,409]);const done=stepAttempts.find(x=>x.status===200).step;
 const reopened=(await call(stepPath+'/review','POST',{revision:done.revision,state:'pending',reason:'Recheck',confirm:true})).step;
 await call(stepPath+'/review','POST',{revision:reopened.revision,state:'cancelled',reason:'No longer required',confirm:true});
 assert.deepEqual((await call(stepPath+'/history')).versions.map(v=>v.snapshot.state),['cancelled','pending','done','pending']);
 await call(stepPath+'/history','GET',null,404,'d');
 await call(path,'PATCH',{...edit,revision:active.revision,start_date:'2025-03-02'},409);
 const complete=(await call(path,'PATCH',{...edit,revision:active.revision,state:'completed',reason:'Close manually'})).project;
 await call(base+'/steps/'+d.steps[1].id+'/review','POST',{revision:d.steps[1].revision,state:'done',reason:'Closed project',confirm:true},409);
 const archived=(await call(path+'/archive','POST',{revision:complete.revision,reason:'Private archive',confirm:true})).project;assert(archived.archived_at);
 await call(path,'PATCH',{...edit,revision:archived.revision},409);
 await call(tpath+'/archive','POST',{revision:updatedTemplate.revision,reason:'Archive model',confirm:true});
 const final=await call(path);assert.equal(final.steps.length,2);assert.equal(final.project.state,'completed');assert.equal((await call(path+'/history')).versions.length,4);
 await assert.rejects(db.prepare("UPDATE practice_project_steps SET title='tamper' WHERE id=?").bind(first.id).run(),/practice_project_guard/);
 await assert.rejects(db.prepare("DELETE FROM practice_project_instances WHERE id=?").bind(final.instances[0].id).run(),/practice_project_immutable/);
 await assert.rejects(db.prepare("DELETE FROM practice_project_versions WHERE entity_id=?").bind(p.id).run(),/practice_project_immutable/);
 assert.deepEqual(await snapshot(),before);
 const audit=(await db.prepare("SELECT action,detail FROM audit WHERE action LIKE 'practice_projects.%'").all()).results;
 assert.equal(audit.length,11);assert(audit.every(x=>x.detail===''));
 }finally{await mf.dispose()}
});
