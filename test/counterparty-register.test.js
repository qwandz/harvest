import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import {summarizeCounterparties,exactGross,counterpartyRange,COUNTERPARTY_LIMIT} from '../src/counterparty-register.js';import worker from '../src/worker.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{for(const s of statements)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('exact gross minor units, zero not missing, unsupported units, negative credit and range validation',()=>{
 assert.deepEqual(exactGross('0,00','RON'),{cents:0,currency:'RON',issue:null});
 assert.equal(exactGross('123,45','EUR').cents,12345);assert.equal(exactGross(0.29,'RON').cents,29);
 assert.equal(exactGross(null,'RON').issue,'missing');assert.equal(exactGross(-3,'RON').issue,'credit');assert.equal(exactGross('1.234','RON').issue,'precision');assert.equal(exactGross('123','JPY').issue,'currency');assert.equal(exactGross(123,'RON',true).issue,'credit');
 assert.equal(exactGross(1e20,'RON').issue,'precision');assert.equal(exactGross('1e3','RON').issue,'precision');
 assert(counterpartyRange('2026-12-01','2026-12-31'));assert.equal(counterpartyRange('2026-12-01','2027-01-01'),null);assert.equal(counterpartyRange('2026-02-29','2026-03-01'),null);
});
test('counterparties derive only from documented parties with no guessed or combined cross-currency totals',()=>{
 const base={status:'approved',issue_date:'2026-12-03',seller_cui:'12345678',seller_name:'Selected firm',seller_country:'RO',buyer_cui:'RO00234567',buyer_name:'Buyer A',buyer_country:'RO',total:0.1,currency:'RON'};
 const rows=[
  {...base,id:'a'},{...base,id:'b',buyer_cui:'234567',buyer_name:'Buyer renamed',total:0.2},
  {...base,id:'c',buyer_cui:'DE123456',buyer_country:'DE',buyer_name:'Foreign',total:5,currency:'EUR'},
  {...base,id:'d',seller_cui:'234567',seller_name:'Buyer renamed',seller_country:'RO',buyer_cui:'RO12345678',buyer_name:'Selected firm',total:4,currency:'RON'},
  {...base,id:'e',buyer_cui:'RO12345678'},{...base,id:'f',seller_cui:'9876543'},{...base,id:'g',buyer_cui:''},
  {...base,id:'h',total:-5},{...base,id:'i',total:null},{...base,id:'j',currency:'JPY'},{...base,id:'k',total:1.001},
  {...base,id:'l',buyer_country:null,buyer_cui:'234567',total:0},
  {...base,id:'m',credit_note:1,total:100}
 ];
 const r=summarizeCounterparties(rows,'RO12345678');
 assert.equal(r.excluded.length,3);assert.deepEqual(r.excluded.map(x=>x.reason),['ambiguous','own','counterparty']);
 assert.equal(r.groups.length,4);assert.equal(r.classified,10);assert.equal(r.amount_excluded,5);
 const g=r.groups.find(x=>x.role==='customer'&&x.identity==='234567'&&x.country==='RO');assert.deepEqual(g.names,['Buyer A','Buyer renamed']);assert.equal(g.amounts[0].cents,30);assert.equal(g.missing,5);
 assert.equal(r.totals.find(t=>t.role==='supplier'&&t.currency==='RON').cents,400);
 assert.equal(r.totals.find(t=>t.role==='customer'&&t.currency==='EUR').cents,500);
 assert.equal(r.totals.find(t=>t.role==='customer'&&t.currency==='RON').cents,30); // explicit zero only changes count
 assert.throws(()=>summarizeCounterparties([{...base,status:'review'}],'12345678'));
});
test('counterparty API filters issue dates, status, tenant and exact company; cap refuses partial totals',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:adapter(db),BOOTSTRAP_SECRET:'synthetic-counterparty-key-12345678'},origin='https://example.invalid',password='synthetic-counterparty-password';
 const call=async(path,method='GET',data,session='',status=200)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.99',Cookie:session,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
 };
 const owner=await call('/setup','POST',{workspace:'Synthetic cabinet',name:'Test Owner',username:'testowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
 const pilot=await call('/register','POST',{username:'trial-test',workspace:'Test pilot',name:'Test Pilot',password,password_confirmation:password,pilot_ack:true});
 const om=(await call('/me','GET',null,owner.cookie)).user,pm=(await call('/me','GET',null,pilot.cookie)).user;
 const c1=(await call('/clients','POST',{name:'Selected firm',cui:'12345678'},owner.cookie,201)).client,c2=(await call('/clients','POST',{name:'Other firm',cui:'23456789'},owner.cookie,201)).client,c3=(await call('/clients','POST',{name:'Other tenant',cui:'12345678'},pilot.cookie,201)).client;
 const base={number:'F1',date:'2026-12-03',seller:{cui:c1.cui,name:'Selected firm',country:'RO'},buyer:{cui:'34567890',name:'Demo buyer',country:'RO'},total:100.25,currency:'RON'};
 const insert=(client,user,data,status='approved',kind='invoice')=>{const id=crypto.randomUUID();db.prepare('INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,user.workspace_id,client.id,user.id,'upload',kind,id+'.pdf','application/pdf',user.workspace_id+'/'+client.id+'/'+id,id,status,typeof data==='string'?data:JSON.stringify(data),'2026-11');return id};
 const good=insert(c1,om,base),exported=insert(c1,om,{...base,number:'F2',date:'2026-12-31',total:0.3},'exported');
 insert(c1,om,{...base,number:'F3',date:'2026-11-30'});insert(c1,om,{...base,number:'F4',date:'2027-01-01'});
 insert(c1,om,base,'review');insert(c1,om,base,'rejected');insert(c1,om,base,'approved','z');
 insert(c1,om,{...base,number:'Invalid',date:'2026-12-32'});insert(c1,om,{...base,date:'2026-02-31'});insert(c1,om,{...base,date:null});insert(c1,om,'{malformed');
 insert(c1,om,{...base,number:'Wrong party',seller:{cui:'999999',name:'Other',country:'RO'}});
 insert(c1,om,{...base,number:'Credit',total:-10});
 insert(c2,om,base);insert(c3,pm,base);
 const path=(c,from='2026-12-01',to='2026-12-31')=>'/counterparties?'+new URLSearchParams({client:c.id,from,to});
 const r=await call(path(c1),'GET',null,owner.cookie);
 assert.equal(r.matched,4);assert.equal(r.invalid_dates,4);assert.equal(r.classified,3);assert.equal(r.excluded.length,1);assert.equal(r.amount_excluded,1);assert.equal(r.groups.length,1);
 assert.equal(r.totals[0].cents,10055);assert(r.groups[0].documents.some(d=>d.id===good));assert(r.groups[0].documents.some(d=>d.id===exported));
 assert(!('remaining_cents' in r.totals[0]));assert.equal((await call(path(c1,'2026-12-31','2026-12-31'),'GET',null,owner.cookie)).matched,1);
 await call(path(c1,'2026-12-01','2027-01-01'),'GET',null,owner.cookie,400);
 await call(path(c3),'GET',null,owner.cookie,404);await call(path(c1),'GET',null,pilot.cookie,404);
 const ci=await call('/invite','POST',{client_id:c1.id,email:'client@example.invalid'},owner.cookie);const client=await call('/invite/redeem','POST',{code:new URL(ci.link).hash.split('=')[1],username:'registerclient',name:'Test client',password});
 await call(path(c1),'GET',null,client.cookie,403);
 const si=await call('/team/invite','POST',{email:'staff@example.invalid',client_ids:[c1.id],confirm:true},owner.cookie,201);const staff=await call('/team/redeem','POST',{code:new URL(si.link).hash.split('=')[1],username:'registerstaff',name:'Test staff',password,password_confirmation:password});
 await call(path(c1),'GET',null,staff.cookie,403);
 await call(path(c1),'POST',{},owner.cookie,405);
 const big=(await call('/clients','POST',{name:'Large synthetic firm',cui:'45678901'},owner.cookie,201)).client;
 for(let k=0;k<COUNTERPARTY_LIMIT;k++)insert(big,om,{...base,seller:{cui:big.cui,name:'Large firm',country:'RO'},number:'L'+k,total:0.01});
 const full=await call(path(big),'GET',null,owner.cookie);assert.equal(full.matched,COUNTERPARTY_LIMIT);assert.equal(full.over_limit,false);assert.equal(full.totals[0].cents,500);
 insert(big,om,{...base,seller:{cui:big.cui,name:'Large firm',country:'RO'},number:'Lmore'});
 const capped=await call(path(big),'GET',null,owner.cookie);assert.equal(capped.matched,501);assert.equal(capped.over_limit,true);assert.deepEqual(capped.totals,[]);assert.deepEqual(capped.groups,[]);
 assert.equal(db.prepare("SELECT count(*) AS n FROM invoice_tracking").get().n,0);db.close();
});
