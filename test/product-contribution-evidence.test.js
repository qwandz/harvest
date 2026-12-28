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
import {handleSalesDeliveryMatch} from '../src/sales-delivery-match.js';
import {handleProductContributionEvidence,contributionCostMinor,contributionClaimStatus,productContributionSnapshot} from '../src/product-contribution-evidence.js';
const product={id:p1,name:'Synthetic product',sku:'P1',unit:'buc'},otherProduct={id:p2,name:'Synthetic other',sku:'P2',unit:'buc'},docId='99999999-9999-4999-8999-999999999999',buyer='87654321';
const invoice={kind:'invoice',date,number:'INV-1',seller:{cui:own,country:'RO',name:'Synthetic owner'},buyer:{cui:buyer,country:'RO',name:'Synthetic buyer'},currency:'RON',net:30,vat:5.70,total:35.70,reverse:'no',cashVAT:'no',creditNote:false,invoiceTypeCode:'380',lines:[{description:'Explicit line 1',unit:'H87',quantity:1,net:10,vat:1.90},{description:'Explicit line 2',unit:'C62',quantity:2,net:20,vat:3.80}]};
const selected=l=>({line:{document_id:l.document_id,line_index:l.line_index,source_hash:l.source_hash},product_reference:'Manual explicit item source',cost_amount:null,cost_quantity:l.quantity_milli===1000?'1':'2',cost_unit:'buc',cost_currency:'RON',cost_source:null,cost_locator:null,cost_date:null});
const known={cost_amount:'8',cost_source:'Synthetic cost sheet',cost_locator:'Row A',cost_date:date};
test('explicit net revenue vs exact declared cost, D changed-content identity conflict and no fake cost',()=>{
 const l={document_id:docId,line_index:0,source_hash:'a'.repeat(64),invoice_content_hash:'b'.repeat(64),invoice_identity:JSON.stringify(['RO:'+own,'INV-1',date]),quantity_milli:1000,unit:'buc',currency:'RON',net_minor:1000,gross_minor:1190};
 const source={product,currency:'RON',lines:[l]};
 let snap=productContributionSnapshot(source,selected(l));assert.equal(snap.contribution_minor,null);assert.equal(snap.revenue_minor,1000);
 snap=productContributionSnapshot(source,{...selected(l),...known});assert.equal(snap.contribution_minor,200);
 assert.equal(productContributionSnapshot(source,{...selected(l),...known,cost_amount:'12'}).contribution_minor,-200);
 assert.equal(productContributionSnapshot(source,{...selected(l),...known,cost_amount:'0'}).contribution_minor,1000);
 assert.throws(()=>productContributionSnapshot(source,{...selected(l),...known,cost_quantity:'0.99'}));
 assert.throws(()=>productContributionSnapshot(source,{...selected(l),...known,cost_currency:'EUR'}));
 assert.throws(()=>productContributionSnapshot(source,{...selected(l),cost_amount:'8'}));
 for(const v of [0,'-1','1.001','1e3',' 1'])assert.throws(()=>contributionCostMinor(v));
 const claim={document_id:docId,invoice_identity:l.invoice_identity,invoice_content_hash:l.invoice_content_hash,line_index:0,order_id:recordId,product_id:p2};
 assert.equal(contributionClaimStatus(l,product,[claim],[]).product_conflict,true);
 assert.equal(contributionClaimStatus(l,otherProduct,[claim],[]).product_conflict,false);
 assert.equal(contributionClaimStatus(l,product,[{...claim,line_index:1}],[]).product_conflict,false);
 assert.equal(contributionClaimStatus(l,product,[{...claim,line_index:1,invoice_content_hash:'c'.repeat(64)}],[]).product_conflict,true);
 assert.equal(contributionClaimStatus(l,product,[],[{...claim,line_index:1,invoice_content_hash:'c'.repeat(64),record_id:recordId}]).contribution_content_conflict,true);
});
test('native contribution owner scope, D product link, cost and line claims, changed invoice order and no posting',async()=>{
 const db=database();try{
  const {env,call,addProduct,limitCalls}=await fixture(db,handleProductContributionEvidence);
  addProduct(p1,product.name,product.sku);addProduct(p2,otherProduct.name,otherProduct.sku);
  const addDocument=(id,data)=>db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,duplicate_key,intake_period) VALUES(?,'w',?,'owner','upload','invoice','Synthetic invoice','application/pdf',?,?,'approved',?,?,?)").run(id,client,'synthetic/'+id,id.replaceAll('-','').repeat(2),JSON.stringify(data),own+'|'+data.number+'|'+date,period);
  addDocument(docId,invoice);
  const api='/api/product-contribution-evidence',list=api+'?client='+client, preview=(id=p1)=>api+'/preview?client='+client+'&period='+period+'&product='+id+'&currency=RON';
  await call(list,'GET',null,403,'b');await call(list,'GET',null,404,'c');
  await call(api+'/preview?client='+same+'&period='+period+'&product='+p1+'&currency=RON','GET',null,404);
  let live=await call(preview());assert.equal(live.lines.length,2);assert.equal(limitCalls(),0);
  // Seed a synthetic D observation using its final source-content claim schema.
  const orderId=crypto.randomUUID(),dMatch=crypto.randomUUID(),l=live.lines[0];
  db.prepare("INSERT INTO commercial_work_plans(id,workspace_id,client_id,mode,partner,partner_key,reference,product_id,product_name,sku,unit,currency,unit_price_minor,quantity_milli,due_on,created_by) VALUES(?,'w',?,'orders','Synthetic partner','synthetic partner','ORDER',?,?,?,'buc','RON',1000,1000,?,'owner')").run(orderId,client,p1,product.name,product.sku,date);
  db.prepare("INSERT INTO sales_delivery_matches(id,workspace_id,client_id,order_id,period,source_hash,snapshot,created_by,changed_by) VALUES(?,'w',?,?,?,?,?,'owner','owner')").run(dMatch,client,orderId,period,'a'.repeat(64),JSON.stringify({lines:[{document_id:l.document_id,invoice_identity:l.invoice_identity,invoice_content_hash:l.invoice_content_hash,line_index:l.line_index}]}));
  live=await call(preview());assert.equal(live.lines[0].product_conflict,false);assert.equal(live.lines[0].used_by_order,orderId);
  const conflict=await call(preview(p2));assert.equal(conflict.lines[0].product_conflict,true);assert.equal(conflict.lines[1].product_conflict,false);
  await call(api,'POST',{client,period,product_id:p2,currency:'RON',source_hash:conflict.source_hash,...selected(conflict.lines[0]),confirm:true},400);
  const payload={client,period,product_id:p1,currency:'RON',source_hash:live.source_hash,...selected(live.lines[0]),confirm:true};
  const made=(await call(api,'POST',payload,201)).row;assert.equal(made.snapshot.contribution_minor,null);
  await call(api,'POST',payload,400);
  const review=api+'/'+made.id+'/review',history=api+'/'+made.id+'/history?client='+client;
  await call(review,'POST',{client,version:1,state:'reviewed',reason:'Unknown cost',confirm:true},400);
  await call(review,'POST',{client,version:1,state:'acknowledged',reason:'Unknown cost',confirm:true});
  const corrected=(await call(api,'POST',{...payload,...known,id:made.id,version:2})).row;assert.equal(corrected.snapshot.contribution_minor,200);
  await call(review,'POST',{client,version:3,state:'reviewed',reason:'Declared cost comparison',confirm:true});
  const other=await call(preview(p2));
  await call(api,'POST',{client,period,product_id:p2,currency:'RON',source_hash:other.source_hash,...selected(other.lines[1]),...known,cost_source:'synthetic COST sheet',cost_locator:'row a',confirm:true},409);
  const origBatch=env.DB.batch;
  env.DB.batch=async function(stmts){db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()-60);return origBatch.call(this,stmts)};
  await call(review,'POST',{client,version:4,state:'pending',reason:'Expired',confirm:true},409);env.DB.batch=origBatch;
  await call(list,'GET',null,403);db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()+3600);
  env.DB.batch=async function(stmts){db.prepare('UPDATE documents SET data=? WHERE id=?').run(JSON.stringify({...invoice,lines:[...invoice.lines].reverse()}),docId);return origBatch.call(this,stmts)};
  await call(review,'POST',{client,version:4,state:'pending',reason:'Source race',confirm:true},409);env.DB.batch=origBatch;
  live=await call(preview());assert.ok(live.lines.every(x=>x.product_conflict));assert.ok(live.lines.every(x=>x.contribution_content_conflict));assert.equal((await call(list)).rows[0].stale,true);
  const cancelled=(await call(review,'POST',{client,version:4,state:'cancelled',reason:'Invoice reordered',confirm:true})).row;assert.equal(cancelled.version,5);
  assert.equal((await call(history)).versions.length,5);
  assert.throws(()=>db.prepare("UPDATE product_contribution_versions SET reason='tampered' WHERE record_id=?").run(made.id));
  assert.equal(db.prepare('SELECT count(*) AS n FROM product_contribution_line_claims').get().n,1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM product_contribution_cost_claims').get().n,1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM sales_delivery_matches').get().n,1);
  for(const t of ['stock_moves','commercial_work_events','invoice_tracking','bank_allocations','practice_fee_charges'])assert.equal(db.prepare('SELECT count(*) AS n FROM '+t).get().n,0);
 }finally{db.close()}
});

