import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
const client='11111111-1111-4111-8111-111111111111',same='22222222-2222-4222-8222-222222222222',foreign='33333333-3333-4333-8333-333333333333',p1='44444444-4444-4444-8444-444444444444',p2='55555555-5555-4555-8555-555555555555',p3='66666666-6666-4666-8666-666666666666',recordId='77777777-7777-4777-8777-777777777777',rev='88888888-8888-4888-8888-888888888888',date='2026-02-03',period='2026-02',own='12345678';
const sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex'),err=(status,message)=>Object.assign(Error(message),{status}),now=()=>Math.floor(Date.now()/1000);
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
function database(){const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));return db}
async function fixture(db,handler){
 const env={DB:adapter(db)};let limits=0;
 const h={sha,err,now,tokenFrom:req=>req.headers.get('X-Test-Session'),uuid:()=>crypto.randomUUID(),limit:async()=>{limits++},ok:(v,m)=>{if(!v)throw err(400,m)},accountant:u=>{if(u.role!=='accountant')throw err(403,'Forbidden')},checkClient:async(e,u,c)=>{const r=db.prepare('SELECT * FROM clients WHERE workspace_id=? AND id=?').get(u.workspace_id,c);if(!r)throw err(404,'Not found');return r},first:async(e,s,...a)=>e.DB.prepare(s).bind(...a).first(),all:async(e,s,...a)=>(await e.DB.prepare(s).bind(...a).all()).results,sql:(e,s,...a)=>e.DB.prepare(s).bind(...a),json:(v,s=200)=>new Response(JSON.stringify(v),{status:s})};
 const users={a:{id:'owner',workspace_id:'w',role:'accountant'},b:{id:'client',workspace_id:'w',role:'client'},c:{id:'foreign',workspace_id:'other',role:'accountant'}};
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [[client,'w',own],[same,'w','12345679'],[foreign,'other',own]])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic',cui);
 for(const [token,u] of Object.entries(users)){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(u.id,u.workspace_id,u.role==='client'?client:null,u.id+'@example.invalid',u.id,u.id+'-test',u.role,'unused');
  db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(await sha(token),u.id,now()+3600);
 }
 const call=async(p,method='GET',data=null,status=200,who='a')=>{
  const req=new Request('https://example.invalid'+p,{method,headers:{'Content-Type':'application/json','X-Test-Session':who},body:data?JSON.stringify(data):undefined});
  let response;try{response=await handler(req,env,users[who],h)}catch(e){if(!e.status)throw e;response=h.json({error:e.message},e.status)}
  assert.equal(response.status,status,p+' '+(response.status===status?'':await response.clone().text()));return response.json();
 };
 const addProduct=(id,name,sku,unit='buc',c=client)=>db.prepare("INSERT INTO stock_products(id,workspace_id,client_id,name,sku,sku_key,unit,minimum) VALUES(?,'w',?,?,?,?,?,0)").run(id,c,name,sku,sku.toLowerCase(),unit);
 return {env,h,call,addProduct,limitCalls:()=>limits};
}
import {handleProductionVarianceEvidence,productionActualMilli,projectProductionPlan,productionVarianceSnapshot} from '../src/production-variance-evidence.js';
const products=[{id:p1,name:'Synthetic output',sku:'OUT',unit:'buc'},{id:p2,name:'Synthetic material',sku:'MAT',unit:'kg'},{id:p3,name:'Synthetic secondary',sku:'MAT2',unit:'l'}];
const recipe={id:recordId,title:'Synthetic recipe',revision:rev,archived_at:null,output_product_id:p1,output_quantity:1000,inputs:[{product_id:p2,quantity:2500},{product_id:p3,quantity:500}]};
const obs={run_reference:'RUN-1',observed_on:date,output_reference:'Output sheet',consumption_reference:'Consumption sheet',output_actual:'2',materials:[{product_id:p2,actual:'5'},{product_id:p3,actual:'1'}]};
test('frozen batch plan and exact observed per-unit variances, unknown is not zero',()=>{
 const plan=projectProductionPlan(recipe,products,2);
 assert.equal(plan.output.planned_milli,2000);assert.equal(plan.materials[0].planned_milli,5000);
 assert.equal(productionVarianceSnapshot(plan,obs).comparison,'matched');
 const difference=productionVarianceSnapshot(plan,{...obs,output_actual:'0',materials:[{product_id:p2,actual:'5,001'},{product_id:p3,actual:null}]});
 assert.equal(difference.output.difference_milli,-2000);assert.equal(difference.materials[0].difference_milli,1);assert.equal(difference.materials[1].difference_milli,null);assert.equal(difference.comparison,'mismatch');
 assert.equal(productionVarianceSnapshot(plan,{...obs,output_actual:null}).comparison,'incomplete');
 assert.equal(productionActualMilli('999999999.999'),999999999999);assert.equal(productionActualMilli('0'),0);assert.equal(productionActualMilli(''),null);
 for(const v of [0,'-1','1e3','1.0001','1000000000'])assert.throws(()=>productionActualMilli(v));
 assert.throws(()=>productionVarianceSnapshot(plan,{...obs,materials:[obs.materials[0],obs.materials[0]]}));
 assert.throws(()=>productionVarianceSnapshot(plan,{...obs,output_reference:' consumption SHEET '}));
 assert.throws(()=>projectProductionPlan(recipe,products,1001));
});
test('native recipe snapshots, observation corrections, source/owner CAS and zero stock changes',async()=>{
 const db=database();try{
  const {env,call,addProduct,limitCalls}=await fixture(db,handleProductionVarianceEvidence);
  for(const p of products)addProduct(p.id,p.name,p.sku,p.unit);
  db.prepare("INSERT INTO stock_recipes(id,workspace_id,client_id,title,title_key,output_product_id,output_quantity,inputs,created_by,changed_by,revision) VALUES(?,'w',?,?,?,?,?,?,'owner','owner',?)").run(recordId,client,recipe.title,recipe.title.toLowerCase(),p1,recipe.output_quantity,JSON.stringify(recipe.inputs),rev);
  const api='/api/production-variance-evidence',list=api+'?client='+client,preview=api+'/preview?client='+client+'&recipe='+recordId+'&batches=2';
  await call(list,'GET',null,403,'b');await call(list,'GET',null,404,'c');await call(api+'/preview?client='+same+'&recipe='+recordId+'&batches=2','GET',null,404);
  let live=await call(preview);assert.equal(live.materials.length,2);assert.equal(limitCalls(),0);
  const payload={client,recipe_id:recordId,batches:2,source_hash:live.source_hash,...obs,confirm:true};
  await call(api,'POST',{...payload,source_hash:'0'.repeat(64)},409);
  const made=(await call(api,'POST',{...payload,output_actual:null},201)).row;assert.equal(made.snapshot.output.difference_milli,null);
  await call(api,'POST',payload,409);
  const review=api+'/'+made.id+'/review',history=api+'/'+made.id+'/history?client='+client;
  await call(review,'POST',{client,version:1,state:'reviewed',reason:'Unknown output',confirm:true},400);
  await call(review,'POST',{client,version:1,state:'acknowledged',reason:'Unknown output',confirm:true});
  const corrected=(await call(api,'POST',{...payload,id:made.id,version:2})).row;assert.equal(corrected.snapshot.comparison,'matched');
  const reviewed=(await call(review,'POST',{client,version:3,state:'reviewed',reason:'Observed agreement',confirm:true})).row;assert.equal(reviewed.version,4);
  await call(api,'POST',{...payload,id:made.id,version:3},409);
  const origBatch=env.DB.batch;
  env.DB.batch=async function(stmts){db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()-60);return origBatch.call(this,stmts)};
  await call(review,'POST',{client,version:4,state:'pending',reason:'Expired',confirm:true},409);env.DB.batch=origBatch;
  await call(list,'GET',null,403);db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()+3600);
  env.DB.batch=async function(stmts){db.prepare("UPDATE stock_recipes SET output_quantity=1500,revision=?,reason='Synthetic recipe correction',changed_by='owner' WHERE id=?").run(crypto.randomUUID(),recordId);return origBatch.call(this,stmts)};
  await call(review,'POST',{client,version:4,state:'pending',reason:'Recipe race',confirm:true},409);env.DB.batch=origBatch;
  assert.equal((await call(list)).rows[0].stale,true);
  live=await call(preview);assert.equal(live.output.planned_milli,3000);
  await call(api,'POST',{...payload,id:made.id,version:4,source_hash:live.source_hash},409);
  const cancelled=(await call(review,'POST',{client,version:4,state:'cancelled',reason:'Recipe changed',confirm:true})).row;assert.equal(cancelled.version,5);
  assert.equal((await call(history)).versions.length,5);
  assert.throws(()=>db.prepare("UPDATE production_variance_versions SET reason='tampered' WHERE record_id=?").run(made.id));
  assert.equal(db.prepare('SELECT count(*) AS n FROM stock_moves').get().n,0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM commercial_work_events').get().n,0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE action LIKE 'production_variance.%' AND detail=''").get().n,5);
 }finally{db.close()}
});
