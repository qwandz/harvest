import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleInvoiceTracker,invoiceCents} from '../src/invoice-tracker.js';

function fixture(){
 const db=new DatabaseSync(':memory:');
 // Apply the real application schema plus invoice tracking migration, not any
 // unrelated migrations that may be under development in parallel.
 for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>/^00(?:0[1-9]|1[0-5])_.*\.sql$/.test(n)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:{prepare(s){return {bind(...args){return {
  first:async()=>db.prepare(s).get(...args)??null,
  all:async()=>({results:db.prepare(s).all(...args)}),
  run:async()=>db.prepare(s).run(...args)
 }}}},async batch(statements){db.exec('BEGIN');try{const results=[];for(const s of statements)results.push({meta:await s.run()});db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}}};
 const h={
  json:(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}}),
  err:(status,message)=>Object.assign(new Error(message),{status}),
  ok:(value,message)=>{if(!value)throw h.err(400,message);return value;},
  sql:(e,s,...a)=>e.DB.prepare(s).bind(...a),uuid:()=>crypto.randomUUID(),clean:(s,max=240)=>String(s??'').trim().slice(0,max),
  first:(e,s,...a)=>h.sql(e,s,...a).first(),
  all:async(e,s,...a)=>(await h.sql(e,s,...a).all()).results,
  run:(e,s,...a)=>h.sql(e,s,...a).run(),
  audit:(e,u,action,target,detail='')=>h.sql(e,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)',h.uuid(),u.workspace_id,u.id,action,target,detail),
  checkClient:async(e,u,id)=>{if(u.role==='client'&&u.client_id!==id)throw h.err(404,'Client inexistent.');const c=await h.first(e,'SELECT * FROM clients WHERE workspace_id=? AND id=?',u.workspace_id,id);if(!c)throw h.err(404,'Client inexistent.');return c;},
  accountant:u=>{if(u.role!=='accountant')throw h.err(403,'Doar contabilul are acces.');},
  limit:async(req,e,scope)=>{if(req.headers.get('x-simulate-limit')===scope)throw h.err(429,'Rate limited');}
 };
 const workspaces=['w','other'];for(const id of workspaces)db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(id,id);
 for(const [id,w,cui] of [['c1','w','1111'],['c2','w','2222'],['c3','other','1111']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,id,cui);
 const actors={};for(const [id,w,c,role,name] of [['a','w',null,'accountant','Test Contabil'],['a2','w',null,'accountant','Test Coleg'],['b','w','c1','client','Test Client'],['c','w','c2','client','Test Client 2'],['d','other',null,'accountant','Test Extern'],['e','other','c3','client','Test alt Client']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash,username) VALUES(?,?,?,?,?,?,?,?)').run(id,w,c,id+'@example.invalid',name,role,'unused',id+'test');
  actors[id]={id,workspace_id:w,client_id:c,role,name};
 }
 for(const [id,w,c,author] of [['d1','w','c1','b'],['d2','w','c2','c'],['d3','other','c3','e']])db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256) VALUES(?,?,?,?,'upload','invoice',?,'application/pdf',?,?)").run(id,w,c,author,id+'.pdf',id,id);
 const d={number:'F-1',date:'2020-01-01',due:'2020-02-01',currency:'RON',total:123.45,payable:100.25};
 db.prepare("UPDATE documents SET status='approved',data=?").run(JSON.stringify(d));
 const call=async(actor,path,method='GET',body,expected=200,headers={})=>{
  const req=new Request('https://demo.example/api/invoice-tracker'+path,{method,headers:{'Content-Type':'application/json',...headers},body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body)});
  let result;
  try{result=await handleInvoiceTracker(req,env,actors[actor],h);}catch(e){assert(e.status,'Unexpected error: '+e.stack);result=h.json({error:e.message},e.status);}
  assert.equal(result.status,expected,path+' '+(await result.clone().text()));
  return result.json();
 };
 return {db,call,h,env,actors};
}

const tracking={confirm:true,client_id:'c1',document_id:'d1',direction:'incoming',basis:'payable',amount_cents:10025,currency:'RON',due_date:'2020-02-01'};
const payment=(more={})=>({confirm:true,client_id:'c1',document_id:'d1',payment_id:crypto.randomUUID(),amount_cents:2500,currency:'RON',paid_on:'2020-02-01',...more});

test('source matching, exact cents, accountant-only tenant/client scope and overdue balance',async()=>{
 const {db,call}=fixture();try{
  assert.equal(invoiceCents(0.29),29);assert.equal(invoiceCents('12,05'),1205);
  for(const x of [null,'','1.001',1.234,-3,0,Infinity,'1e2'])assert.equal(invoiceCents(x),null);
  const first=await call('a','?view=untracked');assert.deepEqual(first.invoices.map(x=>x.document_id),['d1','d2']);
  assert.equal(first.invoices[0].source.payable_cents,10025);
  await call('b','','GET',undefined,403);await call('d','?client=c1','GET',undefined,404);
  await call('a','','POST',{...tracking,client_id:'c2'},404);
  await call('d','','POST',tracking,404);await call('b','','POST',tracking,403);
  await call('a','','POST',{...tracking,confirm:false},400);await call('a','','POST',{...tracking,amount_cents:10024},400);await call('a','','POST',{...tracking,currency:'EUR'},400);
  await call('a','','POST',{...tracking,direction:'unknown'},400);await call('a','','POST',{...tracking,due_date:'2020-02-30'},400);
  db.prepare("UPDATE documents SET status='review' WHERE id='d1'").run();await call('a','','POST',tracking,409);
  db.prepare("UPDATE documents SET status='approved' WHERE id='d1'").run();await call('a','','POST',tracking,201);
  await call('a','','POST',tracking,409);
  const r=(await call('a','')).invoices[0];assert.equal(r.amount_cents,10025);assert.equal(r.remaining_cents,10025);assert.equal(r.overdue,true);
  assert.equal((await call('d','')).invoices.length,0);assert.equal((await call('a','?client=c2')).invoices.length,0);
  assert.deepEqual(db.prepare("SELECT action FROM audit").all().map(x=>x.action),['invoice_tracking.created']);
 }finally{db.close();}
});

