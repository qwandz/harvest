import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleHubMessages} from '../src/hub-messages.js';

function fixture(){
 const db=new DatabaseSync(':memory:');
 // Apply the real application schema plus messaging migration, not any
 // unrelated migrations that may be under development in parallel.
 for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>/^00(?:0[1-9]|1[0-3]|18)_.*\.sql$/.test(n)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:{prepare(s){return {bind(...args){return {
  first:async()=>db.prepare(s).get(...args)??null,
  all:async()=>({results:db.prepare(s).all(...args)}),
  run:async()=>db.prepare(s).run(...args)
 }}}},async batch(statements){db.exec('BEGIN');try{for(const s of statements)await s.run();db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}}}};
 const h={
  json:(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}}),
  err:(status,message)=>Object.assign(new Error(message),{status}),
  ok:(value,message)=>{if(!value)throw h.err(400,message);return value;},
  sql:(e,s,...a)=>e.DB.prepare(s).bind(...a),uuid:()=>crypto.randomUUID(),clean:(s,max=240)=>String(s??'').trim().slice(0,max),
  first:(e,s,...a)=>h.sql(e,s,...a).first(),
  all:async(e,s,...a)=>(await h.sql(e,s,...a).all()).results,
  run:(e,s,...a)=>h.sql(e,s,...a).run(),
  audit:(e,u,action,target,detail='')=>h.sql(e,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)',h.uuid(),u.workspace_id,u.id,action,target,detail),
  checkClient:async(e,u,id)=>{if(u.role==='client'&&u.client_id!==id)throw h.err(404,'Client inexistent.');const c=await h.first(e,'SELECT * FROM clients WHERE workspace_id=? AND id=?',u.workspace_id,id);if(!c)throw h.err(404,'Client inexistent.');return c;},
  accountant:u=>{if(u.role!=='accountant')throw h.err(403,'Doar contabilul are acces.');},
  limit:async(req,e,scope)=>{if(req.headers.get('x-simulate-limit')===scope)throw h.err(429,'Rate limited');}
 };
 const workspaces=['w','other'];for(const id of workspaces)db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(id,id);
 for(const [id,w,cui] of [['c1','w','1111'],['c2','w','2222'],['c3','other','1111']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,id,cui);
 const actors={};for(const [id,w,c,role,name] of [['a','w',null,'accountant','Test Contabil'],['a2','w',null,'accountant','Test Coleg'],['b','w','c1','client','Test Client'],['c','w','c2','client','Test Client 2'],['d','other',null,'accountant','Test Extern'],['e','other','c3','client','Test alt Client']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash,username) VALUES(?,?,?,?,?,?,?,?)').run(id,w,c,id+'@example.invalid',name,role,'unused',id+'test');
  actors[id]={id,workspace_id:w,client_id:c,role,name};
 }
 for(const [id,w,c,author] of [['d1','w','c1','b'],['d2','w','c2','c'],['d3','other','c3','e']])db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256) VALUES(?,?,?,?,'upload','invoice',?,'application/pdf',?,?)").run(id,w,c,author,id+'.pdf',id,id);
 const call=async(actor,path,method='GET',body,expected=200,headers={})=>{
  const req=new Request('https://demo.example/api/hub'+path,{method,headers:{'Content-Type':'application/json',...headers},body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body)});
  let result;
  try{result=await handleHubMessages(req,env,actors[actor],h);}catch(e){assert(e.status,'Unexpected error: '+e.stack);result=h.json({error:e.message},e.status);}
  assert.equal(result.status,expected,path+' '+(await result.clone().text()));
  return result.json();
 };
 return {db,call,h,env,actors};
}