test('reciprocal later D cannot use a conflicting contribution line or reordered invoice, same product coexists and stales E',async()=>{
 const db=database();try{
  const {env,h,call,addProduct}=await fixture(db,handleProductContributionEvidence);
  addProduct(p1,product.name,product.sku);addProduct(p2,otherProduct.name,otherProduct.sku);
  const invoiceContent=JSON.stringify(invoice);
  db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,duplicate_key,intake_period) VALUES(?,'w',?,'owner','upload','invoice','Synthetic invoice','application/pdf',?,?,'approved',?,?,?)").run(docId,client,'synthetic/'+docId,docId.replaceAll('-','').repeat(2),invoiceContent,own+'|'+invoice.number+'|'+date,period);
  const e='/api/product-contribution-evidence',ePreview=e+'/preview?client='+client+'&period='+period+'&product='+p1+'&currency=RON';
  const initial=await call(ePreview);
  const contribution=(await call(e,'POST',{client,period,product_id:p1,currency:'RON',source_hash:initial.source_hash,...selected(initial.lines[0]),...known,confirm:true},201)).row;
  const orders=[];
  for(const p of [product,otherProduct]){
   const order_id=crypto.randomUUID(),fulfillment=crypto.randomUUID();
   db.prepare("INSERT INTO commercial_work_plans(id,workspace_id,client_id,mode,partner,partner_key,reference,product_id,product_name,sku,unit,currency,unit_price_minor,quantity_milli,due_on,created_by) VALUES(?,'w',?,'orders','Synthetic partner','synthetic partner','ORDER',?,?,?,'buc','RON',1000,1000,?,'owner')").run(order_id,client,p.id,p.name,p.sku,date);
   db.prepare("INSERT INTO commercial_work_events(id,plan_id,ordinal,kind,quantity_milli,observed_on,reference,created_by) VALUES(?,?,1,'fulfill',1000,?,'Synthetic delivery','owner')").run(fulfillment,order_id,date);
   orders.push({order_id,fulfillment,product_id:p.id});
  }
  const d='/api/sales-delivery-match',dCall=async(path,method='GET',body=null,status=200)=>{
   let r;try{r=await handleSalesDeliveryMatch(new Request('https://example.invalid'+path,{method,headers:{'Content-Type':'application/json','X-Test-Session':'a'},body:body?JSON.stringify(body):undefined}),env,{id:'owner',workspace_id:'w',role:'accountant'},h)}catch(x){if(!x.status)throw x;r=h.json({error:x.message},x.status)}
   assert.equal(r.status,status,await r.clone().text());return r.json();
  },preview=o=>d+'/preview?client='+client+'&order='+o.order_id+'&period='+period;
  const payload=(o,live,index=0)=>({client,period,order_id:o.order_id,source_hash:live.source_hash,fulfillment_ids:[o.fulfillment],lines:[{document_id:live.lines[index].document_id,line_index:live.lines[index].line_index,source_hash:live.lines[index].source_hash,product_id:o.product_id}],partner_cui:buyer,partner_reference:'Synthetic buyer identity',price_basis:'unknown',price_reference:null,confirm:true});
  const bad=await dCall(preview(orders[1]));assert.equal(bad.lines[0].contribution_conflict,true);
  await dCall(d,'POST',payload(orders[1],bad),409);
  // Direct underlying INSERT must also fail closed, independently of preview.
  const badLine=bad.lines[0],fakeId=crypto.randomUUID();
  assert.throws(()=>db.prepare("INSERT INTO sales_delivery_matches(id,workspace_id,client_id,order_id,period,source_hash,snapshot,created_by,changed_by) VALUES(?,'w',?,?,?,?,?,'owner','owner')").run(fakeId,client,orders[1].order_id,period,'a'.repeat(64),JSON.stringify({lines:[badLine]})),/sales_delivery_contribution_conflict/);

  db.prepare('UPDATE documents SET data=? WHERE id=?').run(JSON.stringify({...invoice,lines:[...invoice.lines].reverse()}),docId);
  const changed=await dCall(preview(orders[0]));assert.ok(changed.lines.every(x=>x.contribution_conflict));await dCall(d,'POST',payload(orders[0],changed,1),409);
  db.prepare('UPDATE documents SET data=? WHERE id=?').run(invoiceContent,docId);
  const good=await dCall(preview(orders[0]));assert.equal(good.lines[0].contribution_conflict,false);
  const accepted=(await dCall(d,'POST',payload(orders[0],good),201)).row;
  assert.equal(accepted.snapshot.lines[0].product_id,p1);
  const eList=await call(e+'?client='+client);assert.equal(eList.rows.find(r=>r.id===contribution.id).stale,true);
  assert.equal(db.prepare('SELECT count(*) AS n FROM sales_delivery_matches').get().n,1);
 }finally{db.close()}
});
