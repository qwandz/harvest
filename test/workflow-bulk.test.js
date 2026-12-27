import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import {WORKFLOW_PROFILES,selectedBulkProfile,BULK_FIRMS} from '../src/workflow-profiles.js';import {workflowTemplate} from '../src/workflow.js';import worker from '../src/worker.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{for(const s of statements)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('advisory profiles preserve existing standard keys, separate optional requests and validate explicit selections',()=>{
 assert.deepEqual(WORKFLOW_PROFILES.map(p=>p.id),['standard','taxi','pfa','srl']);
 for(const p of WORKFLOW_PROFILES){assert.equal(new Set(p.tasks.map(t=>t.key)).size,p.tasks.length);assert.deepEqual(p.tasks.slice(0,6).map(t=>[t.key,t.title]),workflowTemplate);assert(p.tasks.filter(t=>t.kind).every(t=>t.optional));}
 const b={profile:'taxi',period:'2026-12',client_ids:['a-1'],task_keys:['collect','request_z'],due_date:'2027-01-07'};
 assert.equal(selectedBulkProfile(b).tasks.length,2);assert.equal(selectedBulkProfile({...b,due_date:null}).due_date,null);
 for(const patch of [{client_ids:[]},{client_ids:['a-1','a-1']},{client_ids:Array.from({length:BULK_FIRMS+1},(_,i)=>'a-'+i)},{task_keys:['unknown']},{task_keys:['collect','collect']},{period:'2026-13'},{due_date:'2027-02-30'},{profile:'unknown'},{task_keys:[]}])assert.throws(()=>selectedBulkProfile({...b,...patch}));
});
test('bulk profile preview and creation are scoped, atomic, idempotent and preserve completed/cancelled state',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:adapter(db),BOOTSTRAP_SECRET:'synthetic-bulk-template-key-12345678'},origin='https://example.invalid',password='synthetic-profile-password-42';
 const call=async(path,method='GET',data,session='',status=200,orig=origin)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:orig,'CF-Connecting-IP':'192.0.2.55',Cookie:session,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
 };
 const owner=await call('/setup','POST',{workspace:'Synthetic cabinet',name:'Test Owner',username:'testowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
 const pilot=await call('/register','POST',{username:'trial-test',workspace:'Test pilot',name:'Test Pilot',password,password_confirmation:password,pilot_ack:true});
 const ownerMe=(await call('/me','GET',null,owner.cookie)).user,pilotMe=(await call('/me','GET',null,pilot.cookie)).user;
 const c1=(await call('/clients','POST',{name:'Taxi Demo A',cui:'12345678'},owner.cookie,201)).client,c2=(await call('/clients','POST',{name:'Taxi Demo B',cui:'23456789'},owner.cookie,201)).client,other=(await call('/clients','POST',{name:'Alt client',cui:'12345678'},pilot.cookie,201)).client;
 await call('/tasks/template','POST',{client_id:c1.id,period:'2026-12'},owner.cookie);
 const firstOld=db.prepare("SELECT id FROM workflow_tasks WHERE client_id=? AND template_key='collect'").get(c1.id).id;
 const canceledOld=db.prepare("SELECT id FROM workflow_tasks WHERE client_id=? AND template_key='efactura'").get(c1.id).id;
 await call('/tasks/'+firstOld,'PATCH',{status:'done',due_date:'2026-12-31'},owner.cookie);
 await call('/tasks/'+canceledOld,'PATCH',{status:'cancelled'},owner.cookie);
 const plan={profile:'taxi',period:'2026-12',client_ids:[c1.id,c2.id],task_keys:['collect','efactura','taxi_z_review','request_z'],due_date:'2027-01-07'};
 const preview=(b,session=owner.cookie,status=200)=>call('/tasks/bulk-preview','POST',b,session,status);
 const commit=(b,session=owner.cookie,status=201)=>call('/tasks/bulk-template','POST',b,session,status);
 const r=await preview(plan);assert.equal(r.planned,8);assert.equal(r.proposed,6);assert.equal(r.existing,2);
 const old=r.firms.find(x=>x.id===c1.id).tasks.find(t=>t.key==='collect');assert.equal(old.status,'done');assert.equal(old.due_date,'2026-12-31');
 assert.equal(db.prepare('SELECT count(*) n FROM workflow_tasks').get().n,6); // preview never writes
 await commit(plan,owner.cookie,400);await preview({...plan,client_ids:[c1.id,other.id]},owner.cookie,404);
 await commit({...plan,client_ids:[c1.id,other.id],confirm:true},owner.cookie,404);
 await commit({...plan,confirm:true,task_keys:['unknown']},owner.cookie,400);
 await call('/tasks/bulk-template','POST',{...plan,confirm:true},owner.cookie,403,'https://wrong.invalid');
 const saved=await commit({...plan,confirm:true});assert.equal(saved.created,6);assert.equal(saved.skipped,2);assert.equal(saved.firms.find(c=>c.id===c1.id).created,2);assert.equal(saved.firms.find(c=>c.id===c2.id).created,4);
 assert.equal(db.prepare('SELECT count(*) n FROM workflow_tasks').get().n,12);
 const after=db.prepare('SELECT id,status,due_date FROM workflow_tasks WHERE id IN (?,?) ORDER BY id').all(firstOld,canceledOld);
 assert.equal(after.find(t=>t.id===firstOld).status,'done');assert.equal(after.find(t=>t.id===firstOld).due_date,'2026-12-31');assert.equal(after.find(t=>t.id===canceledOld).status,'cancelled');
 const repeat=await commit({...plan,confirm:true});assert.equal(repeat.created,0);assert.equal(repeat.skipped,8);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='task.bulk_profile'").get().n,2);
 const i=await call('/invite','POST',{client_id:c1.id,email:'client@example.invalid'},owner.cookie);const client=await call('/invite/redeem','POST',{code:new URL(i.link).hash.split('=')[1],username:'explicitclient',name:'Test client',password});
 const visible=(await call('/tasks?period=2026-12','GET',null,client.cookie)).tasks;assert.equal(visible.length,1);assert.equal(visible[0].kind,'z');assert.equal(visible[0].due_date,'2027-01-07');
 await preview(plan,client.cookie,403);await commit({...plan,confirm:true},client.cookie,403);
 const si=await call('/team/invite','POST',{email:'staff@example.invalid',client_ids:[c1.id],confirm:true},owner.cookie,201);const staff=await call('/team/redeem','POST',{code:new URL(si.link).hash.split('=')[1],username:'explicitstaff',name:'Test staff',password,password_confirmation:password});
 await preview(plan,staff.cookie,403);await commit({...plan,confirm:true},staff.cookie,403);
 assert.equal((await preview({...plan,client_ids:[other.id]},pilot.cookie)).proposed,4);
 assert.equal((await commit({...plan,client_ids:[other.id],confirm:true},pilot.cookie)).created,4);
 const ids=[];for(let i=0;i<20;i++){const id=crypto.randomUUID();ids.push(id);db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,ownerMe.workspace_id,'Demo '+i,String(60000+i))}
 const maxPlan={profile:'taxi',period:'2027-01',client_ids:ids,task_keys:WORKFLOW_PROFILES.find(p=>p.id==='taxi').tasks.map(t=>t.key),due_date:null,confirm:true};
 const max=await commit(maxPlan);assert.equal(max.created,ids.length*maxPlan.task_keys.length);assert.equal(max.skipped,0);
 const noDate=db.prepare("SELECT count(*) n FROM workflow_tasks WHERE workspace_id=? AND period='2027-01' AND due_date IS NOT NULL").get(ownerMe.workspace_id).n;assert.equal(noDate,0);
 await commit({...maxPlan,client_ids:[...ids,c1.id]},owner.cookie,400);
 db.close();
});