test('private messaging and linked document scoping: tenant, client, author, no sensitive metadata in audit',async()=>{
 const {db,call}=fixture();try{
  const a=await call('a','/messages','POST',{client_id:'c1',text:'Bună ziua! Verificați documentul.',document_id:'d1'},201);
  const b=await call('b','/messages','POST',{client_id:'c1',text:'Mulțumesc!'},201);
  const msgs=await call('b','/messages?client=c1');
  assert.equal(msgs.unread,1);
  assert.deepEqual(msgs.messages.map(m=>m.id),[a.id,b.id]);
  assert.equal(msgs.last,b.id);assert.equal(msgs.older,null);
  assert.deepEqual(Object.keys(msgs.messages[0]).sort(),['id','author_role','author_name','body','document_id','document_name','created_at','recipient_confirmed'].sort());
  assert.equal(msgs.messages[0].author_role,'accountant');
  assert.equal(msgs.messages[0].author_name,'Test Contabil');
  assert.equal(msgs.messages[0].document_name,'d1.pdf');
  assert.equal(msgs.messages[1].document_id,null);
  assert.equal((await call('a','/messages?client=c1')).unread,1);
  assert.equal((await call('c','/messages?client=c2')).messages.length,0);
  assert.equal((await call('d','/messages?client=c3')).messages.length,0);
  await call('c','/messages?client=c1','GET',undefined,404);
  await call('d','/messages?client=c1','GET',undefined,404);
  await call('b','/messages','POST',{client_id:'c2',text:'private'},404);
  await call('d','/messages','POST',{client_id:'c1',text:'private'},404);
  await call('a','/messages','POST',{client_id:'c1',document_id:'d2',text:'private'},404);
  await call('a','/messages','POST',{client_id:'c1',document_id:'d3',text:'private'},404);
  await call('b','/messages','POST',{client_id:'c1',document_id:'d2',text:'private'},404);
  await call('b','/messages','POST',{client_id:'c1',text:' '},400);
  await call('b','/messages','POST',{client_id:'c1',text:'x'.repeat(2001)},400);
  await call('b','/messages','POST',{client_id:'c1',text:['malformed']},400);
  await call('b','/messages','POST','x'.repeat(21000),413);
  await call('b','/messages','POST',{client_id:'c1',text:'limited'},429,{'x-simulate-limit':'hub-message'});
  assert.deepEqual(db.prepare('SELECT action,detail FROM audit ORDER BY rowid').all().map(r=>({...r})),[{action:'hub.message_sent',detail:''},{action:'hub.message_sent',detail:''}]);
  // Removing the linked document leaves history intact without exposing its key.
  db.prepare('DELETE FROM documents WHERE id=?').run('d1');
  assert.equal((await call('b','/messages?client=c1')).messages[0].document_id,null);
 }finally{db.close();}
});

test('stable pagination and per-user, per-company read pointers never regress or acknowledge unseen later messages',async()=>{
 const {db,call}=fixture();try{
  const ids=[];for(let i=0;i<55;i++)ids.push((await call('b','/messages','POST',{client_id:'c1',text:'Test '+i},201)).id);
  const unrelated=(await call('c','/messages','POST',{client_id:'c2',text:'Altă conversație'},201)).id;
  const p1=await call('a','/messages?client=c1');
  assert.deepEqual(p1.messages.map(m=>m.id),ids.slice(5));
  assert.equal(p1.older,ids[5]);assert.equal(p1.last,ids[54]);assert.equal(p1.unread,55);
  const p2=await call('a','/messages?client=c1&before='+p1.older);
  assert.deepEqual(p2.messages.map(m=>m.id),ids.slice(0,5));assert.equal(p2.older,null);
  // Every message has a possible identical second timestamp; no gaps or duplicates.
  await call('a','/messages?client=c1&before='+unrelated,'GET',undefined,404);
  await call('a','/messages/read','POST',{client_id:'c1',message_id:unrelated},404);
  await call('c','/messages/read','POST',{client_id:'c1',message_id:ids[54]},404);
  await call('d','/messages/read','POST',{client_id:'c1',message_id:ids[54]},404);
  await call('a','/messages/read','POST',{client_id:'c1',message_id:ids[54]},429,{'x-simulate-limit':'hub-read'});
  const arrival=(await call('b','/messages','POST',{client_id:'c1',text:'Mesaj nou după deschidere'},201)).id;
  await call('a','/messages/read','POST',{client_id:'c1',message_id:p1.last});
  assert.equal((await call('a','/messages?client=c1')).unread,1);
  await call('a','/messages/read','POST',{client_id:'c1',message_id:p2.last});
  assert.equal((await call('a','/messages?client=c1')).unread,1);
  assert.equal((await call('a2','/messages?client=c1')).unread,56);
  assert.deepEqual((await call('a','/unread')).clients,[{client_id:'c1',unread:1},{client_id:'c2',unread:1}]);
  assert.deepEqual((await call('b','/unread')).clients,[{client_id:'c1',unread:0}]);
  assert.deepEqual((await call('d','/unread')).clients,[{client_id:'c3',unread:0}]);
  await call('a','/messages/read','POST',{client_id:'c1',message_id:arrival});
  assert.equal((await call('a','/messages?client=c1')).unread,0);
  await call('a','/messages','POST',{client_id:'c1',text:'Confirmare'},201);
  assert.equal((await call('b','/messages?client=c1')).unread,1);
 }finally{db.close();}
});

