import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleSupplierGapSuggestions,projectSupplierGaps,supplierGapPeriods} from '../src/supplier-gap-suggestions.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
const sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex'),err=(status,message)=>Object.assign(Error(message),{status}),now=()=>Math.floor(Date.now()/1000);
const client='11111111-1111-4111-8111-111111111111',foreign='22222222-2222-4222-8222-222222222222',same='33333333-3333-4333-8333-333333333333';
async function fixture(db,handler){
 const env={DB:adapter(db)};let limits=0;
 const h={sha,err,now,tokenFrom:req=>req.headers.get('X-Test-Session'),uuid:()=>crypto.randomUUID(),limit:async()=>{limits++},ok:(v,m)=>{if(!v)throw err(400,m)},accountant:u=>{if(u.role!=='accountant')throw err(403,'Forbidden')},checkClient:async(e,u,c)=>{const r=db.prepare('SELECT * FROM clients WHERE workspace_id=? AND id=?').get(u.workspace_id,c);if(!r)throw err(404,'Not found');return r},first:async(e,s,...a)=>e.DB.prepare(s).bind(...a).first(),all:async(e,s,...a)=>(await e.DB.prepare(s).bind(...a).all()).results,sql:(e,s,...a)=>e.DB.prepare(s).bind(...a),json:(v,s=200)=>new Response(JSON.stringify(v),{status:s})};
 const users={a:{id:'owner',workspace_id:'w',role:'accountant'},b:{id:'client',workspace_id:'w',role:'client'},c:{id:'foreign',workspace_id:'other',role:'accountant'}};
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [[client,'w','12345678'],[same,'w','12345679'],[foreign,'other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic',cui);
 for(const [token,u] of Object.entries(users)){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(u.id,u.workspace_id,u.role==='client'?client:null,u.id+'@example.invalid',u.id,u.id+'-test',u.role,'unused');
  db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(await sha(token),u.id,now()+3600);
 }
 const call=async(p,method='GET',data=null,status=200,who='a')=>{
  const req=new Request('https://example.invalid'+p,{method,headers:{'Content-Type':'application/json','X-Test-Session':who},body:data?JSON.stringify(data):undefined});
  let response;try{response=await handler(req,env,users[who],h)}catch(e){if(!e.status)throw e;response=h.json({error:e.message},e.status)}
  assert.equal(response.status,status,p+' '+(response.status===status?'':await response.clone().text()));return response.json();
 };
 const addDoc=(kind,status,data,intake,c=client,opts={})=>{const id=crypto.randomUUID(),sha256=opts.sha256??id.replaceAll('-','').repeat(2);let duplicate='synthetic:'+id;
  if(kind==='invoice'){if(typeof data==='object'&&data){data={...data,number:data.number??id,seller:data.seller??{cui:'87654321',country:'RO',name:'Synthetic vendor'}};duplicate=[String(data.seller.cui??'').toUpperCase().replace(/^RO\s*/,'').replace(/\s/g,''),data.number.trim().toUpperCase(),data.date].every(Boolean)?[String(data.seller.cui).toUpperCase().replace(/^RO\s*/,'').replace(/\s/g,''),data.number.trim().toUpperCase(),data.date].join('|'):null}else duplicate=null}
  if(Object.hasOwn(opts,'duplicate_key'))duplicate=opts.duplicate_key;
  db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,duplicate_key,intake_period) VALUES(?,'w',?,'owner','upload',?,'Synthetic','application/pdf',?,?,?,?,?,?)").run(id,c,kind,'synthetic/'+id,sha256,status,typeof data==='string'?data:JSON.stringify(data),duplicate,intake);return id};
 return {env,h,call,addDoc,limitCalls:()=>limits};
}
function database(){const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));return db}

