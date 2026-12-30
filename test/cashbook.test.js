import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {cashProjection,cashEntryInput} from '../src/cashbook.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('cashbook exact cents, date and direction, correction cancels both sides, negative balance flagged',()=>{
 const input={book:crypto.randomUUID(),revision:crypto.randomUUID(),entry_date:'2026-12-01',direction:'out',amount:'0,01',description:'Synthetic',reference:'ABC',confirm:true};
 assert.equal(cashEntryInput(input,'2026-12','2026-12-27').amount,1);
 for(const x of [{...input,amount:'-1'},{...input,amount:'0'},{...input,amount:'0.001'},{...input,entry_date:'2026-12-28'},{...input,entry_date:'2026-11-30'},{...input,entry_date:'2026-12-32'},{...input,direction:'transfer'},{...input,kind:'card'},{...input,kind:'pos'},{...input,confirm:false},{...input,client:'x'}])assert.throws(()=>cashEntryInput(x,'2026-12','2026-12-27'));
 const ledger=cashProjection(10,[{id:'1',direction:'out',amount:11},{id:'2',direction:'in',amount:1},{id:'3',direction:'in',amount:11,reversal_of:'1'}]);
 assert.deepEqual(ledger.totals,{opening:10,incoming:1,outgoing:0,balance:11,negative:false,pos:0,transfers:0,missing:1,active:1,originals:2});
 assert.equal(ledger.entries[0].state,'reversed');assert.equal(ledger.entries[2].state,'correction');
 assert.equal(cashProjection(10,[{id:'1',direction:'out',amount:12}]).totals.negative,true);
});
test('cashbook explicit opening and private movements, scope, stale revision, immutable correction and cap',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const origin='https://example.invalid',env={DB:adapter(db)};
 try{
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','w','23456789'],['c3','other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic '+id,cui);
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w','c1','client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 db.exec("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic'); INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c1')");
 const base='/cashbook',query=base+'?client=c1&period=2020-01';
 const call=async(path,method='GET',data=null,status=200,who='a',orig=origin)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:orig,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };
 const open={client:'c1',period:'2020-01',opening:'100,00',confirm:true};
 assert.equal((await call(query)).book,null);
 await call(base+'/open','POST',{...open,confirm:false},400);await call(base+'/open','POST',{...open,opening:'-1'},400);await call(base+'/open','POST',{...open,period:'2099-12'},400);
 await call(base+'/open','POST',{...open,client:'c3'},404);await call(base+'/open','POST',open,403,'b');await call(base+'/open','POST',open,403,'c');await call(base+'/open','POST',open,403,'a','https://bad.invalid');
 const created=await call(base+'/open','POST',open,201);await call(base+'/open','POST',open,409);
 let st=await call(query);assert.equal(st.book.id,created.id);assert.equal(st.totals.balance,10000);
 const book=st.book.id,openingRevision=st.book.revision;
 await call(base+'/opening','POST',{book,revision:openingRevision,opening:'0.10',confirm:true});st=await call(query);assert.equal(st.totals.balance,10);
 const movement={book,revision:st.book.revision,entry_date:'2020-01-10',direction:'out',amount:'0.11',description:'Synthetic purchase',reference:'R1',confirm:true};
 const first=await call(base+'/entry','POST',movement,201);await call(base+'/entry','POST',movement,409);
 st=await call(query);assert.equal(st.totals.balance,-1);assert.equal(st.totals.negative,true);
 await call(base+'/opening','POST',{book,revision:st.book.revision,opening:'10',confirm:true},409);
 const second=await call(base+'/entry','POST',{...movement,revision:st.book.revision,direction:'in',entry_date:'2020-01-02',amount:'0.02',description:'Earlier income'},201);
 st=await call(query);assert.equal(st.totals.balance,1);assert.equal(st.totals.negative,false);assert.equal(st.entries[0].id,second.id);
 const b=await call(base+'/open','POST',{...open,client:'c2'},201);const other=(await call(base+'?client=c2&period=2020-01')).book;
 await call(base+'/reverse','POST',{book:b.id,revision:other.revision,entry:first.id,reason:'wrong firm',confirm:true},409);
 await call(base+'/entry','POST',{...movement,revision:st.book.revision},404,'d');
 await call(query,'GET',null,403,'b');await call(query,'GET',null,403,'c');await call(query,'GET',null,401,'');await call(base+'?client=c1&period=2020-01','GET',null,404,'d');
 const reversal=await call(base+'/reverse','POST',{book,revision:st.book.revision,entry:first.id,reason:'Synthetic error',confirm:true},201);
 st=await call(query);assert.equal(st.totals.incoming,2);assert.equal(st.totals.outgoing,0);assert.equal(st.totals.balance,12);assert.equal(st.entries.find(x=>x.id===first.id).state,'reversed');assert.equal(st.entries.find(x=>x.id===reversal.id).state,'correction');
 await call(base+'/reverse','POST',{book,revision:st.book.revision,entry:first.id,reason:'duplicate',confirm:true},409);
 await call(base+'/reverse','POST',{book,revision:st.book.revision,entry:reversal.id,reason:'reverse reverse',confirm:true},409);
 assert.throws(()=>db.prepare("UPDATE cash_work_entries SET description='Changed' WHERE id=?").run(first.id),/cash_entry_immutable/);
 assert.throws(()=>db.prepare("DELETE FROM cash_work_entries WHERE id=?").run(first.id),/cash_entry_immutable/);
 assert.throws(()=>db.prepare("UPDATE cash_workbooks SET opening=500,revision='abc' WHERE id=?").run(book),/cash_workbook_immutable/);
 // SQL guard rejects an invalid correction with a different amount or cross-book source.
 assert.throws(()=>db.prepare("INSERT INTO cash_work_entries(id,book_id,ordinal,entry_date,direction,amount,description,reversal_of,created_by) VALUES(?,?,?,?,?,?,?,?,?)").run(crypto.randomUUID(),book,4,'2020-01-02','out',999,'Bad correction',second.id,'owner'),/cash_entry_guard/);
 // Fill the original-entry cap directly in this test; corrections remain possible.
 for(let n=4;n<=201;n++)db.prepare("INSERT INTO cash_work_entries(id,book_id,ordinal,entry_date,direction,amount,description,created_by) VALUES(?,?,?,?,?,?,?,?)").run(crypto.randomUUID(),book,n,'2020-01-10','in',1,'Fictional','owner');
 st=await call(query);assert.equal(st.totals.originals,200);await call(base+'/entry','POST',{...movement,revision:st.book.revision},409);
 await call(base+'/reverse','POST',{book,revision:st.book.revision,entry:second.id,reason:'At cap',confirm:true},201);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action LIKE 'cashbook.%'").get().n,7);
 // Next month: opening against closing, card receipts and transfers.
 const closing=(await call(query)).totals.balance,next=base+'?client=c1&period=2020-02';assert.deepEqual((await call(next)).previous,{period:'2020-01',balance:closing});
 await call(base+'/open','POST',{...open,period:'2020-02',opening:'5.00'},201);st=await call(next);assert.equal(st.previous.difference,500-closing);assert.equal((await call(query)).next.difference,500-closing);
 const add=async x=>{const now=(await call(next)).book;return call(base+'/entry','POST',{book:now.id,revision:now.revision,entry_date:'2020-02-03',direction:'in',amount:'10',description:'Fictional',reference:'',confirm:true,...x},201)};
 const card=await add({kind:'pos'});await add({kind:'transfer',direction:'out',amount:'6'});await add({entry_date:'2020-02-04',amount:'2'});
 st=await call(next);assert.equal(st.totals.balance,100);assert.equal(st.totals.pos,1000);assert.equal(st.totals.transfers,1);assert.equal(st.totals.missing,1);
 assert.deepEqual(st.days.map(x=>[x.date,x.balance,x.pos]),[['2020-02-03',-100,1000],['2020-02-04',100,0]]);
 await call(base+'/reverse','POST',{book:st.book.id,revision:st.book.revision,entry:card.id,reason:'Wrong terminal',confirm:true},201);st=await call(next);assert.equal(st.totals.pos,0);assert.equal(st.totals.balance,100);
 assert.equal(db.prepare("SELECT count(*) n FROM documents").get().n,0);
 }finally{db.close()}
});
