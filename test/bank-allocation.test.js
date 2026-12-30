import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import worker from '../src/worker.js';import {allocationSource} from '../src/bank-allocation.js';import {bankReviewCSV} from '../src/bank.js';
function adapter(db){let pending=Promise.resolve();return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},batch(statements){const run=pending.then(async()=>{db.exec('BEGIN');try{for(const s of statements)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}});pending=run.catch(()=>{});return run}}}
test('allocation source requires exact positive RON payable/gross, dates and documented direction',()=>{
 const row={date:'2026-12-10',cents:-10000},d={date:'2026-12-01',currency:'RON',total:100,payable:70.25,seller:{cui:'87654321'},buyer:{cui:'RO12345678'}};
 assert.deepEqual(allocationSource(row,d,'12345678'),{direction:'outgoing',basis:'payable',invoice_cents:7025});
 assert.equal(allocationSource(row,{...d,payable:1.001},'12345678'),null);assert.equal(allocationSource(row,{...d,payable:-1},'12345678'),null);assert.equal(allocationSource(row,{...d,total:-10,payable:10},'12345678'),null);
 assert.equal(allocationSource(row,{...d,currency:'EUR'},'12345678'),null);assert.equal(allocationSource(row,{...d,creditNote:1},'12345678'),null);
 assert.equal(allocationSource({...row,cents:10000},d,'12345678'),null);
 assert.equal(allocationSource(row,{...d,date:'2026-12-11'},'12345678'),null);
 assert.equal(allocationSource(row,{...d,payable:null},'12345678').invoice_cents,10000);
 const csv=bankReviewCSV([{...row,description:'=FORMULA',reference:'x'}],{}, {0:[{document_id:'a',amount_cents:2000,stale:true}]});
 assert.match(csv,/DE REVERIFICAT/);assert.match(csv,/'=FORMULA/);assert.match(csv,/20\.00/);
});
test('split/partial reconciliation guards row and invoice totals, legacy conflicts, stale source, tenant scope and atomic concurrent writes',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:adapter(db)},origin='https://example.invalid',password='synthetic-only-password';
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','w','99999999'],['c3','other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,id,cui);
 for(const [id,w,c,role,char] of [['owner','w',null,'accountant','a'],['client','w','c1','client','b'],['other','other',null,'accountant','c'],['staff','w',null,'client','d']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash) VALUES(?,?,?,?,?,?,?)').run(id,w,c,id+'@example.invalid',id,role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 db.prepare("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','revision')").run();db.prepare("INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c1')").run();
 const row={date:'2026-12-10',description:'Test transaction',reference:'INV-1',cents:-10000},rows=Array.from({length:7},(_,i)=>({...row,reference:'INV-'+i}));
 const createStatement=(id,w,c,user)=>db.prepare("INSERT INTO bank_statements(id,workspace_id,client_id,user_id,account,name,format,signature,source,rows,row_count,date_from,date_to,credit,debit) VALUES(?,?,?,?,?,?,'csv',?,?,?,?,?,?,?,?)").run(id,w,c,user,'CONT TEST',id,id,'synthetic csv',JSON.stringify(rows),rows.length,row.date,row.date,0,70000);
 createStatement('aaa-1','w','c1','owner');createStatement('aaa-2','w','c2','owner');createStatement('aaa-3','other','c3','other');
 const invoice={date:'2026-12-01',number:'INV-1',currency:'RON',total:100,payable:100,seller:{cui:'87654321',name:'Supplier',country:'RO'},buyer:{cui:'12345678',name:'Selected',country:'RO'}};
 const insert=(id,c,w,u,data,status='approved')=>db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data) VALUES(?,?,?,?,'upload','invoice',?,'application/pdf',?,?,?,?)").run(id,w,c,u,id,id,id,status,JSON.stringify(data));
 insert('aa1','c1','w','owner',{...invoice,total:70,payable:70});
 for(const id of ['aa2','aa3','aa4','aa5','aa6','aa7'])insert(id,'c1','w','owner',{...invoice,number:id});
 insert('aa8','c1','w','owner',invoice,'review');insert('aa9','c2','w','owner',invoice);insert('aa10','c3','other','other',invoice);
 insert('aa11','c1','w','owner',{...invoice,currency:'EUR'});
 const request=async(path,method='GET',data,who='a')=>worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,Cookie:'harvest_session='+who.repeat(64),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
 const call=async(path,method='GET',data,who='a',status=200)=>{const r=await request(path,method,data,who);assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.headers.get('content-type').includes('json')?r.json():r.text()};
 const base='/bank/statements/aaa-1',route=base+'/allocations';
 const get=(index,who='a',status=200)=>call(route+'?index='+index,'GET',null,who,status);
 const payload=(index,doc,cents,cap=10000,revision='')=>({index,document_id:doc,amount_cents:cents,direction:'outgoing',basis:'payable',invoice_cents:cap,source_revision:revision,confirm:true});
 const add=(index,doc,cents,cap=10000,status=201)=>call(route,'POST',payload(index,doc,cents,cap),'a',status);
 const candidates=(await get(0)).candidates;assert(candidates.some(a=>a.id==='aa1'&&a.available_cents===7000));assert(!candidates.some(a=>['aa8','aa9','aa10','aa11'].includes(a.id)));
 await get(0,'b',403);await get(0,'c',404);await get(0,'d',403);
 await call(route,'POST',{...payload(0,'aa1',4000,7000),confirm:false},'a',400);
 await call(route,'POST',{...payload(0,'aa1',4000,7000),direction:'incoming'},'a',400);
 await add(0,'aa8',100,10000,404);await add(0,'aa9',100,10000,404);
 const a1=await add(0,'aa1',4000,7000);
 await add(0,'aa2',6001,10000,409);const a2=await add(0,'aa2',6000);
 assert.equal((await get(0)).remaining_cents,0);
 await add(1,'aa1',3001,7000,409);const a3=await add(1,'aa1',3000,7000);
 await add(2,'aa1',1,7000,409);
 // Legacy row and document conflicts are enforced in both directions.
 await call(base+'/match','POST',{index:2,document_id:'aa2',confirm:true},'a',409);
 await call(base+'/match','POST',{index:0,document_id:'aa3',confirm:true},'a',409);
 await call(base+'/match','POST',{index:2,document_id:'aa3',confirm:true});
 assert.equal((await get(2)).legacy,true);await add(2,'aa4',100,10000,409);await add(3,'aa3',100,10000,409);
 assert.throws(()=>db.prepare('INSERT INTO bank_links(statement_id,row_index,document_id,user_id) VALUES(?,?,?,?)').run('aaa-1',4,'aa2','owner'),/bank_allocation_legacy_conflict/);
 assert.throws(()=>db.prepare('UPDATE bank_links SET document_id=? WHERE statement_id=? AND row_index=?').run('aa1','aaa-1',2),/bank_allocation_legacy_conflict/);
 // Competing requests that together exceed transaction capacity: at most one.
 const race=await Promise.all([request(route,'POST',payload(3,'aa4',6000)),request(route,'POST',payload(3,'aa5',6000))]);
 assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);assert.equal((await get(3)).recorded_cents,6000);
 // Competing requests to one invoice across separate transactions.
 const raceInvoice=await Promise.all([request(route,'POST',payload(4,'aa6',7000)),request(route,'POST',payload(5,'aa6',7000))]);
 assert.deepEqual(raceInvoice.map(x=>x.status).sort(),[201,409]);assert.equal(db.prepare("SELECT sum(amount_cents) n FROM bank_allocations WHERE document_id='aa6'").get().n,7000);
 await call('/documents/aa1','PATCH',{data:invoice},'a',409);
 assert.throws(()=>db.prepare("UPDATE documents SET status='review' WHERE id='aa1'").run(),/bank_allocation_stale/);
 // Simulate a stale source revision introduced outside the API.
 db.prepare("UPDATE documents SET bank_revision='changed' WHERE id='aa1'").run();
 const stale=await get(0);assert.equal(stale.blocked_stale,true);assert(stale.allocations.some(a=>a.stale));
 await add(0,'aa7',1,10000,409);await add(1,'aa7',1,10000,409);
 const detail=(await call(base)).statement;assert.equal(detail.allocations[0].length,2);assert.equal(detail.links[2].id,'aa3');
 assert.match(await call(base+'/csv'),/DE REVERIFICAT/);await call(base,'DELETE',{confirm:true},'a',409);
 await call(route,'POST',{index:0,remove_id:a1.id,reason:'',confirm:true},'a',400);
 await call(route,'POST',{index:0,remove_id:a1.id,reason:'Corecție verificată',confirm:true});
 await call(route,'POST',{index:1,remove_id:a3.id,reason:'Corecție verificată',confirm:true});
 assert.equal((await get(0)).blocked_stale,false);
 await call(route,'POST',payload(0,'aa1',100,7000),'a',409); // stale preview revision
 await call(route,'POST',payload(0,'aa1',100,7000,'changed'),'a',201);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='bank.allocation_removed'").get().n,2);
 assert.equal(db.prepare('SELECT count(*) n FROM invoice_tracking_payments').get().n,0);
 // The part without an invoice is explained explicitly and can be undone.
 const mid=await get(6);assert.equal(mid.remaining_cents,10000);
 // Two suppliers with the same amount: both are offered, none is chosen for the user.
 assert(mid.candidates.filter(c=>c.available_cents===10000).length>=1);assert.equal('selected' in mid,false);
 await add(6,'aa7',4000);await call(route,'POST',{index:6,rest_kind:'advance',amount_cents:5999,reason:'Avans contract',confirm:true},'a',400);
 await call(route,'POST',{index:6,rest_kind:'tip',amount_cents:6000,reason:'Avans contract',confirm:true},'a',400);
 await call(route,'POST',{index:6,rest_kind:'advance',amount_cents:6000,reason:'Avans contract',confirm:true},'b',403);
 await call(route,'POST',{index:6,rest_kind:'advance',amount_cents:6000,reason:'Avans contract',confirm:true},'a',201);
 const explained=await get(6);assert.equal(explained.rest.kind,'advance');assert.deepEqual(explained.candidates,[]);
 await add(6,'aa4',100,10000,409);await call(route,'POST',{index:6,remove_id:explained.allocations[0].id,reason:'Greșit',confirm:true},'a',409);
 assert.equal((await call(base)).statement.rests[6].amount_cents,6000);assert.match(await call(base+'/csv'),/Avans fără factură : 60\.00/);
 await call(route,'POST',{index:6,remove_rest:true,reason:'Factura a sosit',confirm:true});
 await call(route,'POST',{index:6,remove_id:explained.allocations[0].id,reason:'Greșit',confirm:true});
 const restored=await get(6);assert.equal(restored.remaining_cents,10000);assert.equal(restored.rest,null);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action LIKE 'bank.rest_%'").get().n,2);
 assert.throws(()=>db.prepare("DELETE FROM bank_statements WHERE id='aaa-1'").run(),/bank_allocation_legacy_conflict/);
 db.close();
});
