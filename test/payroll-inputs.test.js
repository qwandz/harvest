import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';
import {payrollMonthBounds,payrollEmployeeInput,payrollTimeInput} from '../src/payroll-inputs.js';

const profile={contract_start:'2024-02-20',contract_end:'2024-02-29',daily_minutes:481};
test('manual dates, numeric minute exactness and calendar bounds',()=>{
 assert.deepEqual(payrollMonthBounds('2024-02'),{start:'2024-02-01',end:'2024-02-29',days:29});
 assert.equal(payrollMonthBounds('2025-02').days,28);
 for(const m of ['2024-00','2024-13','2024-2',202402,null])assert.throws(()=>payrollMonthBounds(m));
 assert.deepEqual(payrollEmployeeInput(profile),profile);
 for(const p of [{...profile,contract_start:'2025-02-29'},{...profile,contract_end:'2024-02-19'},{...profile,daily_minutes:'480'},{...profile,daily_minutes:1.2},{...profile,cnp:'123'},{...profile,name:'Test'}])assert.throws(()=>payrollEmployeeInput(p));
 const t={month:'2024-02',worked_minutes:961,absence_minutes:17};
 assert.deepEqual(payrollTimeInput(t,profile),t);
 assert.deepEqual(payrollTimeInput({...t,worked_minutes:0,absence_minutes:0},profile),{month:t.month,worked_minutes:0,absence_minutes:0});
 for(const p of [{...t,month:'2024-03'},{...t,worked_minutes:14400},{...t,worked_minutes:'1'},{...t,absence_minutes:0.25},{...t,absence_minutes:-1},{...t,diagnosis:'not allowed'}])assert.throws(()=>payrollTimeInput(p,profile));
});
function adapter(db,hooks={}){return {prepare(sql){return {bind(...args){return {
 first:async()=>db.prepare(sql).get(...args)??null,
 all:async()=>{const results=db.prepare(sql).all(...args);hooks.afterRead?.(sql);return {results}},
 run:async()=>db.prepare(sql).run(...args),
 execute:async()=>/\bRETURNING\b/i.test(sql)?{results:db.prepare(sql).all(...args)}:{results:[],meta:db.prepare(sql).run(...args)}
 }}}},async batch(stmts){db.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.execute());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};}
test('owner worker routes: private by tenant, pseudonyms, exact monthly time, stale CAS, no postings',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const c='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',same='33333333-3333-4333-8333-333333333333',origin='https://example.invalid',hooks={},env={DB:adapter(db,hooks)};
 try{
  for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
  for(const [id,w] of [[c,'w'],[other,'other'],[same,'w']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic',id===same?'12345679':'12345678');
  for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w',c,'client','b'],['foreign','other',null,'accountant','d']]){
   db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused');
   const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
  }
  const path='/payroll-inputs/',call=async(p,method='GET',data=null,status=200,who='a')=>{const r=await worker.fetch(new Request(origin+'/api'+path+p,{method,headers:{Origin:origin,Cookie:'harvest_session='+who.repeat(64),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,status,p+' '+(r.status===status?'':await r.clone().text()));assert.equal(r.headers.get('Cache-Control'),'no-store');return r.json()};
  const emp='employees',t='monthly-time',getE=emp+'?client='+c,getT=t+'?client='+c+'&month=2024-02',body={client:c,data:profile,confirm:true};
  await call(getE,'GET',null,403,'b');
  await call(getE,'GET',null,404,'d');
  await call(emp,'POST',{...body,client:other},404);
  await call(emp,'POST',{...body,data:{...profile,name:'not allowed'}},400);
  const created=await call(emp,'POST',body,201);
  assert.equal(created.version,1);
  let employee=(await call(getE)).rows[0];assert.match(employee.employee_ref,/^EMP-[0-9A-F]{16}$/);assert.equal(employee.daily_minutes,481);
  const current=(await call(getT)).rows[0];assert.equal(current.time_id,null);assert.equal(current.worked_minutes,null);
  const payload={client:c,employee_id:employee.id,employee_version:1,confirm:true,data:{month:'2024-02',worked_minutes:961,absence_minutes:17}};
  await call(t,'POST',{...payload,client:same},404);
  const recorded=await call(t,'POST',payload,201);
  await call(t,'POST',payload,409);
  assert.equal((await call(getT)).rows[0].worked_minutes,961);
  const update={...body,id:employee.id,version:1,data:{...profile,daily_minutes:480}};
  await call(emp,'POST',update,200);
  await call(emp,'POST',update,409);
  assert.equal((await call(getT)).rows[0].employee_version,1);
  await call(t,'POST',{...payload,id:recorded.id,version:1},409);
  await call(t,'POST',{...payload,employee_version:2,id:recorded.id,version:1,data:{...payload.data,worked_minutes:963}},200);
  await call(t,'POST',{...payload,employee_version:2,id:recorded.id,version:1},409);
  const final=(await call(getT)).rows[0];assert.equal(final.worked_minutes,963);assert.equal(final.absence_minutes,17);assert.equal(final.employee_version,2);assert.equal(final.time_version,2);
  assert.equal((await call(t+'?client='+same+'&month=2024-02')).rows.length,0);
  assert.equal((await call(getE+'&after='+employee.id)).rows.length,0);
  const audit=db.prepare("SELECT action,target,detail,user_id,workspace_id FROM audit WHERE action LIKE 'payroll.%' ORDER BY action").all();
  assert.deepEqual(audit.map(r=>r.action),['payroll.employee_created','payroll.employee_updated','payroll.time_created','payroll.time_updated']);
  assert.ok(audit.every(r=>r.detail===''&&r.user_id==='owner'&&r.workspace_id==='w'&&[employee.id,recorded.id].includes(r.target)));
  // A revoked session during the actual list read must not receive private data.
  hooks.afterRead=sql=>{if(sql.includes('FROM payroll_employees e'))db.prepare("DELETE FROM sessions WHERE user_id='owner'").run();};
  await call(getE,'GET',null,403);
  for(const name of ['documents','invoice_tracking','bank_transactions','journal_entries'])if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name))assert.equal(db.prepare('SELECT COUNT(*) AS n FROM '+name).get().n,0);
 }finally{db.close()}
});
