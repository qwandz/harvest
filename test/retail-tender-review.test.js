import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleRetailTenderReview,retailTenderCents,retailZSource,retailTenderSnapshot} from '../src/retail-tender-review.js';
const day='2026-02-03',sourceData={kind:'z',date:day,zMode:'standard',zWarning:'',number:'0018',device:'ABC12345',currency:'RON',total:10.01,net:9,vat:1.01,cash:2,card:8.01,other:0};
const client='11111111-1111-4111-8111-111111111111',foreign='22222222-2222-4222-8222-222222222222',same='33333333-3333-4333-8333-333333333333',docId='44444444-4444-4444-8444-444444444444',duplicateId='55555555-5555-4555-8555-555555555555';
const srcRow={id:docId,kind:'z',status:'approved',name:'Synthetic Z',intake_period:'2026-02',duplicate_key:'Z|ABC12345|18',identity_count:1,data:JSON.stringify(sourceData)};
const declared={day,observed_reference:'Synthetic till sheet',cash:'2,01',card:'8',other:'0',settlement:'7,50',fee:'0,50',settlement_reference:'Synthetic terminal settlement'};
test('exact RON observations, explicit zero and unknown; source amount and breakdown validation',()=>{
 assert.equal(retailTenderCents('0'),0);assert.equal(retailTenderCents(''),null);assert.equal(retailTenderCents(null),null);assert.equal(retailTenderCents('0,01'),1);
 for(const v of [0,undefined,'1.000,00','1e4','-1','1.001',' 2','1000000001'])assert.throws(()=>retailTenderCents(v));
 const source=retailZSource(srcRow,day);assert.equal(source.total_cents,1001);assert.equal(source.breakdown_complete,true);
 const snap=retailTenderSnapshot(source,declared);assert.deepEqual(snap.comparison,{state:'complete',cash_difference_cents:1,card_difference_cents:-1,other_difference_cents:0,total_difference_cents:0});assert.equal(snap.settlement.difference_cents,0);
 const unknown=retailTenderSnapshot(source,{...declared,other:null,fee:null});assert.equal(unknown.observed.total_cents,null);assert.equal(unknown.comparison.state,'incomplete');assert.equal(unknown.comparison.total_difference_cents,null);assert.equal(unknown.settlement.difference_cents,null);
 assert.throws(()=>retailTenderSnapshot(source,{...declared,settlement_reference:declared.observed_reference}));
 const mismatch=retailZSource({...srcRow,data:JSON.stringify({...sourceData,other:0.01})},day);assert.equal(mismatch.breakdown_complete,false);
 assert.equal(retailTenderSnapshot(mismatch,declared).comparison.cash_difference_cents,null);
 for(const r of [{...srcRow,identity_count:2},{...srcRow,duplicate_key:'Z|DIFF|18'},{...srcRow,status:'review'},{...srcRow,data:'{broken'},{...srcRow,data:JSON.stringify({...sourceData,zMode:'taxi'})},{...srcRow,data:JSON.stringify({...sourceData,currency:'EUR'})},{...srcRow,data:JSON.stringify({...sourceData,cash:null})},{...srcRow,data:JSON.stringify({...sourceData,total:10.011})}])assert.equal(retailZSource(r,day),null);
 assert.equal(retailZSource(srcRow,'2026-02-04'),null);
});
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
const sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex'),err=(status,message)=>Object.assign(Error(message),{status}),now=()=>Math.floor(Date.now()/1000);
test('native SQLite/D1-shaped private handler: cross-tenant, stale/duplicate/source CAS, immutable history, no payment effects',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 try{
  const env={DB:adapter(db)},h={sha,err,now,tokenFrom:req=>req.headers.get('X-Test-Session'),uuid:()=>crypto.randomUUID(),limit:async()=>{},ok:(v,m)=>{if(!v)throw err(400,m)},accountant:u=>{if(u.role!=='accountant')throw err(403,'Forbidden')},checkClient:async(e,u,c)=>{const r=db.prepare('SELECT * FROM clients WHERE workspace_id=? AND id=?').get(u.workspace_id,c);if(!r)throw err(404,'Not found');return r},first:async(e,s,...a)=>e.DB.prepare(s).bind(...a).first(),all:async(e,s,...a)=>(await e.DB.prepare(s).bind(...a).all()).results,sql:(e,s,...a)=>e.DB.prepare(s).bind(...a),json:(v,s=200)=>new Response(JSON.stringify(v),{status:s})};
  const users={a:{id:'owner',workspace_id:'w',role:'accountant'},b:{id:'client',workspace_id:'w',role:'client'},c:{id:'foreign',workspace_id:'other',role:'accountant'}};
  for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
  for(const [id,w,cui] of [[client,'w','12345678'],[same,'w','12345679'],[foreign,'other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic',cui);
  for(const [token,u] of Object.entries(users)){
   db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(u.id,u.workspace_id,u.role==='client'?client:null,u.id+'@example.invalid',u.id,u.id+'-test',u.role,'unused');
   db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(await sha(token),u.id,now()+3600);
  }
  const addDoc=(id,clientId=client,data=sourceData,dup=srcRow.duplicate_key,status='approved')=>db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,duplicate_key,intake_period) VALUES(?, 'w', ?, 'owner','upload','z','Synthetic Z','application/pdf',?,?,?,?,?, '2026-02')").run(id,clientId,'synthetic/'+id,id,status,JSON.stringify(data),dup);
  addDoc(docId);
  const api='/api/retail-tender-review',path=api+'?client='+client+'&day='+day,detail=api+'/source?client='+client+'&day='+day+'&document='+docId;
  const call=async(p,method='GET',data=null,status=200,who='a')=>{
   const req=new Request('https://example.invalid'+p,{method,headers:{'Content-Type':'application/json','X-Test-Session':who},body:data?JSON.stringify(data):undefined});
   let response;try{response=await handleRetailTenderReview(req,env,users[who],h)}catch(e){if(!e.status)throw e;response=h.json({error:e.message},e.status)}
   assert.equal(response.status,status,p+' '+(response.status===status?'':await response.clone().text()));return response.json();
  };
  await call(path,'GET',null,403,'b');await call(path,'GET',null,404,'c');
  await call(api+'/source?client='+same+'&day='+day+'&document='+docId,'GET',null,404);
  assert.equal((await call(path)).sources.length,1);
  let live=await call(detail);assert.equal(live.source_valid,true);
  const payload={client,document_id:docId,source_hash:live.source_hash,...declared,confirm:true};
  await call(api,'POST',{...payload,source_hash:'0'.repeat(64)},409);
  await call(api,'POST',{...payload,day:'2026-02-04'},409);
  await call(api,'POST',{...payload,other:undefined},400);
  const made=(await call(api,'POST',payload,201)).row;assert.equal(made.version,1);assert.equal(made.state,'pending');
  await call(api,'POST',payload,409);
  const revised=(await call(api,'POST',{...payload,id:made.id,version:1,cash:'2'})).row;assert.equal(revised.version,2);
  await call(api,'POST',{...payload,id:made.id,version:1},409);
  const review=api+'/'+made.id+'/review',history=api+'/'+made.id+'/history?client='+client;
  const reviewed=(await call(review,'POST',{client,version:2,state:'reviewed',reason:'Synthetic review',confirm:true})).row;assert.equal(reviewed.version,3);
  const hist=await call(history);assert.equal(hist.versions.length,3);assert.equal(hist.versions[2].snapshot.observed.cash_cents,201);
  assert.throws(()=>db.prepare("UPDATE retail_tender_versions SET reason='tampered' WHERE review_id=?").run(made.id));
  addDoc(duplicateId,client,sourceData,srcRow.duplicate_key,'review');
  live=await call(detail);assert.equal(live.source_valid,false);assert.equal(live.stale,true);assert.equal((await call(path)).sources.length,0);
  await call(review,'POST',{client,version:3,state:'pending',reason:'Stale source',confirm:true},409);
  db.prepare('DELETE FROM documents WHERE id=?').run(duplicateId);
  db.prepare("UPDATE documents SET data=? WHERE id=?").run(JSON.stringify({...sourceData,total:10.02,card:8.02,net:9.01}),docId);
  assert.equal((await call(detail)).stale,true);
  const newSource=await call(detail),fixed=(await call(api,'POST',{...payload,id:made.id,version:3,source_hash:newSource.source_hash})).row;
  assert.equal(fixed.state,'pending');assert.equal(fixed.version,4);
  // Force session expiration between preflight and the atomic write. A stale
  // application timestamp cannot bypass the SQL wall-clock guard.
  const originalBatch=env.DB.batch;
  h.now=()=>now()-7200;
  env.DB.batch=async function(stmts){db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()-60);return originalBatch.call(this,stmts)};
  await call(review,'POST',{client,version:4,state:'reviewed',reason:'Expired during write',confirm:true},409);
  env.DB.batch=originalBatch;
  await call(path,'GET',null,403);
  db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()+3600);h.now=now;
  assert.equal((await call(detail)).control.version,4);
  db.prepare('DELETE FROM documents WHERE id=?').run(docId);assert.equal((await call(detail)).stale,true);
  const cancelled=(await call(review,'POST',{client,version:4,state:'cancelled',reason:'Missing original',confirm:true})).row;assert.equal(cancelled.version,5);
  assert.equal((await call(history)).versions.length,5);
  assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE action LIKE 'retail_tender.%' AND detail=''").get().n,5);
  for(const table of ['bank_links','bank_allocations','invoice_tracking'])assert.equal(db.prepare('SELECT count(*) AS n FROM '+table).get().n,0);
  // Simulate session revocation after a scoped read, before delivery.
  const orig=env.DB.prepare;env.DB.prepare=sql=>{const p=orig(sql);return {bind(...a){const stmt=p.bind(...a);return sql.startsWith('SELECT * FROM retail_tender_reviews WHERE workspace_id=? AND client_id=? AND day=')?{...stmt,all:async()=>{const rows=await stmt.all();db.prepare("DELETE FROM sessions WHERE user_id='owner'").run();return rows}}:stmt}}};
  await call(path,'GET',null,403);
 }finally{db.close()}
});