test('partial payments, idempotent retries, guarded overpayment, append-only reversals and safe corrections',async()=>{
 const {db,call}=fixture();try{
  await call('a','','POST',tracking,201);
  const p=payment();await call('a','/payments','POST',{...p,confirm:false},400);await call('a','/payments','POST',p,201);
  assert.equal((await call('a','/payments','POST',p)).duplicate,true);
  await call('a','/payments','POST',{...p,amount_cents:1},409);
  await call('a','/payments','POST',payment({amount_cents:7526}),409);
  await call('a','/payments','POST',payment({currency:'EUR'}),400);
  await call('a','/payments','POST',payment({paid_on:'2099-12-01'}),400);
  await call('a','/payments','POST',payment({client_id:'c2'}),404);
  await call('d','/payments','POST',payment(),404);await call('b','/payments','POST',payment(),403);
  await call('a','/payments','POST',payment(),429,{'x-simulate-limit':'invoice-tracking'});
  const r=(await call('a','')).invoices[0];assert.equal(r.paid_cents,2500);assert.equal(r.remaining_cents,7525);
  assert.equal((await call('a','/payments?client=c1&document=d1')).payments.length,1);
  await call('a','','POST',{...tracking,direction:'outgoing',revision:1,reason:'Sens corectat'},409);
  await call('a','','POST',{...tracking,due_date:'2020-02-10',revision:1,reason:'Scadență corectată'});
  await call('a','','POST',{...tracking,revision:1,reason:'Revizie veche'},409);
  const b={confirm:true,client_id:'c1',document_id:'d1',payment_id:p.payment_id,reason:'Plată înregistrată greșit'};
  await call('a','/reverse','POST',b,201);await call('a','/reverse','POST',b,409);
  const history=(await call('a','/payments?client=c1&document=d1')).payments;
  assert.equal(history.find(x=>x.id===p.payment_id).reversed,1);
  assert.equal(history.find(x=>x.reversed_payment_id===p.payment_id).amount_cents,-2500);
  assert.throws(()=>db.prepare('UPDATE invoice_tracking_payments SET amount_cents=1 WHERE id=?').run(p.payment_id),/immutable/);
  assert.throws(()=>db.prepare('DELETE FROM invoice_tracking_payments WHERE id=?').run(p.payment_id),/immutable/);
  await call('a','','POST',{...tracking,direction:'outgoing',revision:2,reason:'Sens corectat'});
  await call('a','/payments','POST',payment({amount_cents:10025}),201);
  const final=(await call('a','')).invoices[0];assert.equal(final.direction,'outgoing');assert.equal(final.remaining_cents,0);assert.equal(final.overdue,false);
  const actions=db.prepare('SELECT action FROM audit ORDER BY rowid').all().map(x=>x.action);
  assert.deepEqual(actions,['invoice_tracking.created','invoice_tracking.payment_recorded','invoice_tracking.corrected','invoice_tracking.payment_reversed','invoice_tracking.corrected','invoice_tracking.payment_recorded']);
 }finally{db.close();}
});

test('source changes halt payments, invalid state visible, pagination bounded across workspace',async()=>{
 const {db,call}=fixture();try{
  await call('a','','POST',tracking,201);
  db.prepare("UPDATE documents SET status='review' WHERE id='d1'").run();
  assert.equal((await call('a','')).invoices[0].source_changed,true);
  await call('a','/payments','POST',payment(),409);
  db.prepare("UPDATE documents SET status='exported',data=json_set(data,'$.payable',120.00) WHERE id='d1'").run();
  await call('a','/payments','POST',payment(),409);
  await call('a','','POST',{...tracking,amount_cents:12000,revision:1,reason:'Factură modificată'});
  assert.equal((await call('a','')).invoices[0].source_changed,false);
  const p=payment();await call('a','/payments','POST',p,201);
  db.prepare("UPDATE documents SET status='rejected' WHERE id='d1'").run();
  await call('a','/reverse','POST',{confirm:true,client_id:'c1',document_id:'d1',payment_id:p.payment_id,reason:'Corecție document'},201);
  for(let i=0;i<55;i++){
   const id='pag-'+String(i).padStart(3,'0');
   db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data) VALUES(?,'w','c1','a','upload','invoice',?,'application/pdf',?,?,'approved','{}')").run(id,id,id,id);
  }
  const first=await call('a','?view=untracked&client=c1');assert.equal(first.invoices.length,50);assert(first.next);
  const second=await call('a','?view=untracked&client=c1&after='+first.next);assert.equal(second.invoices.length,5);assert.equal(second.next,null);
 }finally{db.close();}
});
