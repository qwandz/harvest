import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {bankExpectedInput,bankObservedCoverage,bankStoredTotals,bankControlCents,bankControlInput} from '../src/bank-coverage-controls.js';
import {inspectBankCSV} from '../src/bank.js';
import worker from '../src/worker.js';
const from='2026-02-01',to='2026-02-28',account_key='DEMO-ACCOUNT',account={account_key,currency:'RON',expected_from:from,expected_to:to};
const declared={period_from:from,period_to:to,opening:'-10,50',closing:'-7,49',opening_reference:'Synthetic opening evidence',source_reference:'Synthetic independent closing evidence'};
const statement={account:account_key,format:'csv',source_format:null,date_from:'2026-02-03',date_to:'2026-02-09',row_count:2,credit:601,debit:300,rows:JSON.stringify([{date:'2026-02-03',cents:601},{date:'2026-02-09',cents:-300}])};
test('expected identifiers, observed date-span gaps/overlaps, independent exact signed arithmetic',()=>{
 assert.deepEqual(bankExpectedInput({...account,account_key:' demo-account '}),account);
 assert.equal(bankExpectedInput({...account,account_key:'RO35 TEST 0000 0000 0000 0000'}).account_key,'RO35TEST0000000000000000');
 for(const a of [{...account,currency:'XXX'},{...account,expected_to:'2026-02-29'},{...account,account_key:'A'},{...account,name:'unrecognized'}])assert.throws(()=>bankExpectedInput(a));
 const g=bankObservedCoverage([{date_from:'2026-02-03',date_to:'2026-02-09'},{date_from:'2026-02-08',date_to:'2026-02-10'}],from,to);
 assert.deepEqual(g,{observed_days:8,gaps:[{from,to:'2026-02-02'},{from:'2026-02-11',to}],overlaps:[{from:'2026-02-08',to:'2026-02-09'}],invalid:0});
 assert.equal(bankObservedCoverage([],from,to).observed_days,0);
 assert.equal(bankControlCents('-0,01'),-1);assert.equal(bankControlCents('+999.99'),99999);
 for(const n of ['1.234,56','1,234','1e3','',12])assert.throws(()=>bankControlCents(n));
 assert.deepEqual(bankStoredTotals(statement),{credit_cents:601,debit_cents:300});
 assert.throws(()=>bankStoredTotals({...statement,credit:600}));assert.throws(()=>bankStoredTotals({...statement,row_count:3}));
 const v=bankControlInput(declared,statement,account);assert.equal(v.difference_cents,0);assert.equal(v.opening_cents,-1050);assert.equal(v.closing_cents,-749);
 assert.equal(bankControlInput({...declared,closing:'-7,50'},statement,account).difference_cents,1);
 for(const d of [{...declared,period_from:'2026-02-04'},{...declared,source_reference:''},{...declared,posting:true}])assert.throws(()=>bankControlInput(d,statement,account));
 assert.throws(()=>bankControlInput(declared,statement,{...account,currency:'EUR'}));
});
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('worker private coverage and source-checked statement control with CAS, deletion stale and no postings',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const c='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',same='33333333-3333-4333-8333-333333333333',origin='https://example.invalid',env={DB:adapter(db)};
 try{
  for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
  for(const [id,w] of [[c,'w'],[other,'other'],[same,'w']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic',id===same?'12345679':'12345678');
  for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w',c,'client','b'],['foreign','other',null,'accountant','d']]){
   db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused');
   const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
  }
  const call=async(p,method='GET',data=null,status=200,who='a')=>{const r=await worker.fetch(new Request(origin+'/api'+p,{method,headers:{Origin:origin,Cookie:'harvest_session='+who.repeat(64),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,status,p+' '+(r.status===status?'':await r.clone().text()));return r.json()};
  const api='/bank-coverage-controls/',accounts=api+'accounts',controls=api+'controls',query='?client='+c+'&from='+from+'&to='+to,accountPayload={client:c,data:account,confirm:true};
  await call(accounts+query,'GET',null,403,'b');await call(accounts+query,'GET',null,404,'d');
  await call(accounts,'POST',{...accountPayload,client:other},404);
  const a=await call(accounts,'POST',accountPayload,201);
  await call(accounts,'POST',accountPayload,409);
  await call(accounts,'POST',{...accountPayload,data:{...account,currency:'EUR'}},201);
  const missing=(await call(accounts+query)).accounts.find(x=>x.currency==='RON');assert.deepEqual(missing.coverage.gaps,[{from,to}]);
  const importCSV=async(raw,acct=account_key,overlap=false)=>call('/bank/statements','POST',{client_id:c,format:'csv',raw,account:acct,name:'Synthetic',map:{...inspectBankCSV(raw,';').map,delimiter:';',mode:'split',decimal:','},confirm:true,overlap},201);
  const raw='Data;Descriere;Debit;Credit;Referinta;Moneda\n03.02.2026;Credit;;6,01;X1;RON\n09.02.2026;Debit;3,00;;X2;RON';
  const imported=await importCSV(raw),second=await importCSV('Data;Descriere;Debit;Credit;Referinta;Moneda\n08.02.2026;Credit;;1,00;X3;RON\n10.02.2026;Credit;;1,00;X4;RON',account_key,true);
  await importCSV(raw,'UNREGISTERED');
  const cov=await call(accounts+query);
  assert.equal(cov.accounts.find(x=>x.currency==='EUR').supported,false);assert.deepEqual(cov.accounts.find(x=>x.currency==='RON').coverage.overlaps,[{from:'2026-02-08',to:'2026-02-09'}]);assert.equal(cov.unregistered.length,1);
  const sourceQuery=controls+'?client='+c+'&statement='+imported.id;
  let d=await call(sourceQuery);assert.equal(d.account.id,a.id);assert.equal(d.source_valid,true);assert.equal(d.control,null);
  await call(controls+'?client='+same+'&statement='+imported.id,'GET',null,404);
  const payload={client:c,statement_id:imported.id,account_id:a.id,account_version:1,source_hash:d.source_hash,confirm:true,data:declared};
  await call(controls,'POST',{...payload,source_hash:'0'.repeat(64)},409);
  const saved=await call(controls,'POST',payload,201);assert.equal(saved.version,1);
  await call(controls,'POST',payload,409);
  d=await call(sourceQuery);assert.equal(d.control.difference_cents,0);assert.equal(d.stale,false);
  const corrected={...payload,id:saved.id,version:1,data:{...declared,closing:'-7,50'}};
  await call(controls,'POST',corrected);await call(controls,'POST',corrected,409);
  d=await call(sourceQuery);assert.equal(d.control.difference_cents,1);
  await call(accounts,'POST',{...accountPayload,id:a.id,version:1});assert.equal((await call(sourceQuery)).stale,true);
  await call(controls,'POST',{...corrected,version:2},409);
  const logs=db.prepare("SELECT action,target,detail FROM audit WHERE action LIKE 'bank_coverage.%' ORDER BY action").all();
  assert.equal(logs.length,5); // duplicate/CAS/source failures must not emit audit.
  assert.deepEqual(logs.map(x=>x.action),['bank_coverage.account_corrected','bank_coverage.account_created','bank_coverage.account_created','bank_coverage.control_corrected','bank_coverage.control_created']);
  assert.ok(logs.every(x=>x.detail===''));
  assert.ok(logs.filter(x=>x.action.startsWith('bank_coverage.control')).every(x=>x.target===saved.id));
  const before=db.prepare('SELECT COUNT(*) AS n FROM bank_statements').get().n;
  assert.equal(before,3);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bank_links').get().n,0);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bank_allocations').get().n,0);
  db.prepare('UPDATE bank_statements SET credit=credit+1 WHERE id=?').run(imported.id);
  d=await call(sourceQuery);assert.equal(d.stale,true);assert.equal(d.source_valid,false);
  await call('/bank/statements/'+imported.id,'DELETE',{confirm:true});
  d=await call(sourceQuery);assert.equal(d.statement,null);assert.equal(d.stale,true);assert.equal(d.control.id,saved.id);
  assert.equal((await call(controls+query)).saved.length,1);
  // Revocation during a scoped read must prevent delivery, even after SQL rows are fetched.
  const originalPrepare=env.DB.prepare;
  env.DB.prepare=sql=>{
   const p=originalPrepare(sql);
   return {bind(...args){const stmt=p.bind(...args);if(sql.startsWith('SELECT id,account,name,format,source_format,row_count,date_from,date_to,credit,debit FROM bank_statements'))return {...stmt,all:async()=>{const result=await stmt.all();db.prepare("DELETE FROM sessions WHERE user_id='owner'").run();return result}};return stmt}};
  };
  await call(controls+query,'GET',null,403);
 }finally{db.close()}
});
