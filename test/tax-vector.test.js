import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {vectorForMonth,handleTaxVector,unknown} from '../src/tax-vector.js';
import {vectorHTML} from '../src/tax-vector-ui.js';
const fact=(attribute,value,starts='2026-01-01',ends=null,seq=1)=>({attribute,value,starts,ends,seq,evidence:'REF-1'});

test('taxi PFA does not imply payroll, EU activity opens a review only, dated changes and later expiry stay visible',()=>{
 const rows=[fact('legal','PFA'),fact('staff','Nu'),fact('amef','Da'),fact('eu','Da'),fact('staff','Da','2026-07-15','2026-09-30',2)];
 const review=month=>vectorForMonth(rows,month).reviews.map(([key])=>key);
 assert.deepEqual(review('2026-06'),['D390','Z']);
 assert.deepEqual(review('2026-07'),['staff','D390','Z']);
 assert.deepEqual(review('2026-08'),['D112','D390','Z']);
 assert.equal(vectorForMonth(rows,'2026-10').facts.staff.value,unknown);
 assert.equal(vectorForMonth([fact('year','Modificat')],'2026-12').reviews[0][0],'year');
 assert.throws(()=>review('2026-13'));
 const html=vectorHTML({...vectorForMonth(rows,'2026-06'),events:rows});
 assert.match(html,/D390/);assert.doesNotMatch(html,/D112/);
});

test('tax vector history cannot be overwritten or leak into another company',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(`CREATE TABLE workspaces(id PRIMARY KEY);CREATE TABLE clients(id PRIMARY KEY,workspace_id,cui);
 CREATE TABLE users(id PRIMARY KEY,workspace_id,role);CREATE TABLE team_members(user_id);
 CREATE TABLE sessions(hash,user_id,expires);CREATE TABLE audit(id,workspace_id,user_id,action,target,detail);
 INSERT INTO workspaces VALUES('w');INSERT INTO users VALUES('u','w','accountant');INSERT INTO sessions VALUES('h','u',2);
 INSERT INTO clients VALUES('a','w','123'),('b','w','456');`);
 db.exec(readFileSync(new URL('../migrations/0123_tax_vector.sql',import.meta.url),'utf8'));
 db.batch=ops=>ops.map(f=>f());
 const h={accountant:()=>{},checkClient:(_,u,id)=>db.prepare('SELECT * FROM clients WHERE id=?').get(id),ok:(x,m)=>{if(!x)throw Error(m)},err:(_,m)=>Error(m),tokenFrom:()=>'h',sha:x=>x,uuid:()=>crypto.randomUUID(),now:()=>1,sql:(_,sql,...args)=>()=>({meta:db.prepare(sql).run(...args)}),all:(_,sql,...args)=>db.prepare(sql).all(...args),json:x=>x};
 const run=(body,client='a')=>handleTaxVector(new Request('https://example.invalid/api/tax-vector?month=2026-01&client='+client,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),{DB:db},{workspace_id:'w',id:'u'},h);
 const b={client:'a',cui:'123',...fact('staff','Nu'),seq:0,confirm:true};
 await run(b);await assert.rejects(run(b));await assert.rejects(run({...b,client:'b'}));
 await assert.rejects(run({...b,seq:1,ends:'2025-01-01'}));
 assert.equal((await run(null,'b')).events.length,0);
 await run({...b,value:'Da',seq:1});
 assert.equal((await run()).facts.staff.value,'Da');
 assert.throws(()=>db.exec("DELETE FROM tax_vector_events"),/immutable/);
 assert.equal(db.prepare('SELECT count(*) n FROM audit').get().n,2);
});
test('D700 preview observes dates and future overrides without editing the confirmed profile',async()=>{
 const {vectorProposal}=await import('../src/tax-vector.js');
 const events=[{attribute:'staff',value:'Nu',starts:'2025-12-01',seq:1,evidence:'A'},{attribute:'staff',value:'Nu',starts:'2026-04-01',seq:2}];
 const prior=structuredClone(events);
 const x=vectorProposal(events,'staff','2026-03-01','Da');
 assert.equal(x.before,'Nu');assert.equal(x.next,'2026-04-01');assert.equal(x.prior,'A');
 assert.ok(x.reviews.some(t=>t.includes('D112')));
 assert.deepEqual(events,prior);
 assert.throws(()=>vectorProposal(events,'staff','2026-02-30','Da'));
 assert.throws(()=>vectorProposal(events,'staff','2026-03-01','Nu'));
});
