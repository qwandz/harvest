import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handleSalesWarehouseEvidence,warehouseEvidenceInput,warehouseQuantity,validWarehouseOrder,validWarehouseEvent} from '../src/sales-warehouse-evidence.js';
const uid=()=>crypto.randomUUID();
const pick={order_id:uid(),order_revision:uid(),observed_on:'2020-02-03',reference:'PICK-01',picked:'4.5',packed:'4.001',missing:'1.5',damaged:'0',note:''};
const rma={order_id:pick.order_id,order_revision:pick.order_revision,event_id:uid(),observed_on:'2020-02-03',reference:'RETURN-01',accepted:'1.125',rejected:'0.125',unknown:'0.010',note:''};
test('exact milli quantities and distinct private modes',()=>{
 assert.equal(warehouseQuantity('0,001'),1);assert.equal(warehouseQuantity('999999.999'),999999999);
 for(const x of [0,null,'',' 1','1e2','-1','1.0001','1000000','01'])assert.throws(()=>warehouseQuantity(x));
 assert.equal(warehouseEvidenceInput('pickpack',pick).total,6000);
 assert.equal(warehouseEvidenceInput('rma',rma).total,1260);
 for(const x of [{packed:'5'},{picked:'-1'},{missing:'0.0001'},{observed_on:'2099-01-01'},{refund:true},{note:'token: abc'}])assert.throws(()=>warehouseEvidenceInput('pickpack',{...pick,...x}));
 for(const x of [{accepted:'0',rejected:'0',unknown:'0'},{event_id:'x'},{restock:true},{reference:'https://example.invalid'}])assert.throws(()=>warehouseEvidenceInput('rma',{...rma,...x}));
 assert.throws(()=>warehouseEvidenceInput('rma',pick));
 const order={quantity_milli:6000,fulfilled_milli:2000},event={quantity_milli:1000,observed_on:'2020-02-02'};
 assert.equal(validWarehouseOrder(order),true);assert.equal(validWarehouseEvent(event,order,'2020-03-01'),true);
 for(const bad of [{quantity_milli:1.2},{quantity_milli:0},{quantity_milli:1000000000},{fulfilled_milli:6001},{fulfilled_milli:-1},{fulfilled_milli:1.2}])assert.equal(validWarehouseOrder({...order,...bad}),false);
 for(const bad of [{quantity_milli:0},{quantity_milli:1.2},{quantity_milli:2001},{observed_on:'2020-02-30'},{observed_on:'2099-01-01'}])assert.equal(validWarehouseEvent({...event,...bad},order,'2020-03-01'),false);
});
test('native D1: distinct warehouse observations, CAS, owner scope, active fulfillment and no stock effects',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'warehouse-evidence-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args),err=(status,message)=>Object.assign(Error(message),{status}),sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex');
  const now=()=>Math.floor(Date.now()/1000);
  const h={sql,err,sha,uuid:()=>crypto.randomUUID(),now,tokenFrom:r=>r.headers.get('X-Token'),accountant:u=>{if(u.role!=='accountant')throw err(403,'Role')},ok:(x,m)=>{if(!x)throw err(400,m)},first:(env,s,...a)=>sql(env,s,...a).first(),all:async(env,s,...a)=>(await sql(env,s,...a).all()).results,checkClient:async(env,u,c)=>{if(!await sql(env,'SELECT id FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id).first())throw err(404,'Firm')},limit:async()=>{},json:(v,s=200)=>Response.json(v,{status:s})};
  const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'other',role:'accountant'},client={id:'client',workspace_id:'w',role:'client'},staff={id:'staff',workspace_id:'w',role:'client'};
  const a=uid(),b=uid(),foreign=uid(),order=uid(),otherOrder=uid(),price=uid(),product=uid(),otherProduct=uid(),event=uid(),event2=uid(),reversal=uid();
  for(const w of ['w','other'])await sql(env,'INSERT INTO workspaces(id,name) VALUES(?,?)',w,w).run();
  for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await sql(env,'INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic',cui).run();
  for(const u of [owner,peer,client,staff]){
   await sql(env,'INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===client?a:null,u.id+'@example.invalid',u.id,u.id,u.role,'unused').run();
   await sql(env,'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(u.id),u.id,now()+3600).run();
  }

  for(const [id,c] of [[product,a],[otherProduct,b]])await sql(env,"INSERT INTO stock_products(id,workspace_id,client_id,name,sku,sku_key,unit,minimum) VALUES(?,'w',?,'Synthetic item','SKU-01','sku-01','buc',0)",id,c).run();
  for(const [id,c,p] of [[order,a,product],[otherOrder,b,otherProduct]])await sql(env,"INSERT INTO commercial_work_plans(id,workspace_id,client_id,mode,partner,partner_key,reference,product_id,product_name,sku,unit,currency,unit_price_minor,quantity_milli,due_on,created_by) VALUES(?,'w',?,'orders','PRIVATE PARTNER','private','ORD-01',?,'Synthetic item','SKU-01','buc','RON',100,6000,'2020-02-28','owner')",id,c,p).run();
  await sql(env,"INSERT INTO commercial_work_plans(id,workspace_id,client_id,mode,partner,partner_key,reference,product_id,product_name,sku,unit,currency,unit_price_minor,valid_from,valid_until,discount_kind,discount_value,created_by) VALUES(?,'w',?,'prices','PRIVATE PARTNER','private','PRICE-01',?,'Synthetic item','SKU-01','buc','RON',100,'2020-01-01','2020-12-31','none',0,'owner')",price,a,product).run();
  await sql(env,"INSERT INTO commercial_work_events(id,plan_id,ordinal,kind,quantity_milli,observed_on,reference,created_by) VALUES(?,?,1,'fulfill',2000,'2020-02-02','FUL-01','owner')",event,order).run();
  const base='/api/sales-warehouse-evidence',query='?client='+a;
  const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
   let res;try{res=await handleSalesWarehouseEvidence(new Request('https://example.invalid'+base+path,{method,headers:{'X-Token':u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}
   catch(e){res=Response.json({error:e.message},{status:e.status??500})}
   if(status!==null)assert.equal(res.status,status,path+' '+(res.status===status?'':await res.clone().text()));return {status:res.status,data:await res.json()};
  };
  const post=(p,body,status=201,u=owner)=>call(p,{method:'POST',body,status,u});
  const payload=(mode,data,firm=a)=>({client:firm,mode,data,confirm:true});
  const before=async()=>Object.fromEntries(await Promise.all(['stock_moves','stock_products','commercial_work_plans','commercial_work_events','commercial_drafts','commercial_contracts','journal_drafts','team_members'].map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
  await sql(env,'INSERT INTO team_members(user_id,workspace_id,active,revision) VALUES(?,?,?,?)',staff.id,staff.workspace_id,1,'synthetic').run();

  const counts=await before();
  const orders=(await call('/orders'+query)).data.orders;assert.equal(orders.length,1);assert.equal(orders[0].id,order);assert.equal(orders[0].revision,event);assert.equal(orders[0].fulfilled_milli,2000);assert.ok(!JSON.stringify(orders).includes('PRIVATE PARTNER'));
  const events=(await call('/orders/'+order+'/events'+query)).data;assert.deepEqual(events.events.map(x=>x.id),[event]);
  await call('/orders'+query,{u:client,status:403});await call('/orders'+query,{u:staff,status:403});
  await call('/orders'+query,{u:peer,status:404});await call('/orders'+query,{u:null,status:401});
  await call('/orders/'+otherOrder+'/events'+query,{status:404});await call('/orders/'+price+'/events'+query,{status:404});
  const p={...pick,order_id:order,order_revision:event};
  await post('',payload('pickpack',{...p,order_revision:order}),409);
  await post('',payload('pickpack',{...p,missing:'2'}),400);
  const first=(await post('',payload('pickpack',p))).data.record;assert.equal(first.source.quantity_milli,6000);assert.equal(first.source_stale,false);
  await post('',payload('pickpack',{...p,reference:'DUPLICATE'}),409);
  const correction={client:a,revision:1,data:{...p,packed:'4.500',note:'Synthetic correction'},confirm:true};
  const race=await Promise.all([post('/'+first.id+'/revision',correction,null),post('/'+first.id+'/revision',correction,null)]);assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  assert.deepEqual((await call('/'+first.id+'/history'+query)).data.history.map(x=>x.revision),[2,1]);
  const ret={...rma,order_id:order,order_revision:event,event_id:event};
  await post('',payload('rma',{...ret,accepted:'2'}),400);
  await post('',payload('rma',{...ret,observed_on:'2020-01-01'}),400);
  const returned=(await post('',payload('rma',ret))).data.record;assert.equal(returned.source.event_quantity_milli,2000);
  await post('',payload('rma',{...ret,reference:'OVERLAP'}),409);
  assert.deepEqual(await before(),counts);
  // Concurrent new fulfillment invalidates the selected order revision between read and insert.
  env.DB={prepare:db.prepare.bind(db),batch:async stmts=>{
   await db.prepare("INSERT INTO commercial_work_events(id,plan_id,ordinal,kind,quantity_milli,observed_on,reference,created_by) VALUES(?,?,2,'fulfill',1000,'2020-02-02','FUL-02','owner')").bind(event2,order).run();
   return db.batch(stmts);
  }};
  await post('/'+returned.id+'/revision',{client:a,revision:1,data:{...ret,accepted:'1.2',note:'Changed observation'},confirm:true},409);env.DB=db;
  assert.equal((await call('/'+returned.id+query)).data.record.source_stale,true);
  assert.equal((await call('/'+first.id+query)).data.record.source_stale,true);
  const update={client:a,revision:1,data:{...ret,order_revision:event2,note:'Fresh source'},confirm:true};
  await post('/'+returned.id+'/revision',update);
  await post('/'+returned.id+'/revision',{client:a,revision:2,data:{...update.data,event_id:event2},confirm:true},400);
  const secondReturn=(await post('',payload('rma',{...ret,order_revision:event2,event_id:event2,accepted:'0.5',rejected:'0.5',unknown:'0'}))).data.record;
  await sql(env,"INSERT INTO commercial_work_events(id,plan_id,ordinal,kind,reversal_of,reason,created_by) VALUES(?,?,3,'reverse',?,'Synthetic reversal','owner')",reversal,order,event).run();
  assert.equal((await call('/'+returned.id+query)).data.record.source_stale,true);
  await post('/'+returned.id+'/revision',{client:a,revision:2,data:{...update.data,order_revision:reversal},confirm:true},409);
  assert.deepEqual((await call('/orders/'+order+'/events'+query)).data.events.map(x=>x.id),[event2]);
  await post('/'+secondReturn.id+'/revision',{client:a,revision:1,data:{...secondReturn.data,order_revision:reversal,note:'Current event'},confirm:true});
  assert.equal((await call('/'+secondReturn.id+query)).data.record.source_stale,false);
  await assert.rejects(sql(env,'UPDATE sales_warehouse_evidence SET total_milli=1 WHERE id=?',returned.id).run(),/sales_warehouse_evidence_immutable/);
  await assert.rejects(sql(env,'DELETE FROM sales_warehouse_evidence WHERE id=?',returned.id).run(),/sales_warehouse_evidence_immutable/);
  assert.ok((await db.prepare("SELECT detail FROM audit WHERE action LIKE 'sales_warehouse_evidence.%'").all()).results.every(r=>r.detail===''));
  const newCounts=await before();assert.deepEqual(newCounts,{...counts,commercial_work_events:counts.commercial_work_events+2});
  // Legacy rows inserted outside the guarded source API must not become selectable evidence.
  const badDate=uid(),overfilled=uid();
  await sql(env,"INSERT INTO commercial_work_events(id,plan_id,ordinal,kind,quantity_milli,observed_on,reference,created_by) VALUES(?,?,1,'fulfill',2000,'2020-02-30','BAD-DATE','owner')",badDate,otherOrder).run();
  await post('',payload('rma',{...ret,order_id:otherOrder,order_revision:badDate,event_id:badDate},b),409);
  await call('/orders/'+otherOrder+'/events?client='+b,{status:409});
  await sql(env,"INSERT INTO commercial_work_events(id,plan_id,ordinal,kind,quantity_milli,observed_on,reference,created_by) VALUES(?,?,2,'fulfill',5000,'2020-02-02','BAD-TOTAL','owner')",overfilled,otherOrder).run();
  await post('',payload('pickpack',{...p,order_id:otherOrder,order_revision:overfilled},b),409);
  await sql(env,'UPDATE sessions SET expires=? WHERE user_id=?',now()-1,owner.id).run();h.now=()=>now()-100;
  await call('/orders'+query,{status:403});
 }finally{await mf.dispose()}
});