test('handler only dispatches known routes and requires authorized users',async()=>{
 const {db,h,env,actors,call}=fixture();try{
  assert.equal(await handleHubMessages(new Request('https://demo.example/api/hub/reports'),env,actors.a,h),null);
  await call('anonymous','/unread','GET',undefined,401);
  await call('a','/messages','GET',undefined,400);
  await call('a','/messages','DELETE',undefined,405);
 }finally{db.close();}
});

test('cabinet inbox only: private scoped previews, firm search, unread filter and explicit receipts',async()=>{
 const {db,call}=fixture();try{
  db.prepare("UPDATE clients SET name='Țesături Ștefan' WHERE id='c1'").run();
  const a=await call('a','/messages','POST',{client_id:'c1',text:'O întrebare.'},201);
  const b=await call('b','/messages','POST',{client_id:'c1',text:'Răspuns '+('x'.repeat(300))},201);
  await call('e','/messages','POST',{client_id:'c3',text:'Nu se poate vedea.'},201);
  const inbox=await call('a','/conversations');
  assert.deepEqual(inbox.conversations.map(x=>[x.client_id,x.unread]),[['c1',1],['c2',0]]);
  assert.equal(inbox.conversations[0].last_id,b.id);assert.equal(inbox.conversations[0].preview.length,120);
  assert.equal(inbox.conversations[1].preview,null);assert.equal(inbox.next,null);assert.equal(inbox.unread_firms,1);
  assert.equal((await call('a','/conversations?q=tesaturi%20stefan')).conversations.length,1);
  assert.equal((await call('a','/conversations?q=1111')).conversations.length,1);
  assert.equal((await call('a','/conversations?q=%25')).conversations.length,0);
  assert.equal((await call('a','/conversations?filter=unread')).conversations.length,1);
  await call('b','/conversations','GET',undefined,403);await call('a','/conversations?after=c3','GET',undefined,404);
  await call('d','/conversations?after=c1','GET',undefined,404);
  assert.equal((await call('d','/conversations')).conversations[0].client_id,'c3');
  await call('a','/conversations?sort=bad','GET',undefined,400);await call('a','/conversations?sort=','GET',undefined,400);
  await call('a','/conversations?sort=name&sort=recent','GET',undefined,400);await call('a','/conversations?unknown=1','GET',undefined,400);
  await call('a','/conversations?q=tesaturi&after=c2','GET',undefined,409);
  const before=await call('a','/messages?client=c1');
  assert.equal(before.messages[0].recipient_confirmed,0);assert.equal(before.messages[1].recipient_confirmed,null);
  await call('b','/messages/read','POST',{client_id:'c1',message_id:a.id});
  const ack=await call('a','/messages?client=c1');assert.equal(ack.messages[0].recipient_confirmed,1);
  await call('a2','/messages/read','POST',{client_id:'c1',message_id:b.id});
  assert.equal((await call('b','/messages?client=c1')).messages[1].recipient_confirmed,1);
  // Colleague's receipt does not alter the present accountant's unread count.
  assert.equal((await call('a','/conversations?filter=unread')).conversations.length,1);
  await call('a','/messages/read','POST',{client_id:'c1',message_id:b.id});
  assert.equal((await call('a','/conversations?filter=unread')).conversations.length,0);
  await call('a','/conversations?filter=unread&after=c1','GET',undefined,409);
 }finally{db.close()}
});
test('bounded cabinet inbox keyset pagination with identical names and no activity, both sorts',async()=>{
 const {db,call}=fixture();try{
  const add=db.prepare("INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,'w','Firmă test',?)");
  for(let i=0;i<63;i++)add.run('f'+String(i).padStart(3,'0'),String(4000+i));
  for(const sort of ['recent','name']){
   const ids=[];let next=null,n=0;
   do{const r=await call('a','/conversations?sort='+sort+(next?'&after='+next:''));assert(r.conversations.length<=30);ids.push(...r.conversations.map(x=>x.client_id));next=r.next;assert(++n<=3)}while(next);
   assert.equal(ids.length,65);assert.equal(new Set(ids).size,65);assert(!ids.includes('c3'));
  }
 }finally{db.close()}
});
