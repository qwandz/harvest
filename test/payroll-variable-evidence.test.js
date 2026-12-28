import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handlePayrollVariableEvidence,normalizePayrollVariable,payrollVariableMinor,payrollVariableTotals} from '../src/payroll-variable-evidence.js';

const bonus={reference:'LINE-A',category:'bonus',amount:'10.01',minutes:null,state:'declared',reason_code:'initial'};
test('exact positive RON, explicit unknowns, no inferred minute/money totals',()=>{
 const b=normalizePayrollVariable(bonus);assert.equal(b.amount_minor,1001);
 const d=normalizePayrollVariable({...bonus,category:'deduction',amount:'3,01'});
 const m=normalizePayrollVariable({...bonus,reference:'line-m',category:'overtime_observation',amount:null,minutes:0});
 assert.equal(m.reference,'LINE-M');assert.equal(m.amount_minor,null);assert.equal(m.minutes,0);
 for(const a of [0,'0','-1','1e3','1.001','1,000','',undefined])assert.throws(()=>payrollVariableMinor(a));
 for(const x of [{amount:null,minutes:null},{minutes:44641},{minutes:1.1},{reference:'1234567890123'},{reference:'person@example.invalid'},{category:'salary'},{extra:'free text'}])assert.throws(()=>normalizePayrollVariable({...bonus,...x}));
 const totals=payrollVariableTotals([{data:b},{data:d},{data:m},{data:b,source_stale:true},{data:{...b,state:'cancelled'}}]);
 assert.equal(totals.find(x=>x.category==='bonus').known_amount_minor,1001);assert.equal(totals.find(x=>x.category==='deduction').known_amount_minor,301);assert.equal(totals.find(x=>x.category==='overtime_observation').unknown_amount_count,1);
 assert.ok(totals.every(x=>!Object.hasOwn(x,'minutes')&&!Object.hasOwn(x,'net')));
});
test('native D1 variable input: pseudonymous source CAS, duplicate guard, selected frozen handoff and stale versions',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'payroll-variable-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args),err=(status,message)=>Object.assign(Error(message),{status}),sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex'),now=()=>Math.floor(Date.now()/1000);
  const h={sql,err,sha,uuid:()=>crypto.randomUUID(),now,tokenFrom:r=>r.headers.get('X-Token'),accountant:u=>{if(u.role!=='accountant')throw err(403,'Role')},ok:(x,m)=>{if(!x)throw err(400,m)},first:(env,s,...a)=>sql(env,s,...a).first(),all:async(env,s,...a)=>(await sql(env,s,...a).all()).results,checkClient:async(env,u,c)=>{const r=await sql(env,'SELECT * FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id).first();if(!r)throw err(404,'Firm');return r;},limit:async()=>{},json:(v,s=200)=>Response.json(v,{status:s})};
  const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'other',role:'accountant'},client={id:'client',workspace_id:'w',role:'client'};
  const a=crypto.randomUUID(),b=crypto.randomUUID(),f=crypto.randomUUID(),employee=crypto.randomUUID(),other=crypto.randomUUID(),inactive=crypto.randomUUID(),month='2020-02';
  for(const w of ['w','other'])await sql(env,'INSERT INTO workspaces(id,name) VALUES(?,?)',w,w).run();
  for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[f,'other','12345678']])await sql(env,'INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic',cui).run();
  for(const u of [owner,peer,client]){
   await sql(env,'INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===client?a:null,u.id+'@example.invalid',u.id,u.id,u.role,'unused').run();
   await sql(env,'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(u.id),u.id,now()+3600).run();
  }
  for(const [id,c,start] of [[employee,a,'2020-02-01'],[other,b,'2020-02-01'],[inactive,a,'2020-03-01']])await sql(env,"INSERT INTO payroll_employees(id,workspace_id,client_id,employee_ref,contract_start,contract_end,daily_minutes) VALUES(?,'w',?,?,?,NULL,480)",id,c,'EMP-'+id.replaceAll('-','').slice(0,16).toUpperCase(),start).run();
  const base='/api/payroll-variable-evidence',query='?client='+a+'&month='+month,cq='?client='+a;
  const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
   let res;try{res=await handlePayrollVariableEvidence(new Request('https://example.invalid'+base+path,{method,headers:{'X-Token':u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}
   catch(e){res=Response.json({error:e.message},{status:e.status??500})}
   if(status!==null)assert.equal(res.status,status,path+' '+(res.status===status?'':await res.clone().text()));return {status:res.status,data:await res.json()};
  };
  const post=(p,body,status=201,u=owner)=>call(p,{method:'POST',body,status,u});
  const payload=(data,emp=employee,version=1)=>({client:a,month,employee_id:emp,employee_version:version,data,confirm:true});
  const official=async()=>Object.fromEntries(await Promise.all(['payroll_employees','payroll_monthly_time','payroll_absence_evidence','payroll_handoff_snapshots','journal_drafts','invoice_tracking','documents','declaration_work'].map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
  const before=await official();
  await call(query,{u:null,status:401});await call(query,{u:peer,status:404});await call(query,{u:client,status:403});
  assert.deepEqual((await call('/employees'+query)).data.employees.map(e=>e.id),[employee]);
  await post('',payload(bonus,other),409);await post('',payload(bonus,inactive),409);await post('',payload(bonus,employee,2),409);
  const race=await Promise.all([post('',payload(bonus),null),post('',payload(bonus),null)]);assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  const one=race.find(x=>x.status===201).data.entry;assert.equal(one.data.amount_minor,1001);assert.equal(one.source_stale,false);
  await post('',payload({...bonus,reference:'line-a',category:'deduction'}),409);
  const two=(await post('',payload({...bonus,reference:'LINE-B',category:'deduction',amount:'2.99'}))).data.entry;
  const three=(await post('',payload({...bonus,reference:'LINE-C',category:'overtime_observation',amount:null,minutes:20}))).data.entry;
  const list=(await call(query)).data;assert.equal(list.entries.length,3);assert.equal(list.totals.find(x=>x.category==='bonus').known_amount_minor,1001);assert.equal(list.totals.find(x=>x.category==='deduction').known_amount_minor,299);assert.equal(list.totals.find(x=>x.category==='overtime_observation').unknown_amount_count,1);
  const picked=[one,two,three].map(({id,revision})=>({id,revision}));
  const selection={client:a,month,entries:picked};
  await post('/handoff/preview',{...selection,entries:[picked[0],picked[0]]},400);
  const preview=(await post('/handoff/preview',selection,200)).data;assert.equal(preview.snapshot.length,3);assert.ok(preview.snapshot.every(x=>typeof x.employee_ref==='string'));
  const confirm={...selection,source_hash:preview.source_hash,confirm:true};
  const savedRace=await Promise.all([post('/handoff',confirm,null),post('/handoff',confirm,null)]);assert.deepEqual(savedRace.map(x=>x.status).sort(),[201,409]);
  const handoff=savedRace.find(x=>x.status===201).data.handoff;assert.equal(handoff.source_stale,false);
  assert.equal((await call('/handoffs/'+handoff.id+cq)).data.entries.length,3);
  await call('/handoffs/'+handoff.id+'?client='+b,{status:404});
  // Employee version changes independently; variable entries and handoff become historical.
  await sql(env,'UPDATE payroll_employees SET version=version+1,daily_minutes=500 WHERE id=?',employee).run();
  const stale=(await call(query)).data;assert.equal(stale.stale_count,3);assert.equal(stale.totals.find(x=>x.category==='bonus').known_amount_minor,0);
  assert.equal((await call('/handoffs'+query)).data.handoffs[0].source_stale,true);
  await post('/handoff',confirm,409);
  const correction={client:a,revision:1,employee_version:2,data:{...bonus,amount:'12.00',reason_code:'correction'},confirm:true};
  const edits=await Promise.all([post('/'+one.id+'/revision',correction,null),post('/'+one.id+'/revision',correction,null)]);assert.deepEqual(edits.map(x=>x.status).sort(),[201,409]);
  assert.equal(edits.find(x=>x.status===201).data.entry.source_stale,false);
  const cancelled=(await post('/'+two.id+'/revision',{client:a,revision:1,employee_version:null,data:{...bonus,reference:'LINE-B',category:'deduction',amount:'2.99',state:'cancelled',reason_code:'withdrawn'},confirm:true})).data.entry;
  assert.equal(cancelled.data.amount_minor,299);assert.equal(cancelled.data.state,'cancelled');
  await post('',payload({...bonus,reference:'LINE-B'},employee,2),409);
  const history=(await call('/'+one.id+'/history'+cq)).data.history;assert.deepEqual(history.map(x=>x.data.amount_minor),[1200,1001]);assert.equal(history[1].source_stale,true);
  assert.equal((await call('/handoffs/'+handoff.id+cq)).data.handoff.source_stale,true);
  assert.deepEqual(await official(),before);
  await assert.rejects(sql(env,'UPDATE payroll_variable_handoffs SET totals_json=? WHERE id=?','[]',handoff.id).run(),/payroll_variable_immutable/);
  await assert.rejects(sql(env,'DELETE FROM payroll_variable_entries WHERE id=?',one.id).run(),/payroll_variable_immutable/);
  assert.ok((await db.prepare("SELECT detail FROM audit WHERE action LIKE 'payroll_variable.%'").all()).results.every(r=>r.detail===''));
  await sql(env,'UPDATE sessions SET expires=? WHERE user_id=?',now()-1,owner.id).run();h.now=()=>now()-100;
  await call(query,{status:403});
 }finally{await mf.dispose()}
});
