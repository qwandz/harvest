import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleSalesDeliveryMatch,salesOrderSource,salesInvoiceCandidates,salesMatchSnapshot} from '../src/sales-delivery-match.js';
const period='2026-02',date=period+'-03',client='11111111-1111-4111-8111-111111111111',foreign='22222222-2222-4222-8222-222222222222',same='33333333-3333-4333-8333-333333333333';
const orderId='44444444-4444-4444-8444-444444444444',order2='55555555-5555-4555-8555-555555555555',product='66666666-6666-4666-8666-666666666666',fulfill='77777777-7777-4777-8777-777777777777',fulfill2='88888888-8888-4888-8888-888888888888',docId='99999999-9999-4999-8999-999999999999';
const own='12345678',buyer='87654321';
const plan={id:orderId,mode:'orders',partner:'Synthetic free-text partner',reference:'ORDER-1',product_id:product,product_name:'Synthetic product',sku:'DEMO-1',unit:'buc',currency:'RON',quantity_milli:2000,unit_price_minor:1000,due_on:date};
const event={id:fulfill,plan_id:orderId,ordinal:1,kind:'fulfill',quantity_milli:1000,observed_on:date,reference:'Synthetic observed delivery',reversal_of:null};
const invoice={kind:'invoice',date,number:'INV-1',seller:{cui:own,country:'RO',name:'Synthetic owner'},buyer:{cui:buyer,country:'RO',name:'Synthetic buyer'},currency:'RON',net:15,vat:2.85,total:17.85,reverse:'no',cashVAT:'no',creditNote:false,invoiceTypeCode:'380',lines:[{description:'Explicit line 1',unit:'H87',quantity:1,net:10,vat:1.90},{description:'Explicit line 2',unit:'C62',quantity:0.5,net:5,vat:0.95}]};
const raw={id:docId,name:'Synthetic invoice',status:'approved',sha256:'a'.repeat(64),duplicate_key:own+'|INV-1|'+date,valid_data:1,duplicate_sha:0,duplicate_identity:0,data:JSON.stringify(invoice)};
const sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex'),err=(status,message)=>Object.assign(Error(message),{status}),now=()=>Math.floor(Date.now()/1000);
const selection=(line,order_id=orderId,fulfillment_id=fulfill)=>({order_id,fulfillment_ids:[fulfillment_id],lines:[{document_id:line.document_id,line_index:line.line_index,source_hash:line.source_hash,product_id:product}],partner_cui:'RO '+buyer,partner_reference:'Synthetic buyer identity source',price_basis:'unknown',price_reference:null});
test('explicit product and buyer link, observed quantity, unknown or independently confirmed monetary basis',async()=>{
 const order=salesOrderSource(plan,[event]);assert.equal(order.order.fulfilled_milli,1000);
 const eligible=await salesInvoiceCandidates([raw],own,order.order,period,sha);assert.equal(eligible.lines.length,2);
 assert.equal(eligible.lines[0].unit,'buc');assert.equal(eligible.lines[0].quantity_milli,1000);
 const source={...order,...eligible},selected=selection(eligible.lines[0]);
 let snapshot=salesMatchSnapshot(source,selected);
 assert.equal(snapshot.quantity_difference_milli,0);assert.equal(snapshot.monetary_difference_minor,null);assert.equal(snapshot.expected_minor,null);assert.equal(snapshot.comparison,'incomplete');
 snapshot=salesMatchSnapshot(source,{...selected,price_basis:'net',price_reference:'Synthetic independent net basis'});
 assert.equal(snapshot.comparison,'matched');assert.equal(snapshot.expected_minor,1000);assert.equal(snapshot.observed_minor,1000);
 snapshot=salesMatchSnapshot(source,{...selected,price_basis:'gross',price_reference:'Synthetic independent gross basis'});
 assert.equal(snapshot.monetary_difference_minor,190);assert.equal(snapshot.comparison,'mismatch');
 assert.throws(()=>salesMatchSnapshot(source,{...selected,partner_cui:own}));
 assert.throws(()=>salesMatchSnapshot(source,{...selected,lines:[{...selected.lines[0],product_id:order2}]}));
 assert.throws(()=>salesMatchSnapshot(source,{...selected,lines:[selected.lines[0],selected.lines[0]]}));
 assert.throws(()=>salesMatchSnapshot(source,{...selected,price_basis:'net',price_reference:null}));
 assert.throws(()=>salesMatchSnapshot(source,{...selected,price_basis:'net',price_reference:selected.partner_reference}));
 const reversed=salesOrderSource(plan,[event,{id:order2,plan_id:orderId,ordinal:2,kind:'reverse',reversal_of:fulfill,reason:'Synthetic reversal'}]);
 assert.equal(reversed.fulfillments.length,0);assert.throws(()=>salesMatchSnapshot({...reversed,...eligible},selected));
 assert.throws(()=>salesOrderSource(plan,[event,{...event,id:order2,ordinal:2,quantity_milli:2000}]));
 for(const bad of [{...raw,duplicate_identity:1},{...raw,duplicate_sha:1},{...raw,sha256:'bad'},{...raw,duplicate_key:'wrong'},{...raw,valid_data:0},{...raw,data:JSON.stringify({...invoice,currency:'EUR'})},{...raw,data:JSON.stringify({...invoice,reverse:'yes'})},{...raw,data:JSON.stringify({...invoice,buyer:{cui:own,country:'RO',name:'Synthetic'}})}])assert.equal((await salesInvoiceCandidates([bad],own,order.order,period,sha)).lines.length,0);
 const incompatible={...invoice,lines:invoice.lines.map(l=>({...l,unit:'kg'}))};
 assert.equal((await salesInvoiceCandidates([{...raw,data:JSON.stringify(incompatible)}],own,order.order,period,sha)).lines.length,0);
});
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('native D1 owner scope, line claim reuse, actual order/source race, immutable revision and no fulfillment effects',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 try{
  const env={DB:adapter(db)};let limits=0;
  const h={sha,err,now,tokenFrom:req=>req.headers.get('X-Test-Session'),uuid:()=>crypto.randomUUID(),limit:async()=>{limits++},ok:(v,m)=>{if(!v)throw err(400,m)},accountant:u=>{if(u.role!=='accountant')throw err(403,'Forbidden')},checkClient:async(e,u,c)=>{const r=db.prepare('SELECT * FROM clients WHERE workspace_id=? AND id=?').get(u.workspace_id,c);if(!r)throw err(404,'Not found');return r},first:async(e,s,...a)=>e.DB.prepare(s).bind(...a).first(),all:async(e,s,...a)=>(await e.DB.prepare(s).bind(...a).all()).results,sql:(e,s,...a)=>e.DB.prepare(s).bind(...a),json:(v,s=200)=>new Response(JSON.stringify(v),{status:s})};
  const users={a:{id:'owner',workspace_id:'w',role:'accountant'},b:{id:'client',workspace_id:'w',role:'client'},c:{id:'foreign',workspace_id:'other',role:'accountant'}};
  for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
  for(const [id,w,cui] of [[client,'w',own],[same,'w','12345679'],[foreign,'other',own]])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic',cui);
  for(const [token,u] of Object.entries(users)){
   db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(u.id,u.workspace_id,u.role==='client'?client:null,u.id+'@example.invalid',u.id,u.id+'-test',u.role,'unused');
   db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(await sha(token),u.id,now()+3600);
  }
  db.prepare("INSERT INTO stock_products(id,workspace_id,client_id,name,sku,sku_key,unit,minimum) VALUES(?,'w',?,?,?,?,?,0)").run(product,client,plan.product_name,plan.sku,plan.sku.toLowerCase(),plan.unit);
  for(const [id,ref,fid] of [[orderId,'ORDER-1',fulfill],[order2,'ORDER-2',fulfill2]]){
   db.prepare("INSERT INTO commercial_work_plans(id,workspace_id,client_id,mode,partner,partner_key,reference,product_id,product_name,sku,unit,currency,unit_price_minor,quantity_milli,due_on,created_by) VALUES(?,'w',?,'orders',?,?,?,?,?,?,?,?,?,?,?,'owner')").run(id,client,plan.partner,plan.partner.toLowerCase(),ref,product,plan.product_name,plan.sku,plan.unit,plan.currency,plan.unit_price_minor,plan.quantity_milli,date);
   db.prepare("INSERT INTO commercial_work_events(id,plan_id,ordinal,kind,quantity_milli,observed_on,reference,created_by) VALUES(?,?,1,'fulfill',1000,?,?,'owner')").run(fid,id,date,event.reference);
  }
  const addDocument=(id,data,status='approved',dup=raw.duplicate_key)=>db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,duplicate_key,intake_period) VALUES(?,'w',?,'owner','upload','invoice','Synthetic invoice','application/pdf',?,?,?,?,?,?)").run(id,client,'synthetic/'+id,id.replaceAll('-','').repeat(2),status,JSON.stringify(data),dup,period);
  addDocument(docId,invoice);
  const api='/api/sales-delivery-match',list=api+'?client='+client,preview=(id=orderId)=>api+'/preview?client='+client+'&order='+id+'&period='+period;
  const call=async(p,method='GET',data=null,status=200,who='a')=>{
   const req=new Request('https://example.invalid'+p,{method,headers:{'Content-Type':'application/json','X-Test-Session':who},body:data?JSON.stringify(data):undefined});
   let response;try{response=await handleSalesDeliveryMatch(req,env,users[who],h)}catch(e){if(!e.status)throw e;response=h.json({error:e.message},e.status)}
   assert.equal(response.status,status,p+' '+(response.status===status?'':await response.clone().text()));return response.json();
  };
  await call(list,'GET',null,403,'b');await call(list,'GET',null,404,'c');
  await call(api+'/preview?client='+same+'&order='+orderId+'&period='+period,'GET',null,404);
  const listed=await call(list);assert.equal(listed.orders.length,2);assert.equal(limits,0);
  let live=await call(preview());assert.equal(live.fulfillments[0].id,fulfill);assert.equal(live.lines.length,2);assert.equal(limits,0);
  const payload={client,period,source_hash:live.source_hash,...selection(live.lines[0]),confirm:true};
  await call(api,'POST',{...payload,source_hash:'0'.repeat(64)},409);
  await call(api,'POST',{...payload,partner_cui:own},400);
  const made=(await call(api,'POST',payload,201)).row;assert.equal(made.snapshot.comparison,'incomplete');assert.equal(made.version,1);
  await call(api,'POST',payload,409);
  const second=await call(preview(order2));assert.equal(second.lines[0].used_by_order,orderId);
  await call(api,'POST',{client,period,source_hash:second.source_hash,...selection(second.lines[0],order2,fulfill2),confirm:true},400);
  const review=api+'/'+made.id+'/review',history=api+'/'+made.id+'/history?client='+client;
  await call(review,'POST',{client,version:1,state:'reviewed',reason:'Unknown pricing',confirm:true},400);
  const ack=(await call(review,'POST',{client,version:1,state:'acknowledged',reason:'Unknown basis',confirm:true})).row;assert.equal(ack.version,2);
  const corrected=(await call(api,'POST',{...payload,id:made.id,version:2,price_basis:'net',price_reference:'Synthetic net basis'})).row;assert.equal(corrected.snapshot.comparison,'matched');
  const reviewed=(await call(review,'POST',{client,version:3,state:'reviewed',reason:'Explicit match',confirm:true})).row;assert.equal(reviewed.version,4);
  assert.equal((await call(history)).versions.length,4);
  assert.throws(()=>db.prepare("UPDATE sales_delivery_versions SET reason='tampered' WHERE record_id=?").run(made.id));
  assert.equal(db.prepare('SELECT count(*) AS n FROM sales_delivery_line_claims').get().n,1);
  // A current unapproved duplicate identity blocks the otherwise approved source.
  const duplicate=crypto.randomUUID();addDocument(duplicate,invoice,'review');
  live=await call(preview());assert.equal(live.lines.length,0);assert.equal((await call(list)).rows[0].stale,true);
  db.prepare('DELETE FROM documents WHERE id=?').run(duplicate);
  assert.equal((await call(preview())).source_hash,payload.source_hash);
  // SQL wall-clock session expiry after preflight denies the mutation.
  const origBatch=env.DB.batch;
  env.DB.batch=async function(stmts){db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()-60);return origBatch.call(this,stmts)};
  await call(review,'POST',{client,version:4,state:'pending',reason:'Expired session',confirm:true},409);env.DB.batch=origBatch;
  await call(list,'GET',null,403);db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()+3600);
  // The selected fulfillment is reversed after preflight; source guard denies write.
  env.DB.batch=async function(stmts){db.prepare("INSERT INTO commercial_work_events(id,plan_id,ordinal,kind,reversal_of,reason,created_by) VALUES(?,?,2,'reverse',?,'Synthetic reversal','owner')").run(crypto.randomUUID(),orderId,fulfill);return origBatch.call(this,stmts)};
  await call(review,'POST',{client,version:4,state:'pending',reason:'Source race',confirm:true},409);env.DB.batch=origBatch;
  live=await call(preview());assert.equal(live.fulfillments.length,0);assert.equal((await call(list)).rows[0].stale,true);
  const cancelled=(await call(review,'POST',{client,version:4,state:'cancelled',reason:'Reversal observed',confirm:true})).row;assert.equal(cancelled.version,5);
  assert.equal((await call(history)).versions.length,5);
  // Retained claims deny reuse after cancellation, including a re-import of the same invoice identity.
  db.prepare('DELETE FROM documents WHERE id=?').run(docId);const again=crypto.randomUUID();addDocument(again,invoice);
  let current=await call(preview(order2));assert.equal(current.lines[0].used_by_order,orderId);
  await call(api,'POST',{client,period,source_hash:current.source_hash,...selection(current.lines[0],order2,fulfill2),confirm:true},400);
  // Identical content leaves the unclaimed second line available; reordered
  // replacement under the same canonical invoice identity blocks ALL lines.
  assert.equal(current.lines[1].used_by_order,null);
  db.prepare('DELETE FROM documents WHERE id=?').run(again);
  addDocument(crypto.randomUUID(),{...invoice,lines:[...invoice.lines].reverse()});
  current=await call(preview(order2));assert.equal(current.lines.length,2);assert.ok(current.lines.every(l=>l.used_by_order===orderId));
  await call(api,'POST',{client,period,source_hash:current.source_hash,...selection(current.lines[1],order2,fulfill2),confirm:true},400);
  assert.notEqual(current.lines[0].invoice_content_hash,made.snapshot.lines[0].invoice_content_hash);
  assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE action LIKE 'sales_delivery.%' AND detail=''").get().n,5);
  assert.equal(db.prepare('SELECT count(*) AS n FROM commercial_work_events').get().n,3);
  for(const t of ['stock_moves','invoice_tracking','bank_allocations','practice_fee_charges'])assert.equal(db.prepare('SELECT count(*) AS n FROM '+t).get().n,0);
 }finally{db.close()}
});
