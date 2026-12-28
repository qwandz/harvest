import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {commercialOccurrences,commercialOccurrenceInput,commercialMeterInput} from '../src/commercial-service-plans.js';
import worker from '../src/worker.js';
const c={cadence:'monthly',next_date:'2024-01-31',start_date:'2024-01-01',end_date:'2024-04-30',archived_at:null},today='2025-01-01';
const input={meter_reference:'SYN-METER',unit:'kWh',currency:'RON',from_date:'2024-02-01',to_date:'2024-02-02',from_reference:'Synthetic first reading',to_reference:'Synthetic second reading',from_value:'11,125',to_value:'12,630',rate:'1,23',continuous:true};
test('calendar fixed anchor and explicit disposition rules',()=>{
 assert.deepEqual(commercialOccurrences(c,'2024-01-01','2024-04-30'),['2024-01-31','2024-02-29','2024-03-31','2024-04-30']);
 assert.deepEqual(commercialOccurrences({...c,cadence:'quarterly'},'2024-01-01','2024-04-30'),['2024-01-31','2024-04-30']);
 assert.deepEqual(commercialOccurrences({...c,cadence:'other'},'2024-01-01','2024-04-30'),[]);
 assert.deepEqual(commercialOccurrences({...c,next_date:null},'2024-01-01','2024-04-30'),[]);
 assert.deepEqual(commercialOccurrences({...c,archived_at:'2024-02-01'},'2024-01-01','2024-04-30'),[]);
 assert.deepEqual(commercialOccurrences(c,'2023-02-01','2023-12-31'),[]);
 assert.throws(()=>commercialOccurrences(c,'2024-01-01','2025-01-02'));
 const d={occurrence_date:'2024-02-29',disposition:'missed',reason:'Synthetic manual review'};
 assert.deepEqual(commercialOccurrenceInput(d,c,today),d);
 for(const x of [{...d,occurrence_date:'2024-02-28'},{...d,disposition:'issued'},{...d,reason:''}])assert.throws(()=>commercialOccurrenceInput(x,c,today));
 assert.throws(()=>commercialOccurrenceInput(d,c,'2024-02-29'));
});
test('independent exact usage readings and price, zero explicitly valid, reset and future blocked',()=>{
 const r=commercialMeterInput(input,today);assert.equal(r.usage_milli,1505);assert.equal(r.rate_minor,123);assert.equal(r.total_minor,185);
 assert.equal(commercialMeterInput({...input,from_value:'0',to_value:'0,005',rate:'1'},today).total_minor,1);
 assert.equal(commercialMeterInput({...input,to_value:input.from_value},today).total_minor,0);
 for(const v of [{...input,to_value:'10'},{...input,continuous:false},{...input,from_value:'-1'},{...input,to_value:'12.0001'},{...input,rate:'1.001'},{...input,to_date:'2025-01-02'},{...input,to_reference:''},{...input,invoice:true}])assert.throws(()=>commercialMeterInput(v,today));
});
function adapter(db,hooks={}){return {prepare(sql){return {bind(...args){return {
 first:async()=>{const result=db.prepare(sql).get(...args)??null;hooks.afterFirst?.(sql);return result},
 all:async()=>{const results=db.prepare(sql).all(...args);hooks.afterAll?.(sql);return {results}},
 run:async()=>db.prepare(sql).run(...args)
 }}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('worker anchored occurrences and independent meter worksheets: scope, audit, CAS and no issue',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const client='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',same='33333333-3333-4333-8333-333333333333',origin='https://example.invalid',hooks={},env={DB:adapter(db,hooks)};
 try{
  for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
  for(const [id,w] of [[client,'w'],[other,'other'],[same,'w']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic',id===same?'12345679':'12345678');
  for(const [id,w,cl,role,char] of [['owner','w',null,'accountant','a'],['client','w',client,'client','b'],['foreign','other',null,'accountant','d']]){
   db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,cl,id+'@example.invalid',id,id+'-test',role,'unused');
   const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
  }
  const call=async(p,method='GET',data=null,status=200,who='a')=>{const r=await worker.fetch(new Request(origin+'/api'+p,{method,headers:{Origin:origin,Cookie:'harvest_session='+who.repeat(64),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,status,p+' '+(r.status===status?'':await r.clone().text()));return r.json()};
  const contractInput={client,confirm:true,title:'Synthetic contract',counterparty:'Synthetic counterparty',reference:'SYN-E',start_date:c.start_date,end_date:c.end_date,next_date:c.next_date,cadence:'monthly',template_mode:'none'};
  const contract=(await call('/commercial-contracts','POST',contractInput,201)).contract;
  const sourceBefore=db.prepare('SELECT * FROM commercial_contracts WHERE id=?').get(contract.id);
  const base='/commercial-service-plans/',occ=base+'occurrences',meter=base+'meters',q='?client='+client+'&contract='+contract.id+'&from=2024-01-01&to=2024-04-30';
  await call(occ+q,'GET',null,403,'b');await call(occ+q,'GET',null,404,'d');
  assert.equal((await call(occ+q)).rows.length,4);
  const payload={client,contract_id:contract.id,contract_revision:contract.revision,confirm:true,data:{occurrence_date:'2024-02-29',disposition:'missed',reason:'Synthetic observation'}};
  await call(occ,'POST',{...payload,client:same},404);
  const review=(await call(occ,'POST',payload,201)).record;
  await call(occ,'POST',payload,409);
  assert.equal((await call(occ+q)).rows[1].review.id,review.id);
  const changed={...payload,id:review.id,version:review.version,data:{...payload.data,disposition:'waived'}};
  await call(occ,'POST',changed);await call(occ,'POST',changed,409);
  assert.deepEqual(db.prepare('SELECT * FROM commercial_contracts WHERE id=?').get(contract.id),sourceBefore);
  const update={...contractInput};delete update.client;update.next_date='2024-03-31';update.revision=contract.revision;
  const newContract=(await call('/commercial-contracts/'+contract.id,'PATCH',update)).contract;
  const stale=(await call(occ+q)).rows.find(r=>r.date==='2024-02-29');assert.equal(stale.stale,true);assert.equal(stale.projected_now,false);
  await call(occ,'POST',{...changed,contract_revision:newContract.revision},400);
  const body={client,data:input,confirm:true};
  await call(meter,'POST',{...body,client:other},404);
  const first=(await call(meter,'POST',body,201)).record;assert.equal(first.total_minor,185);
  await call(meter,'POST',body,409);
  const touching={...input,from_date:input.to_date,to_date:'2024-02-03',from_value:input.to_value,to_value:'14'};
  await call(meter,'POST',{...body,data:{...touching,from_value:'12,631'}},409);
  await call(meter,'POST',{...body,data:{...touching,unit:'MWh'}},409);
  const next=(await call(meter,'POST',{...body,data:touching},201)).record;
  await call(meter,'POST',{...body,data:{...touching,from_date:'2024-02-05',to_date:'2024-02-06',from_value:'13',to_value:'14'}},409);
  const correction={...body,id:first.id,version:first.version,data:{...input,rate:'2,00'}};
  const edited=(await call(meter,'POST',correction)).record;assert.equal(edited.total_minor,301);
  await call(meter,'POST',correction,409);
  assert.equal((await call(meter+'?client='+client)).rows.length,2);
  assert.equal((await call(meter+'?client='+same)).rows.length,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM commercial_drafts').get().n,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM documents').get().n,0);
  const logs=db.prepare("SELECT action,target,detail FROM audit WHERE action LIKE 'commercial_service.%'").all();
  assert.equal(logs.length,5);assert.ok(logs.every(x=>x.detail===''));assert.ok(logs.some(x=>x.target===next.id));
  const ownerSession=db.prepare("SELECT hash,user_id,expires FROM sessions WHERE user_id='owner'").get();
  const revoke=()=>db.prepare("DELETE FROM sessions WHERE user_id='owner'").run();
  const restore=()=>db.prepare("INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)").run(ownerSession.hash,ownerSession.user_id,ownerSession.expires);
  for(const [url,sqlMatch] of [[meter+'?client='+client,'FROM commercial_meter_worksheets'],[occ+'?client='+client+'&from=2024-01-01&to=2024-04-30','FROM commercial_contracts'],[occ+q,'FROM commercial_occurrence_reviews']]){
   hooks.afterAll=sql=>{if(sql.includes(sqlMatch))revoke()};
   const denied=await call(url,'GET',null,403);
   assert.ok(!Object.hasOwn(denied,'rows')&&!Object.hasOwn(denied,'contracts'));
   hooks.afterAll=null;restore();
  }
  // The correction commits atomically with its metadata-only audit. If the
  // session is revoked while returning its sensitive row, no row is disclosed.
  hooks.afterFirst=sql=>{if(sql.startsWith('SELECT * FROM commercial_meter_worksheets')&&sql.includes('EXISTS(SELECT 1 FROM sessions'))revoke()};
  const denied=await call(meter,'POST',{...correction,version:edited.version,data:{...input,rate:'3,00'}},403);
  assert.ok(!Object.hasOwn(denied,'record'));
  assert.equal(db.prepare('SELECT rate_minor FROM commercial_meter_worksheets WHERE id=?').get(first.id).rate_minor,300);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit WHERE action LIKE 'commercial_service.%'").get().n,6);
 }finally{db.close()}
});
