import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {accountingDay} from '../src/workflow.js';
import {procurementQuantity,procurementPrice,procurementNet} from '../src/procurement-work.js';

test('procurement exact quantity, unit price, half-up net arithmetic',()=>{
 assert.equal(procurementQuantity('1,005'),1005);assert.equal(procurementPrice('2.01'),201);assert.equal(procurementNet(500,201),101);
 for(const v of ['-1','1e3','1.0001','1000000','1\n',5])assert.throws(()=>procurementQuantity(v));
 for(const v of ['-1','1.001','100000000','1\n',5])assert.throws(()=>procurementPrice(v));
});
test('native D1 private procurement evidence, scoped receipt and invoice line CAS, no stock or accounting effects',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'procurement-synthetic'},host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),env={DB:db},origin='https://example.invalid';
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
 const a=crypto.randomUUID(),b=crypto.randomUUID(),foreign=crypto.randomUUID();
 for(const w of ['w','other'])await db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(w,w).run();
 for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(id,w,'Synthetic '+id,cui).run();
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w',a,'client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  await db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').bind(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused').run();
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');await db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(hash,id,Math.floor(Date.now()/1000)+3600).run();
 }
 await db.batch([db.prepare("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')"),db.prepare("INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w',?)").bind(a)]);
 let n=0;const call=async(path,method='GET',data=null,status=200,who='a')=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++n),...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  if(status!==null)assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {status:r.status,...await r.json()};
 };
 const base='/procurement-work',query=base+'?client='+a,today=accountingDay(),period=today.slice(0,7),past=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10);
 const product=async(client,sku)=>(await call('/stock-work/product','POST',{client,name:'Synthetic '+sku,sku,unit:'kg',minimum:'0',confirm:true},201)).id;
 const p=await product(a,'A'),otherProduct=await product(b,'B');
 const offer={client:a,product_id:p,supplier:'Synthetic supplier',reference:'QUOTE 01',currency:'RON',quantity:'5.000',unit_price:'2.01',valid_until:today,confirm:true};
 for(const bad of [{quantity:'0'},{quantity:'1.0001'},{unit_price:'1.001'},{currency:'JPY'},{valid_until:'2025-02-30'},{confirm:false}])await call(base+'/offers','POST',{...offer,...bad},400);
 await call(base+'/offers','POST',{...offer,product_id:otherProduct},404);await call(base+'/offers','POST',offer,403,'b');await call(base+'/offers','POST',offer,403,'c');
 const o=(await call(base+'/offers','POST',offer,201)).id;
 await call(base+'/offers','POST',{...offer,reference:' quote 01 '},409);
 const expired=(await call(base+'/offers','POST',{...offer,reference:'QUOTE OLD',valid_until:past},201)).id;
 const {valid_until,...terms}=offer,create={...terms,reference:'COMMIT 01',expected_on:today,offer_id:o};
 await call(base+'/commitments','POST',{...create,offer_id:expired},409);
 await call(base+'/commitments','POST',{...create,quantity:'4'},409);
 const id=(await call(base+'/commitments','POST',create,201)).id,path=base+'/'+id;
 await call(base+'/commitments','POST',{...create,reference:'COMMIT 02'},409);
 let data=await call(query);assert.equal(data.offers.find(x=>x.id===o).selected,true);assert.equal(data.offers.find(x=>x.id===expired).expired,true);
 let c=(await call(path)).commitment;assert.equal(c.total_minor,1005);assert.equal(c.remaining_milli,5000);
 await call(query,'GET',null,403,'b');await call(query,'GET',null,403,'c');await call(query,'GET',null,401,'');await call(query,'GET',null,404,'d');await call(path,'GET',null,404,'d');
 const doc=crypto.randomUUID(),wrong=crypto.randomUUID(),receiptDoc=crypto.randomUUID(),foreignDoc=crypto.randomUUID();
 const invoice={number:'INV-1',date:today,seller:{cui:'87654321',name:'Synthetic supplier',country:'RO'},buyer:{cui:'12345678',name:'Synthetic buyer',country:'RO'},currency:'RON',net:'4.03',vat:'0.81',total:'4.84',reverse:'no',cashVAT:'no',lines:[{description:'Synthetic product A',quantity:'2.000',unit:'KGM',net:'4.03',vat:'0.81'}]};
 const seed=(id,client,kind,status,data)=>db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period) VALUES(?,'w',?,'owner','upload',?,'Synthetic source','application/pdf',?,?,?, ?,?)").bind(id,client,kind,id,id,status,JSON.stringify(data),period).run();
 await seed(doc,a,'invoice','approved',invoice);await seed(wrong,a,'invoice','approved',{...invoice,number:'INV-2',net:'4.04'});await seed(receiptDoc,a,'other','review',{});await seed(foreignDoc,b,'other','review',{});
 const originalDocs=(await db.prepare('SELECT * FROM documents ORDER BY id').all()).results;
 const receipt={revision:'',reference:'RCPT 01',date:today,accepted:'2',rejected:'1',document_id:receiptDoc,confirm:true};
 await call(path+'/receipts','POST',{...receipt,document_id:foreignDoc},409);
 await call(path+'/receipts','POST',{...receipt,accepted:'5',rejected:'1'},409);
 const attempts=await Promise.all([call(path+'/receipts','POST',receipt,null),call(path+'/receipts','POST',receipt,null)]);
 assert.deepEqual(attempts.map(x=>x.status).sort(),[201,409]);
 const received=attempts.find(x=>x.status===201);c=(await call(path)).commitment;assert.equal(c.accepted_milli,2000);assert.equal(c.rejected_milli,1000);assert.equal(c.remaining_milli,3000);
 const candidates=await call(base+'/bill-lines?client='+a+'&period='+period);assert.equal(candidates.over_limit,false);assert.equal(candidates.lines.length,1);assert.equal(candidates.lines[0].document_id,doc);assert(!Object.hasOwn(candidates.lines[0],'raw_data'));
 const line=candidates.lines[0],bill={revision:received.revision,document_id:line.document_id,line_index:line.line_index,source_hash:line.source_hash,confirm:true};
 await call(path+'/matches','POST',{...bill,source_hash:'0'.repeat(64)},409);
 const matched=await call(path+'/matches','POST',bill,201);let detail=await call(path);assert.equal(detail.commitment.billed_milli,2000);assert.equal(detail.matches[0].net_minor,403);assert.equal(detail.matches[0].expected_net_minor,402);assert.equal(detail.matches[0].source_changed,false);
 await call(path+'/matches','POST',{...bill,revision:matched.revision},409);
 await db.prepare('UPDATE documents SET data=? WHERE id=?').bind(JSON.stringify({...invoice,lines:[{...invoice.lines[0],description:'Changed source'}]}),doc).run();
 assert.equal((await call(path)).matches[0].source_changed,true);
 await db.prepare('UPDATE documents SET data=? WHERE id=?').bind(JSON.stringify(invoice),doc).run();
 assert.equal((await call(path)).matches[0].source_changed,false);
 const reverseReceipt={revision:matched.revision,entry_kind:'receipt',entry_id:received.id,reason:'Private correction',confirm:true};
 await call(path+'/reverse','POST',reverseReceipt,409);await call(path+'/cancel','POST',{revision:matched.revision,reason:'Private cancel',confirm:true},409);
 const reversedBill=await call(path+'/reverse','POST',{revision:matched.revision,entry_kind:'match',entry_id:matched.id,reason:'Private correction',confirm:true},201);
 const reversedReceipt=await call(path+'/reverse','POST',{...reverseReceipt,revision:reversedBill.revision},201);
 detail=await call(path);assert.equal(detail.commitment.remaining_milli,5000);assert.equal(detail.commitment.billed_milli,0);assert.equal(detail.receipts[0].accepted_milli,-2000);assert.equal(detail.matches[0].net_minor,-403);
 const cancel=await call(path+'/cancel','POST',{revision:reversedReceipt.revision,reason:'Private cancel',confirm:true},201);
 detail=await call(path);assert.equal(detail.commitment.state,'cancelled');assert.equal(detail.cancel.id,cancel.id);
 await call(path+'/receipts','POST',{...receipt,revision:cancel.revision},409);
 // The deliberate source edit/restore above rotates bank_revision via existing DB trigger.
 const finalDocs=(await db.prepare('SELECT * FROM documents ORDER BY id').all()).results;
 assert.notEqual(finalDocs.find(x=>x.id===doc).bank_revision,originalDocs.find(x=>x.id===doc).bank_revision);
 const compareDocs=rows=>rows.map(x=>x.id===doc?{...x,bank_revision:'intentional source revision'}:x);
 assert.deepEqual(compareDocs(finalDocs),compareDocs(originalDocs));
 for(const t of ['stock_moves','invoice_tracking','invoice_tracking_payments','journal_drafts','bank_allocations','exports'])assert.equal((await db.prepare('SELECT count(*) n FROM '+t).first()).n,0);
 await assert.rejects(db.prepare("UPDATE procurement_events SET accepted_milli=1 WHERE id=?").bind(received.id).run(),/procurement_immutable/);
 await assert.rejects(db.prepare('DELETE FROM procurement_commitments WHERE id=?').bind(id).run(),/procurement_immutable/);
 const audit=(await db.prepare("SELECT action,detail FROM audit WHERE action LIKE 'procurement.%'").all()).results;assert.equal(audit.length,8);assert(audit.every(x=>x.detail===''));
 }finally{await mf.dispose()}
});
