import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleActivityTariffAnnex,tariffMinor,activityTariffInput,activityTariffCounts,activityTariffEstimate} from '../src/activity-tariff-annex.js';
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
 const addDoc=(kind,status,data,intake,c=client)=>{const id=crypto.randomUUID();db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,duplicate_key,intake_period) VALUES(?,'w',?,'owner','upload',?,'Synthetic','application/pdf',?,?,?,?,?,?)").run(id,c,kind,'synthetic/'+id,id,status,typeof data==='string'?data:JSON.stringify(data),'synthetic:'+id,intake);return id};
 return {env,h,call,addDoc,limitCalls:()=>limits};
}
function database(){const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));return db}

const period='2026-02',rates=[{kind:'invoice',included_qty:1,unit:'1.01'},{kind:'receipt',included_qty:0,unit:'0.50'},{kind:'z',included_qty:0,unit:'0'},{kind:'bank',included_qty:0,unit:'0.25'},{kind:'other',included_qty:0,unit:'0'}];
const profileInput={name:'Synthetic tariff',period_from:'2026-01',period_to:'2026-03',fixed:'10',rates};
const row=(kind,status='approved',intake_period=period,date=period+'-03',valid_data=1)=>({id:crypto.randomUUID(),kind,status,intake_period,date,valid_data});
test('explicit RON pricing and stored evidence count, exact excess, unknown distinct from zero',()=>{
 assert.equal(tariffMinor('0'),0);assert.equal(tariffMinor('0,01'),1);
 for(const m of [0,null,'-1','1e3',' 1','1.001','100000000'])assert.throws(()=>tariffMinor(m));
 const profile=activityTariffInput(profileInput);assert.equal(profile.fixed_minor,1000);
 assert.throws(()=>activityTariffInput({...profileInput,rates:rates.slice(0,4)}));
 assert.throws(()=>activityTariffInput({...profileInput,rates:[...rates.slice(0,4),rates[0]]}));
 const rows=[row('invoice'),row('invoice','exported',null),row('receipt'),row('bank'),row('invoice','review'),row('invoice','rejected'),row('other','approved','2026-01',period+'-02')];
 const source=activityTariffCounts(rows,period);assert.deepEqual(source.counts[0],{kind:'invoice',eligible:2,review:1,rejected:1,unknown:0});
 let estimate=activityTariffEstimate(profile,source);assert.equal(estimate.complete,true);assert.equal(estimate.total_minor,1176);
 const unknown=activityTariffCounts([...rows,row('invoice','approved',period,null,0),row('other','review',null,null,0)],period);
 estimate=activityTariffEstimate(profile,unknown);assert.equal(estimate.complete,false);assert.equal(estimate.known_estimate_minor,1176);assert.equal(estimate.total_minor,null);assert.equal(unknown.unknown_unassigned,1);
 assert.equal(activityTariffCounts(Array.from({length:501},()=>row('invoice')),period).withheld,true);
 assert.throws(()=>activityTariffCounts([rows[0],rows[0]],period));
});
test('native profile non-overlap, count annex and revision freshness, owner expiry and no charges',async()=>{
 const db=database();try{
  const {env,h,call,addDoc,limitCalls}=await fixture(db,handleActivityTariffAnnex);
  const date=period+'-03';addDoc('invoice','approved',{date},period);addDoc('invoice','exported',{date},null);addDoc('receipt','approved',{date},period);addDoc('bank','approved',{date},period);
  addDoc('invoice','review',{date},period);addDoc('invoice','rejected',{date},period);addDoc('other','approved',{date},'2026-01');addDoc('invoice','approved',{date},period,same);
  const base='/api/activity-tariff-annex',profiles=base+'/profiles',annexes=base+'/annexes',preview=base+'/preview?client='+client+'&period='+period,list=annexes+'?client='+client+'&period='+period;
  await call(preview,'GET',null,403,'b');await call(preview,'GET',null,404,'c');
  let live=await call(preview);assert.equal(live.profile,null);assert.equal(live.counts[0].eligible,2);assert.equal(limitCalls(),0);
  const payload={client,...profileInput,confirm:true},profile=(await call(profiles,'POST',payload,201)).row;
  await call(profiles,'POST',{...payload,name:'Overlapping synthetic',period_from:'2026-03',period_to:'2026-04'},409);
  await call(profiles,'POST',{...payload,name:'Adjacent synthetic',period_from:'2026-04',period_to:'2026-05'},201);
  live=await call(preview);assert.equal(live.estimate.total_minor,1176);assert.equal(live.profile.id,profile.id);
  const annexPayload={client,period,profile_id:profile.id,profile_version:profile.version,source_hash:live.source_hash,confirm:true};
  await call(annexes,'POST',{...annexPayload,source_hash:'0'.repeat(64)},409);
  const annex=(await call(annexes,'POST',annexPayload,201)).row;
  await call(annexes,'POST',annexPayload,409);assert.equal(annex.snapshot.estimate.total_minor,1176);
  const review=annexes+'/'+annex.id+'/review',history=annexes+'/'+annex.id+'/history?client='+client;
  await call(review,'POST',{client,version:1,state:'acknowledged',reason:'Complete',confirm:true},400);
  const reviewed=(await call(review,'POST',{client,version:1,state:'reviewed',reason:'Known evidence estimate',confirm:true})).row;
  assert.equal(reviewed.version,2);
  const origBatch=env.DB.batch;env.DB.batch=async function(stmts){addDoc('other','review','{broken',null);return origBatch.call(this,stmts)};
  await call(review,'POST',{client,version:2,state:'pending',reason:'Source race',confirm:true},409);env.DB.batch=origBatch;
  assert.equal((await call(list)).rows[0].stale,true);
  live=await call(preview);assert.equal(live.estimate.total_minor,null);assert.equal(live.unknown_unassigned,1);assert.equal(live.estimate.known_estimate_minor,1176);
  const corrected=(await call(annexes,'POST',{...annexPayload,id:annex.id,version:2,source_hash:live.source_hash})).row;assert.equal(corrected.version,3);
  await call(review,'POST',{client,version:3,state:'reviewed',reason:'Unknown',confirm:true},400);
  const ack=(await call(review,'POST',{client,version:3,state:'acknowledged',reason:'Unassigned source observed',confirm:true})).row;assert.equal(ack.version,4);
  const changed=(await call(profiles,'POST',{...payload,id:profile.id,version:1,fixed:'11'})).row;
  assert.equal(changed.version,2);assert.equal((await call(list)).rows[0].stale,true);
  await call(review,'POST',{client,version:4,state:'pending',reason:'Stale tariff',confirm:true},409);
  live=await call(preview);assert.equal(live.estimate.known_estimate_minor,1276);
  env.DB.batch=async function(stmts){db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()-60);return origBatch.call(this,stmts)};
  await call(annexes,'POST',{...annexPayload,id:annex.id,version:4,profile_version:2,source_hash:live.source_hash},409);env.DB.batch=origBatch;
  await call(list,'GET',null,403);db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()+3600);
  assert.equal((await call(history)).versions.length,4);
  assert.throws(()=>db.prepare("UPDATE activity_tariff_annex_versions SET reason='tamper' WHERE record_id=?").run(annex.id));
  const archive=profiles+'/'+profile.id+'/archive';await call(archive,'POST',{client,version:2,confirm:true});live=await call(preview);assert.equal(live.profile,null);assert.equal(live.estimate,null);
  const cancelled=(await call(review,'POST',{client,version:4,state:'cancelled',reason:'No active tariff',confirm:true})).row;assert.equal(cancelled.version,5);
  assert.equal((await call(history)).versions.length,5);
  for(const t of ['practice_fee_charges','practice_fee_events','invoice_tracking','bank_allocations','client_messages'])assert.equal(db.prepare('SELECT count(*) AS n FROM '+t).get().n,0);
 }finally{db.close()}
});
