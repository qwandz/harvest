import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleHubDeliverables,obligationCents} from '../src/hub-deliverables.js';
import {PILOT} from '../src/plans.js';

function adapter(db){return{prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}}
function fixture(){
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 db.exec("INSERT INTO workspaces(id,name,access_mode) VALUES('w','W','pilot'),('other','Other','private'); INSERT INTO clients(id,workspace_id,name,cui) VALUES('c','w','Client','12345'),('c2','w','Client 2','12346'),('otherc','other','Outsider','12347'); INSERT INTO pilot_usage(workspace_id) VALUES('w')");
 const users={};for(const [id,workspace_id,role,client_id,access_mode] of [['a','w','accountant',null,'pilot'],['b','w','client','c','pilot'],['c2u','w','client','c2','pilot'],['oa','other','accountant',null,'private'],['oc','other','client','otherc','private']]){db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash,username) VALUES(?,?,?,?,?,?,?,?)').run(id,workspace_id,client_id,id+'@example.invalid',id,role,'unused',id+'test');users[id]={id,workspace_id,role,client_id,access_mode};}
 const objects=new Map(),env={DB:adapter(db),FILES:{async put(key,bytes,options){objects.set(key,{bytes,contentType:options.httpMetadata.contentType});},async get(key){return objects.has(key)?{body:objects.get(key).bytes}:null;},async delete(key){objects.delete(key);}}};
 const err=(status,message)=>Object.assign(new Error(message),{status}),sql=(env,s,...args)=>env.DB.prepare(s).bind(...args),first=(env,s,...args)=>sql(env,s,...args).first(),all=async(env,s,...args)=>(await sql(env,s,...args).all()).results;
 const h={json:(v,status=200)=>Response.json(v,{status}),err,ok:(v,m)=>{if(!v)throw err(400,m);return v;},sql,first,all,run:(env,s,...a)=>sql(env,s,...a).run(),uuid:()=>crypto.randomUUID(),audit:(env,u,a,t,d)=>sql(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)',crypto.randomUUID(),u.workspace_id,u.id,a,t,d),checkClient:async(env,u,id)=>{if(u.role==='client'&&u.client_id!==id)throw err(404,'Client inexistent.');const c=await first(env,'SELECT * FROM clients WHERE workspace_id=? AND id=?',u.workspace_id,id);if(!c)throw err(404,'Client inexistent.');return c;},accountant:u=>{if(u.role!=='accountant')throw err(403,'Doar contabilul.');},limit:async()=>{},reservePilot:async(env,u,{bytes,documents})=>{if(u.access_mode!=='pilot')return;const r=await first(env,'UPDATE pilot_usage SET bytes_reserved=bytes_reserved+?,document_count=document_count+? WHERE workspace_id=? AND bytes_reserved+?<=? AND document_count+?<=? RETURNING workspace_id',bytes,documents,u.workspace_id,bytes,PILOT.bytes,documents,PILOT.documents);if(!r)throw err(429,'Pilot quota.');},sha:async b=>Buffer.from(await crypto.subtle.digest('SHA-256',b)).toString('hex')};
 const call=async(path,body=null,user='a',status=200,method=body===null?'GET':'POST')=>{const headers=body!==null&&!(body instanceof FormData)?{'Content-Type':'application/json'}:undefined;const req=new Request('https://demo.example'+path,{method,headers,body:body===null?undefined:body instanceof FormData?body:JSON.stringify(body)});let r;try{r=await handleHubDeliverables(req,env,users[user],h)}catch(e){r=Response.json({error:e.message},{status:e.status||500})}assert.equal(r?.status,status,await r?.clone().text());return r;};
 return {db,env,objects,users,call};
}
const obligation={client_id:'c',period:'2026-12',title:'TVA (verificat)',category:'TVA',due_date:'2027-01-25',amount:'123,45',reference:'Declarație verificată',confirm:true};
const pdf=new Uint8Array([37,80,68,70,45,49,46,52,10]);
function reportForm({client_id='c',period='2026-12',title='Balanță',kind='balanta',confirm='on',data=pdf,name='Balanță fiscală.pdf',type='application/pdf'}={}){const f=new FormData;for(const [k,v] of Object.entries({client_id,period,title,kind,confirm}))f.set(k,v);f.set('file',new File([data],name,{type}));return f;}

test('exact integer RON cents: decimal comma/dot, rejects negative, rounding, group separator, non-string',()=>{
 assert.equal(obligationCents('123,45'),12345);assert.equal(obligationCents('0.01'),1);assert.equal(obligationCents('0,10'),10);assert.equal(obligationCents('50'),5000);assert.equal(obligationCents('9999999999.99'),999999999999);
 for(const s of [123.45,'1,234.56','1.005','-5','0','NaN','1e4','10000000000','1 234','1,2,3'])assert.equal(obligationCents(s),null);
});
test('obligations are explicitly accountant-entered, exact scope, acknowledgement never changes payment status',async()=>{
 const {db,call}=fixture();try{
  await call('/api/hub/obligations',{...obligation,confirm:false},'a',400);await call('/api/hub/obligations',{...obligation,due_date:'2027-02-30'},'a',400);await call('/api/hub/obligations',{...obligation,amount:'1.009'},'a',400);await call('/api/hub/obligations',obligation,'b',403);await call('/api/hub/obligations',{...obligation,client_id:'otherc'},'a',404);
  const {id,state}=await (await call('/api/hub/obligations',obligation,'a',201)).json();assert.equal(state,'open');
  const read=async(user='b',client='c',period='2026-12')=>(await (await call('/api/hub/deliverables?client='+client+'&period='+period,null,user)).json()).obligations;
  const row=(await read())[0];assert.equal(row.amount_cents,12345);assert.equal(row.confirmed_at,null);assert.equal(row.acknowledged_at,null);
  assert.deepEqual(await read('a','c2'),[]);assert.deepEqual(await read('a','c','2026-11'),[]);await call('/api/hub/deliverables?client=c',null,'c2u',404);await call('/api/hub/deliverables?client=c',null,'oa',404);
  await call('/api/hub/obligations/'+id+'/ack',{confirm:true},'c2u',404);await call('/api/hub/obligations/'+id+'/ack',{confirm:true},'oc',404);await call('/api/hub/obligations/'+id+'/ack',{confirm:true},'a',403);await call('/api/hub/obligations/'+id+'/ack',{confirm:false},'b',400);
  const ack=await (await call('/api/hub/obligations/'+id+'/ack',{confirm:true},'b')).json();assert(ack.acknowledged_at);assert.equal((await (await call('/api/hub/obligations/'+id+'/ack',{confirm:true},'b')).json()).acknowledged_at,ack.acknowledged_at);assert.equal((await read())[0].state,'open');assert.equal((await read())[0].confirmed_at,null);
  await call('/api/hub/obligations/'+id+'/state',{state:'paid',confirm:true},'b',403);await call('/api/hub/obligations/'+id+'/state',{state:'paid',confirm:true},'oa',404);await call('/api/hub/obligations/'+id+'/state',{state:'paid',confirm:false},'a',400);
  await call('/api/hub/obligations/'+id+'/state',{state:'paid',confirm:true});assert.equal((await read())[0].state,'paid');assert((await read())[0].confirmed_at);
  await call('/api/hub/obligations/'+id+'/state',{state:'open',confirm:true});assert.equal((await read())[0].confirmed_at,null);await call('/api/hub/obligations/'+id+'/state',{state:'withdrawn',confirm:true});assert.equal((await read())[0].state,'withdrawn');await call('/api/hub/obligations/'+id+'/ack',{confirm:true},'b',409);
  const audit=db.prepare('SELECT action,detail FROM audit').all();assert.equal(audit.filter(x=>x.action==='obligation.acknowledged').length,1);assert(audit.every(x=>!x.detail.includes(obligation.reference)));
 }finally{db.close()}
});
test('published PDFs use private files, quota, explicit confirmation, revocation and company isolation',async()=>{
 const {db,call,objects}=fixture();try{
  await call('/api/hub/reports',reportForm({confirm:''}),'a',400);await call('/api/hub/reports',reportForm({data:new Uint8Array([0,1,2,3,4,5])}),'a',415);await call('/api/hub/reports',reportForm({kind:'invoice'}),'a',400);await call('/api/hub/reports',reportForm(),'b',403);await call('/api/hub/reports',reportForm({client_id:'otherc'}),'a',404);assert.equal(objects.size,0);
  const {id}=await (await call('/api/hub/reports',reportForm(),'a',201)).json();assert.equal(objects.size,1);assert([...objects.keys()][0].startsWith('w/c/reports/'));assert.equal(db.prepare("SELECT bytes_reserved FROM pilot_usage WHERE workspace_id='w'").get().bytes_reserved,pdf.length);
  const dedup=await (await call('/api/hub/reports',reportForm())).json();assert.equal(dedup.id,id);assert(dedup.duplicate);assert.equal(objects.size,1);assert.equal(db.prepare("SELECT document_count FROM pilot_usage WHERE workspace_id='w'").get().document_count,1);
  const list=async(user)=>await (await call('/api/hub/deliverables?client=c&period=2026-12',null,user)).json();const visible=(await list('b')).reports[0];assert.equal(visible.id,id);assert(!('object_key' in visible));assert(!('sha256' in visible));
  const path='/api/hub/reports/'+id+'/file';const file=await call(path,null,'b');assert.deepEqual(new Uint8Array(await file.arrayBuffer()),pdf);assert.match(file.headers.get('content-disposition'),/^attachment;/);assert.equal(file.headers.get('cache-control'),'private, no-store');assert.equal(file.headers.get('x-content-type-options'),'nosniff');await call(path,null,'c2u',404);await call(path,null,'oa',404);await call(path,null,'oc',404);
  await call('/api/hub/reports/'+id+'/revoke',{confirm:true},'b',403);await call('/api/hub/reports/'+id+'/revoke',{confirm:true},'oa',404);await call('/api/hub/reports/'+id+'/revoke',{confirm:false},'a',400);await call('/api/hub/reports/'+id+'/revoke',{confirm:true});assert.deepEqual((await list('b')).reports,[]);assert.equal((await list('a')).reports[0].state,'revoked');await call(path,null,'b',404);await call(path);assert.equal(objects.size,1);
  db.prepare("UPDATE pilot_usage SET document_count=? WHERE workspace_id='w'").run(PILOT.documents);await call('/api/hub/reports',reportForm({period:'2027-01'}),'a',429);assert.equal(objects.size,1);
 }finally{db.close()}
});