const period='2026-02',prior=['2025-11','2025-12','2026-01'],own='12345678',supplier='87654321',other='87654322',key='RO:'+supplier;
const row=(p,cui=supplier,over={})=>{const id=crypto.randomUUID(),r={id,status:'approved',date:p+'-03',intake_period:p,number:'DEM-'+id,seller_cui:cui,seller_country:'RO',seller_name:'Synthetic supplier',buyer_cui:own,buyer_country:'RO',total:1,credit_note:0,invoice_type:'380',valid_data:1,sha256:id.replaceAll('-','').repeat(2),duplicate_sha:0,duplicate_identity:0,...over};return {...r,duplicate_key:Object.hasOwn(over,'duplicate_key')?over.duplicate_key:[String(r.seller_cui??'').toUpperCase().replace(/^RO\s*/,'').replace(/\s/g,''),r.number.toUpperCase(),r.date].join('|')}};
const packets=prior.map(period=>({period,status:'submitted'}));
test('deterministic prior 2-of-3, complete observation, exact domestic identity, present/ambiguous suppression',()=>{
 assert.deepEqual(supplierGapPeriods(period),prior);
 const rows=[row(prior[0]),row(prior[0]),row(prior[1],'RO '+supplier),row(prior[2],other)];
 let r=projectSupplierGaps(rows,packets,period,own);assert.equal(r.withheld,false);assert.equal(r.candidates.length,1);assert.equal(r.candidates[0].supplier_key,key);assert.equal(r.candidates[0].month_count,2);assert.equal(r.candidates[0].months[0].count,2);
 for(const status of ['review','approved','exported','rejected'])assert.equal(projectSupplierGaps([...rows,row(period,supplier,{status,date:'wrong-date'})],packets,period,own).candidates.length,0);
 assert.equal(projectSupplierGaps([...rows,row('2026-01',supplier,{status:'review',intake_period:period})],packets,period,own).candidates.length,0);
 assert.equal(projectSupplierGaps([...rows,row(period,supplier,{seller_cui:null})],packets,period,own).withheld,true);
 assert.equal(projectSupplierGaps([...rows,row(period,supplier,{date:null,intake_period:null})],packets,period,own).withheld,true);
 assert.equal(projectSupplierGaps(rows,packets.slice(0,2),period,own).withheld,true);
 assert.equal(projectSupplierGaps(rows.filter(x=>x.intake_period!==prior[2]),packets,period,own).withheld,true);
 const foreignRows=[row(prior[0],supplier,{seller_country:'DE'}),row(prior[0],other),row(prior[1],supplier,{credit_note:1}),row(prior[1],other),row(prior[2],other)];
 assert.equal(projectSupplierGaps(foreignRows,packets,period,own).candidates[0].supplier_cui,other);
 for(const flag of [{duplicate_sha:1},{duplicate_identity:1},{valid_data:0},{sha256:'legacy-invalid'},{duplicate_key:'incorrect-key'}]){const guarded=projectSupplierGaps([row(prior[0]),row(prior[1],supplier,flag),row(prior[1],other),row(prior[2],other)],packets,period,own);assert.equal(guarded.withheld,false);assert.equal(guarded.candidates.some(c=>c.supplier_key===key),false);assert.ok(guarded.historical_duplicate_excluded+guarded.historical_invalid_excluded>=1);}
 assert.equal(projectSupplierGaps(Array.from({length:501},()=>row(prior[0])),packets,period,own).withheld,true);
});
test('native owner-scoped supplier suggestions, source race, decision history and no requests',async()=>{
 const db=database();try{
  const {env,h,call,addDoc,limitCalls}=await fixture(db,handleSupplierGapSuggestions);
  const add=(p,cui=supplier,status='approved',intake=p,date=p+'-03')=>addDoc('invoice',status,{date,number:'INV-'+p,seller:{cui,country:'RO',name:'Synthetic vendor'},buyer:{cui:own,country:'RO'},creditNote:false,invoiceTypeCode:'380',total:1},intake);
  for(const m of prior)db.prepare("INSERT INTO monthly_packets(workspace_id,client_id,period,status) VALUES('w',?,?,'submitted')").run(client,m);
  const first=add(prior[0]);add(prior[1]);add(prior[2],other);
  const api='/api/supplier-gap-suggestions',q=api+'?client='+client+'&period='+period;
  await call(q,'GET',null,403,'b');await call(q,'GET',null,404,'c');
  let live=await call(q);assert.equal(live.candidates.length,1);assert.equal(limitCalls(),0);
  await call(api+'?client='+same+'&period='+period);assert.equal(limitCalls(),0);
  const payload={client,period,supplier_key:key,source_hash:live.source_hash,decision:'watch',reason:'Synthetic observation',confirm:true};
  await call(api,'POST',{...payload,source_hash:'0'.repeat(64)},409);
  const made=(await call(api,'POST',payload,201)).row;assert.equal(made.version,1);assert.equal(made.stale,false);
  await call(api,'POST',payload,409);
  const corrected=(await call(api,'POST',{...payload,id:made.id,version:1,decision:'acknowledged'})).row;assert.equal(corrected.version,2);
  await call(api,'POST',{...payload,id:made.id,version:1},409);
  const history=api+'/'+made.id+'/history?client='+client;assert.equal((await call(history)).versions.length,2);
  assert.throws(()=>db.prepare("UPDATE supplier_gap_versions SET reason='tamper' WHERE record_id=?").run(made.id));
  // Legacy duplicate identity, even an unapproved stored copy, blocks historical eligibility.
  const dupKey=db.prepare('SELECT duplicate_key FROM documents WHERE id=?').get(first).duplicate_key;
  const dup=addDoc('invoice','review',{date:prior[0]+'-03',number:'INV-'+prior[0],seller:{cui:supplier,country:'RO',name:'Synthetic vendor'},buyer:{cui:own,country:'RO'},total:1},prior[0],client,{duplicate_key:dupKey});
  live=await call(q);assert.equal(live.withheld,true);assert.ok(live.historical_duplicate_excluded>=1);assert.equal(live.rows[0].stale,true);
  db.prepare('DELETE FROM documents WHERE id=?').run(dup);assert.equal((await call(q)).source_hash,payload.source_hash);
  const origBatch=env.DB.batch;let appeared;
  env.DB.batch=async function(stmts){appeared=add(period,supplier,'review');return origBatch.call(this,stmts)};
  await call(api,'POST',{...payload,id:made.id,version:2},409);env.DB.batch=origBatch;
  live=await call(q);assert.equal(live.candidates.length,0);assert.equal(live.rows[0].stale,true);
  db.prepare('DELETE FROM documents WHERE id=?').run(appeared);
  live=await call(q);assert.equal(live.source_hash,payload.source_hash);
  env.DB.batch=async function(stmts){db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()-60);return origBatch.call(this,stmts)};
  await call(api,'POST',{...payload,id:made.id,version:2},409);env.DB.batch=origBatch;
  await call(q,'GET',null,403);db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()+3600);
  addDoc('invoice','review','{invalid',null);live=await call(q);assert.equal(live.withheld,true);assert.equal(live.source_hash,null);assert.equal(live.rows[0].stale,true);
  assert.equal((await call(history)).versions.length,2);
  assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE action LIKE 'supplier_gap.%' AND detail=''").get().n,2);
  for(const t of ['workflow_tasks','workflow_task_documents','client_messages','bank_allocations'])assert.equal(db.prepare('SELECT count(*) AS n FROM '+t).get().n,0);
 }finally{db.close()}
});
