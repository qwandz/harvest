import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handleDocumentSecurityReview,documentSecurityInput} from '../src/document-security-review.js';
const uid=()=>crypto.randomUUID();
const baseData={document_id:uid(),source_hash:'a'.repeat(64),source_version:'b'.repeat(64),observation:'not_observed',observed_on:null,scanner_name:null,scanner_version:null,scanner_reference:null,disposition:'review_pending',note:''};
const external={...baseData,observation:'external_no_finding_reported',observed_on:'2020-02-03',scanner_name:'Declared scanner',scanner_version:'1.2.3',scanner_reference:'REF-01',disposition:'reviewed_note',note:'Synthetic declared result only'};
test('manual source observation, explicit unknown, and independent review disposition only',()=>{
 assert.deepEqual(documentSecurityInput(baseData,'2020-03-01'),baseData);
 assert.deepEqual(documentSecurityInput(external,'2020-03-01'),external);
 for(const v of ['external_finding_reported','inconclusive'])assert.equal(documentSecurityInput({...external,observation:v},'2020-03-01').observation,v);
 assert.equal(documentSecurityInput({...baseData,disposition:'retain_for_review'}).disposition,'retain_for_review');
 for(const bad of [{observed_on:'2020-02-03'},{scanner_name:'not applicable'},{clean:true},{observation:'clean'},{disposition:'quarantine'},{source_hash:'x'.repeat(64)},{source_version:null},{disposition:'reviewed_note'}])assert.throws(()=>documentSecurityInput({...baseData,...bad},'2020-03-01'));
 for(const bad of [{observed_on:'2020-02-30'},{observed_on:'2020-03-02'},{scanner_version:null},{scanner_reference:'https://example.invalid'},{scanner_name:'token: secret'},{note:'name@example.invalid'}])assert.throws(()=>documentSecurityInput({...external,...bad},'2020-03-01'));
 assert.throws(()=>documentSecurityInput(baseData,'2020-03-01',true));
});
test('native D1: private source metadata review, atomic source/session races, stale history and no technical effects',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'document-security-review-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args),err=(status,message)=>Object.assign(Error(message),{status}),sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex');
  const now=()=>Math.floor(Date.now()/1000);
  const h={sql,err,sha,uuid:()=>crypto.randomUUID(),now,tokenFrom:r=>r.headers.get('X-Token'),accountant:u=>{if(u.role!=='accountant')throw err(403,'Role')},ok:(x,m)=>{if(!x)throw err(400,m)},first:(env,s,...a)=>sql(env,s,...a).first(),all:async(env,s,...a)=>(await sql(env,s,...a).all()).results,checkClient:async(env,u,c)=>{if(!await sql(env,'SELECT id FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id).first())throw err(404,'Firm')},limit:async()=>{},json:(v,s=200)=>Response.json(v,{status:s})};
  const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'other',role:'accountant'},client={id:'client',workspace_id:'w',role:'client'},staff={id:'staff',workspace_id:'w',role:'client'};
  const a=crypto.randomUUID(),b=crypto.randomUUID(),foreign=crypto.randomUUID(),doc=crypto.randomUUID(),otherDoc=crypto.randomUUID(),pendingDoc=crypto.randomUUID(),digest='a'.repeat(64),otherDigest='b'.repeat(64),pendingDigest='c'.repeat(64);
  for(const w of ['w','other'])await sql(env,'INSERT INTO workspaces(id,name) VALUES(?,?)',w,w).run();
  for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await sql(env,'INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic',cui).run();
  for(const u of [owner,peer,client,staff]){
   await sql(env,'INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===client?a:null,u.id+'@example.invalid',u.id,u.id,u.role,'unused').run();
   await sql(env,'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(u.id),u.id,now()+3600).run();
  }
  for(const [id,c,d,status] of [[doc,a,digest,'approved'],[otherDoc,b,otherDigest,'approved'],[pendingDoc,a,pendingDigest,'review']])await sql(env,"INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,raw_text) VALUES(?,'w',?,'owner','upload','other','PRIVATE FILENAME','application/pdf',?,?,?,'{}','PRIVATE RAW CONTENT')",id,c,'w/'+c+'/'+id,d,status).run();
  const base='/api/document-security-review',query='?client='+a;
  const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
   let res;try{res=await handleDocumentSecurityReview(new Request('https://example.invalid'+base+path,{method,headers:{'X-Token':u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}
   catch(e){res=Response.json({error:e.message},{status:e.status??500})}
   if(status!==null)assert.equal(res.status,status,path+' '+(res.status===status?'':await res.clone().text()));return {status:res.status,data:await res.json()};
  };
  const post=(p,body,status=201,u=owner)=>call(p,{method:'POST',body,status,u});
  const payload=(data,firm=a)=>({client:firm,data,confirm:true});
  const before=async()=>Object.fromEntries(await Promise.all(['documents','exports','bank_allocations','invoice_tracking','journal_drafts','hub_reports','hub_obligations','team_members'].map(async t=>[t,(await db.prepare('SELECT * FROM '+t+' ORDER BY 1').all()).results])));
  await sql(env,'INSERT INTO team_members(user_id,workspace_id,active,revision) VALUES(?,?,?,?)',staff.id,staff.workspace_id,1,'synthetic').run();

  const invalid=uid(),rejected=uid(),exported=uid();
  for(const [id,hash,status,path] of [[invalid,'d'.repeat(64),'review','bad-path'],[rejected,'e'.repeat(64),'rejected','w/'+a+'/'+rejected],[exported,'f'.repeat(64),'exported','w/'+a+'/'+exported]])await sql(env,"INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,raw_text) VALUES(?,'w',?,'owner','upload','other','PRIVATE FILENAME','application/pdf',?,?,?,'{}','PRIVATE RAW CONTENT')",id,a,path,hash,status).run();
  const counts=await before(),docs=(await call('/documents'+query)).data.documents;
  assert.deepEqual(docs.map(x=>x.id).sort(),[doc,pendingDoc,rejected,exported].sort());assert.ok(!JSON.stringify(docs).includes('PRIVATE'));assert.ok(docs.every(x=>/^[a-f0-9]{64}$/.test(x.source_version)));
  const choose=(x,data=baseData)=>({...data,document_id:x.id,source_hash:x.source_hash,source_version:x.source_version});
  const selected=docs.find(x=>x.id===doc),other=(await call('/documents?client='+b)).data.documents[0];
  await call(query,{u:null,status:401});await call(query,{u:peer,status:404});await call(query,{u:client,status:403});await call(query,{u:staff,status:403});
  await post('',payload(choose(other)),409);await post('',payload({...choose(selected),document_id:invalid,source_hash:'d'.repeat(64)}),409);
  await post('',payload({...choose(selected),source_version:'c'.repeat(64)}),409);
  const first=(await post('',payload(choose(selected)))).data.record;
  assert.equal(first.source_stale,false);assert.equal(first.source.status,'approved');assert.equal(first.data.observation,'not_observed');assert.ok(!JSON.stringify(first).includes('PRIVATE'));
  await post('',payload(choose(selected)),409);await post('/'+first.id+'/revision',{client:a,revision:1,data:{...choose(selected),note:''},confirm:true},400);
  const manual={...choose(selected,external),observation:'external_finding_reported',disposition:'retain_for_review',note:'Declared finding, not a technical hold'};
  const edit={client:a,revision:1,data:manual,confirm:true};
  const race=await Promise.all([post('/'+first.id+'/revision',edit,null),post('/'+first.id+'/revision',edit,null)]);assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  const history=(await call('/'+first.id+'/history'+query)).data.history;assert.deepEqual(history.map(x=>x.revision),[2,1]);assert.equal(history[1].data.observation,'not_observed');
  assert.equal((await call(query+'&disposition=review_pending')).data.records.length,0);assert.equal((await call(query+'&disposition=retain_for_review')).data.records.length,1);
  await call('/'+first.id+'?client='+b,{status:404});
  assert.deepEqual(await before(),counts);
  // Same metadata SHA, different name; no private name exposed, source becomes stale.
  await sql(env,"UPDATE documents SET name='PRIVATE CHANGED NAME' WHERE id=?",doc).run();
  assert.equal((await call('/'+first.id+query)).data.record.source_stale,true);
  await post('/'+first.id+'/revision',{client:a,revision:2,data:manual,confirm:true},409);
  const fresh=()=>call('/documents'+query).then(x=>x.data.documents.find(x=>x.id===doc));
  const current=await fresh();assert.notEqual(current.source_version,selected.source_version);
  const amended={client:a,revision:2,data:{...choose(current,external),note:'Declared repeat review'},confirm:true};
  // Metadata change strictly between preflight and atomic SQL INSERT.
  env.DB={prepare:db.prepare.bind(db),batch:async stmts=>{
   await db.prepare("UPDATE documents SET data=? WHERE id=?").bind('{"description":"Synthetic concurrent metadata"}',doc).run();
   return db.batch(stmts);
  }};
  await post('/'+first.id+'/revision',amended,409);env.DB=db;
  assert.equal((await call('/'+first.id+query)).data.record.revision,2);
  const nextSource=await fresh();await post('/'+first.id+'/revision',{...amended,data:{...choose(nextSource,external),note:'Current external declaration'}});
  assert.equal((await call('/'+first.id+query)).data.record.source_stale,false);
  assert.equal((await call('/'+first.id+'/history'+query)).data.history[1].source_stale,true);
  await post('/'+first.id+'/revision',{client:a,revision:3,data:{...choose(docs.find(x=>x.id===pendingDoc)),note:'Change source'},confirm:true},400);
  await sql(env,"UPDATE documents SET status='rejected' WHERE id=?",doc).run();
  assert.equal((await call('/'+first.id+query)).data.record.source_stale,true);
  const currentRejected=await fresh();assert.equal(currentRejected.status,'rejected');
  await post('/'+first.id+'/revision',{client:a,revision:3,data:{...choose(currentRejected,external),note:'Current metadata'},confirm:true});
  const newDigest='0'.repeat(64);await sql(env,'UPDATE documents SET sha256=? WHERE id=?',newDigest,doc).run();
  assert.equal((await call('/'+first.id+query)).data.record.source_stale,true);
  const currentHash=await fresh();assert.equal(currentHash.source_hash,newDigest);
  await sql(env,"UPDATE documents SET object_key='bad-key' WHERE id=?",doc).run();
  assert.equal(await fresh(),undefined);
  assert.equal((await call('/'+first.id+query)).data.record.source_stale,true);
  assert.ok((await db.prepare("SELECT detail FROM audit WHERE action LIKE 'document_security_review.%'").all()).results.every(r=>r.detail===''));
  assert.ok(!(await db.prepare("SELECT data_json,source_json FROM document_security_review").all()).results.some(r=>JSON.stringify(r).includes('PRIVATE')));
  await assert.rejects(sql(env,'UPDATE document_security_review SET disposition=? WHERE id=?','review_pending',first.id).run(),/document_security_review_immutable/);
  await assert.rejects(sql(env,'DELETE FROM document_security_review WHERE id=?',first.id).run(),/document_security_review_immutable/);
  // Live DB clock/caller race; no pending review for the new document is inserted.
  env.DB={prepare:db.prepare.bind(db),batch:async stmts=>{
   await db.prepare("UPDATE sessions SET expires=? WHERE user_id=?").bind(now()-1,owner.id).run();return db.batch(stmts);
  }};
  await post('',payload(choose(docs.find(x=>x.id===pendingDoc))),409);env.DB=db;
  h.now=()=>now()-100;await call(query,{status:403});
 }finally{await mf.dispose()}
});
