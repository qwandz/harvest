import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import {onboardingSteps} from '../src/onboarding.js';import {documentData} from '../src/document-integrity.js';import worker from '../src/worker.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{for(const s of statements)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('onboarding checklist completion uses observed records, never invented actions',()=>{
 const r={period:'2026-12',mfa_enabled:false,firms:0,activated_clients:0,pending_clients:0,documents:0,invalid_documents:0,verified_documents:0,planned_clients:0};
 assert.equal(onboardingSteps(r).filter(x=>x.done).length,0);
 assert.equal(onboardingSteps({...r,pending_clients:1}).find(x=>x.id==='access').done,false);
 const ready={...r,mfa_enabled:true,firms:1,activated_clients:1,documents:2,verified_documents:1,planned_clients:1};
 assert.equal(onboardingSteps(ready).filter(x=>x.done).length,6);
 for(const x of ['{bad','null','[]','true','"text"'])assert.equal(documentData(x),null);
 assert.deepEqual(documentData('{}'),{});
});
test('onboarding scoped live counts and damaged legacy metadata do not break document reads or allow silent approval',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:adapter(db),BOOTSTRAP_SECRET:'synthetic-onboard-key-12345678',FILES:{async get(){return {body:new Uint8Array([37,80,68,70])}}}},origin='https://example.invalid',password='synthetic-onboard-password';
 const call=async(path,method='GET',data,session='',status=200)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.101',Cookie:session,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));if(path.endsWith('/file')&&r.ok)return {bytes:new Uint8Array(await r.arrayBuffer())};return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
 };
 try{
 const owner=await call('/setup','POST',{workspace:'Synthetic cabinet',name:'Test Owner',username:'onboardowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
 const pilot=await call('/register','POST',{username:'onboardpeer',workspace:'Test pilot',name:'Test Pilot',password,password_confirmation:password,pilot_ack:true});
 const om=(await call('/me','GET',null,owner.cookie)).user,pm=(await call('/me','GET',null,pilot.cookie)).user;
 const get=(session=owner.cookie,status=200)=>call('/onboarding?period=2026-12','GET',null,session,status);
 const empty=await get();assert.equal(empty.firms,0);assert.equal(empty.documents,0);assert.equal(empty.verified_documents,0);assert.equal(empty.mfa_enabled,false);assert.equal(onboardingSteps(empty).filter(x=>x.done).length,0);
 const c1=(await call('/clients','POST',{name:'Selected firm',cui:'12345678'},owner.cookie,201)).client,c2=(await call('/clients','POST',{name:'Other firm',cui:'23456789'},owner.cookie,201)).client,c3=(await call('/clients','POST',{name:'Other tenant',cui:'12345678'},pilot.cookie,201)).client;
 const invite=await call('/invite','POST',{client_id:c1.id,email:'client@example.invalid'},owner.cookie);
 assert.equal((await get()).pending_clients,1);assert.equal((await get()).activated_clients,0);
 const client=await call('/invite/redeem','POST',{code:new URL(invite.link).hash.split('=')[1],username:'onboardclient',name:'Test client',password});
 const si=await call('/team/invite','POST',{email:'staff@example.invalid',client_ids:[c1.id],confirm:true},owner.cookie,201),staff=await call('/team/redeem','POST',{code:new URL(si.link).hash.split('=')[1],username:'onboardstaff',name:'Test staff',password,password_confirmation:password});
 await get(client.cookie,403);await get(staff.cookie,403);await get('',401);
 await call('/onboarding?period=2026-13','GET',null,owner.cookie,400);
 await call('/onboarding?period=2026-12','POST',{},owner.cookie,405);
 const insert=(client,user,data,status='approved',period='2026-12',kind='invoice')=>{const id=crypto.randomUUID();db.prepare('INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,user.workspace_id,client.id,user.id,'upload',kind,id+'.pdf','application/pdf',user.workspace_id+'/'+client.id+'/'+id,id,status,data,period);return id};
 const broken=insert(c1,om,'{malformed','approved'),brokenArray=insert(c1,om,'[]','exported',null),brokenZ=insert(c1,om,'{oops','approved','2026-12','z'),good=insert(c1,om,JSON.stringify({date:'2026-12-05',number:'OK',total:1,currency:'RON'}),'review');
 insert(c2,om,JSON.stringify({date:'2026-12-01',number:'Ok2'}),'exported');insert(c3,pm,'{foreign','approved');
 await call('/tasks','POST',{client_id:c1.id,title:'Synthetic',period:'2026-12'},owner.cookie,201);
 const state=await get();assert.equal(state.firms,2);assert.equal(state.activated_clients,1);assert.equal(state.pending_clients,0);assert.equal(state.documents,5);assert.equal(state.invalid_documents,3);assert.equal(state.verified_documents,1);assert.equal(state.planned_clients,1);
 assert.equal((await get(pilot.cookie)).documents,1);assert.equal((await get(pilot.cookie)).verified_documents,0);
 const list=(await call('/documents','GET',null,owner.cookie)).documents;assert.equal(list.length,5);assert.equal(list.filter(d=>d.data_issue).length,3);assert.equal(list.find(d=>d.id===broken).data,null);assert.equal(list.find(d=>d.id===good).data.total,1);
 const visible=(await call('/documents','GET',null,client.cookie)).documents;assert.equal(visible.length,4);assert.equal(visible.find(d=>d.id===broken).data_issue,'invalid_json');assert(!('data' in visible.find(d=>d.id===broken)));
 assert.equal((await call('/staff/documents?client='+c1.id,'GET',null,staff.cookie)).rows.find(d=>d.id===broken).data_issue,'invalid_json');
 const packet=await call('/paperwork?period=2026-12','GET',null,owner.cookie);assert.equal(packet.packets.find(x=>x.client_id===c1.id).total,3);assert.equal(packet.packets.find(x=>x.client_id===c1.id).review,3);
 const docs=(await call('/paperwork/documents?client='+c1.id+'&period=2026-12','GET',null,owner.cookie)).documents;assert.equal(docs.length,3);assert.equal(docs.filter(x=>x.data_issue).length,2);
 const archive=(await call('/archive','GET',null,owner.cookie)).documents;assert.equal(archive.find(x=>x.id===broken).data_issue,'invalid_json');assert.equal(archive.find(x=>x.id===broken).data,null);
 const one=(await call('/documents/'+broken,'GET',null,owner.cookie)).document;assert.equal(one.status,'approved');assert.equal(one.data_issue,'invalid_json');
 assert.equal((await call('/documents/'+broken+'/file','GET',null,owner.cookie)).bytes.length,4);
 await call('/documents/'+broken,'PATCH',{data:{}},owner.cookie,409);await call('/documents/'+broken+'/approve','POST',{data:{},confirm:true},owner.cookie,409);
 await call('/documents/'+broken+'/reject','POST',{note:'Test'},owner.cookie,409);await call('/exports','POST',{client_id:c1.id,confirm:true},owner.cookie,409);
 await call('/z-summary?client='+c1.id+'&period=2026-12','GET',null,owner.cookie,409);
 assert.equal(db.prepare('SELECT data FROM documents WHERE id=?').get(broken).data,'{malformed');assert.equal(db.prepare('SELECT data FROM documents WHERE id=?').get(brokenArray).data,'[]');assert.equal(db.prepare('SELECT status FROM documents WHERE id=?').get(brokenZ).status,'approved');
 }finally{db.close()}
});
