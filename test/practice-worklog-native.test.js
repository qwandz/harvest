import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {accountingDay} from '../src/workflow.js';
import {priorPracticePeriod,PRACTICE_LIMITS} from '../src/practice-worklog.js';

test('native D1 private practice ledger: exact plans, work, history, caps and scope through actual Worker',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'practice-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db,BOOTSTRAP_SECRET:'practice-synthetic-secret-12345678'},origin='http://127.0.0.1:8141',password='Synthetic-practice-password-42';
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  let requestNo=0;
  const call=async(path,{method='GET',body,cookie,code=200}={})=>{
   const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++requestNo)};if(cookie)headers.Cookie=cookie;if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const res=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);
   if(code!==null)assert.equal(res.status,code,path+' '+(res.status===code?'':await res.clone().text()));return res;
  };
  const post=(path,body,cookie,code=200)=>call(path,{method:'POST',body,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0];
  const owner=session(await post('/setup',{workspace:'Synthetic practice',name:'Test Owner',username:'practiceowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password}));
  const peer=session(await post('/register',{workspace:'Other synthetic',name:'Other Owner',username:'practicepeer',password,password_confirmation:password,pilot_ack:true}));
  const user=(await(await call('/me',{cookie:owner})).json()).user,other=(await(await call('/me',{cookie:peer})).json()).user;
  const add=async(cookie,name,cui)=>(await(await post('/clients',{name,cui},cookie,201)).json()).client;
  const a=await add(owner,'Firm A','12345678'),b=await add(owner,'Firm B','23456789'),c=await add(owner,'Firm C','34567890'),d=await add(owner,'Firm D','45678901'),foreign=await add(peer,'Foreign private','12345678');
  const invite=(await(await post('/invite',{client_id:a.id,email:'practiceclient@example.invalid'},owner)).json()),client=session(await post('/invite/redeem',{code:new URL(invite.link).hash.split('=')[1],username:'practiceclient',name:'Synthetic client',password}));
  const base='/practice-worklog',today=accountingDay(),period=today.slice(0,7),prior=priorPracticePeriod(period),workDate=period+'-01',tomorrow=new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  assert.equal(priorPracticePeriod('2026-01'),'2025-12');assert.equal(priorPracticePeriod('2000-01'),null);assert.equal(priorPracticePeriod('2026-13'),null);
  const planInput=(client,planned_minutes,fee_minor,currency,month=period)=>({client,period:month,planned_minutes,fee_minor,currency,scope:'PRIVATE scope',confirm:true});
  const createPlan=async(...args)=>(await(await post(base+'/plans',planInput(...args),owner,201)).json()).plan;
  const pa=await createPlan(a.id,120,12345,'EUR'),pb=await createPlan(b.id,0,0,'RON'),pc=await createPlan(c.id,60,null,null),pp=await createPlan(a.id,240,555,'EUR',prior);
  await post(base+'/plans',planInput(a.id,100,500,'RON'),owner,409);
  for(const bad of [{planned_minutes:1.5},{planned_minutes:'12'},{planned_minutes:-1},{planned_minutes:100001},{fee_minor:0.1},{fee_minor:-1},{fee_minor:null,currency:'EUR'},{fee_minor:0,currency:null},{currency:'JPY'},{period:'2026-13'},{scope:'a\x00b'},{unexpected:1},{confirm:false}]){
   await post(base+'/plans',{...planInput(d.id,120,100,'EUR'),...bad},owner,400);
  }
  await post(base+'/plans',planInput(a.id,120,100,'EUR'),peer,404);
  const logInput=(client,minutes,category='documents')=>({client,period,work_date:workDate,minutes,category,note:'PRIVATE log note',confirm:true});
  const createLog=async(...args)=>(await(await post(base+'/logs',logInput(...args),owner,201)).json()).log;
  const la=await createLog(a.id,50),lb=await createLog(a.id,75,'bookkeeping'),lc=await createLog(b.id,20,'communication'),ld=await createLog(d.id,40,'other');
  for(const bad of [{minutes:0},{minutes:1441},{minutes:0.5},{minutes:'45'},{category:'unexpected'},{work_date:'2025-02-30'},{work_date:tomorrow,period:tomorrow.slice(0,7)},{work_date:prior+'-01'},{note:'a\x00b'},{confirm:false},{unexpected:1}]){
   await post(base+'/logs',{...logInput(a.id,30),...bad},owner,400);
  }
  const get=async(query='',cookie=owner)=>(await(await call(base+'?period='+period+query,{cookie})).json());
  let r=await get();assert.equal(r.over_limit,false);assert.equal(r.rows.length,4);assert.equal(r.logs.length,0);assert.equal(r.prior_plan,null);
  assert.deepEqual(r.totals,{planned_minutes:180,recorded_minutes:185,planned_clients:3,entry_count:4,archived_count:0,fees:[{currency:'EUR',fee_minor:12345,clients:1},{currency:'RON',fee_minor:0,clients:1}]});
  assert.equal(r.rows.find(x=>x.client_id===a.id).remaining_minutes,-5);assert.equal(r.rows.find(x=>x.client_id===b.id).remaining_minutes,-20);assert.equal(r.rows.find(x=>x.client_id===d.id).remaining_minutes,null);
  assert.equal(r.rows.find(x=>x.client_id===c.id).plan.fee_minor,null);assert.equal(r.rows.find(x=>x.client_id===b.id).plan.fee_minor,0);
  r=await get('&client='+a.id);assert.equal(r.rows.length,1);assert.equal(r.logs.length,2);assert.equal(r.prior_plan.id,pp.id);assert.equal(r.prior_plan.planned_minutes,240);
  const patch=(path,body,cookie=owner,code=200)=>call(path,{method:'PATCH',body,cookie,code});
  const logPatch={revision:la.revision,work_date:workDate,minutes:65,category:'declarations',note:'PRIVATE correction',reason:'PRIVATE explanation',confirm:true};
  let corrected=(await(await patch(base+'/logs/'+la.id,logPatch)).json()).log;assert.equal(corrected.minutes,65);
  await patch(base+'/logs/'+la.id,logPatch,owner,409);await patch(base+'/logs/'+la.id,{...logPatch,revision:corrected.revision,work_date:prior+'-01'},owner,400);
  await patch(base+'/logs/'+la.id,{...logPatch,revision:corrected.revision,client:b.id},owner,400);
  const arch=await(await post(base+'/logs/'+lb.id+'/archive',{revision:lb.revision,reason:'PRIVATE archive reason',confirm:true},owner)).json();assert(arch.log.archived_at);
  await post(base+'/logs/'+lb.id+'/archive',{revision:arch.log.revision,reason:'Again',confirm:true},owner,409);
  await patch(base+'/logs/'+lb.id,{...logPatch,revision:arch.log.revision},owner,409);
  const planPatch={revision:pa.revision,planned_minutes:100,fee_minor:0,currency:'EUR',scope:'PRIVATE updated scope',reason:'PRIVATE plan reason',confirm:true};
  const updated=(await(await patch(base+'/plans/'+pa.id,planPatch)).json()).plan;await patch(base+'/plans/'+pa.id,planPatch,owner,409);
  const history=async(kind,id,cookie=owner,code=200)=>call(base+'/'+kind+'/'+id+'/history',{cookie,code});
  let versions=(await(await history('plans',pa.id)).json()).versions;assert.equal(versions.length,2);assert.equal(versions[1].snapshot.fee_minor,12345);assert.equal(versions[0].snapshot.fee_minor,0);assert.equal(versions[0].reason,'PRIVATE plan reason');
  versions=(await(await history('logs',la.id)).json()).versions;assert.equal(versions.length,2);assert.equal(versions[1].snapshot.minutes,50);assert.equal(versions[0].snapshot.minutes,65);assert.equal(versions[0].reason,'PRIVATE explanation');
  versions=(await(await history('logs',lb.id)).json()).versions;assert.equal(versions[0].snapshot.archived_at,arch.log.archived_at);assert.equal(versions[1].snapshot.archived_at,null);
  r=await get('&client='+a.id);assert.equal(r.rows[0].recorded_minutes,65);assert.equal(r.rows[0].entry_count,1);assert.equal(r.rows[0].archived_count,1);assert.equal(r.rows[0].remaining_minutes,35);assert.equal(r.logs.length,2);assert.equal(r.prior_plan.id,pp.id);
  assert.equal((await get('',peer)).rows.length,1);assert.equal((await get('',peer)).rows[0].client_id,foreign.id);
  await call(base+'?period='+period+'&client='+a.id,{cookie:peer,code:404});await history('plans',pa.id,peer,404);await history('logs',la.id,peer,404);await history('logs',la.id,client,403);
  await call(base+'?period='+period,{cookie:client,code:403});await call(base+'?period='+period,{code:401});
  await call(base+'?period='+period+'&period='+period,{cookie:owner,code:400});await call(base+'?period='+period+'&bad=1',{cookie:owner,code:400});await call(base+'?period=2026-13',{cookie:owner,code:400});
  // A concurrent correction using one revision is accepted at most once. The
  // other request must fail CAS and must not create audit/history entries.
  const concurrent={...logPatch,revision:corrected.revision,minutes:66};
  const attempts=await Promise.all([patch(base+'/logs/'+la.id,concurrent,owner,null),patch(base+'/logs/'+la.id,concurrent,owner,null)]);
  assert.deepEqual(attempts.map(x=>x.status).sort(),[200,409]);
  versions=(await(await history('logs',la.id)).json()).versions;assert.equal(versions.length,3);assert.equal(versions[0].snapshot.minutes,66);
  const audit=(await db.prepare("SELECT action,detail FROM audit WHERE action LIKE 'practice.%'").all()).results;
  assert.equal(audit.length,12);assert(audit.every(x=>x.detail===''));assert.equal(audit.filter(x=>x.action==='practice.log_corrected').length,2);
  // History and archived source rows cannot be overwritten even by direct SQL.
  await assert.rejects(db.prepare('UPDATE practice_log_versions SET reason=? WHERE log_id=?').bind('tamper',la.id).run(),/practice_immutable/);
  await assert.rejects(db.prepare('DELETE FROM practice_plan_versions WHERE plan_id=?').bind(pa.id).run(),/practice_immutable/);
  await assert.rejects(db.prepare('UPDATE practice_logs SET minutes=2,revision=?,reason=? WHERE id=?').bind(crypto.randomUUID(),'tamper',lb.id).run(),/practice_guard/);
  await assert.rejects(db.prepare('DELETE FROM practice_logs WHERE id=?').bind(la.id).run(),/practice_immutable/);
  await assert.rejects(db.prepare('INSERT INTO practice_logs(id,workspace_id,client_id,period,work_date,minutes,category,note,created_by,changed_by,revision) VALUES(?,?,?,?,?,1,?,?, ?,?,?)').bind(crypto.randomUUID(),user.workspace_id,foreign.id,period,workDate,'other','',user.id,user.id,crypto.randomUUID()).run(),/practice_guard/);
  // The last historical slot remains available for archival, even after the\n  // maximum number of corrections. Test the D1 guard as well as actual API.\n  for(let n=0;n<48;n+=24)await db.batch(Array.from({length:24},()=>db.prepare('UPDATE practice_logs SET minutes=21,revision=?,reason=? WHERE id=?').bind(crypto.randomUUID(),'Synthetic revision',lc.id)));\n  const newest=(await db.prepare('SELECT revision FROM practice_logs WHERE id=?').bind(lc.id).first()).revision;\n  await patch(base+'/logs/'+lc.id,{...logPatch,revision:newest},owner,409);\n  const archivedAtCap=(await(await post(base+'/logs/'+lc.id+'/archive',{revision:newest,reason:'Final archive',confirm:true},owner)).json()).log;assert(archivedAtCap.archived_at);\n  versions=(await(await history('logs',lc.id)).json()).versions;assert.equal(versions.length,PRACTICE_LIMITS.versions);assert.equal(versions[0].snapshot.archived_at,archivedAtCap.archived_at);\n  // Real cap includes archived rows and cannot silently truncate aggregates.
  const insert='INSERT INTO practice_logs(id,workspace_id,client_id,period,work_date,minutes,category,note,created_by,changed_by,revision) VALUES(?,?,?,?,?,1,?,?,?,?,?)';
  const seed=()=>db.prepare(insert).bind(crypto.randomUUID(),user.workspace_id,c.id,period,workDate,'other','',user.id,user.id,crypto.randomUUID());
  for(let n=0;n<PRACTICE_LIMITS.logs;n+=25)await db.batch(Array.from({length:Math.min(25,PRACTICE_LIMITS.logs-n)},seed));
  await post(base+'/logs',logInput(c.id,1),owner,409);
  r=await get('&client='+c.id);assert.equal(r.rows[0].recorded_minutes,PRACTICE_LIMITS.logs);assert.equal(r.logs.length,PRACTICE_LIMITS.logs);assert.equal(r.over_limit,false);
  await db.prepare("WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<501) INSERT INTO clients(id,workspace_id,name,cui) SELECT 'synthetic-cap-'||x,?,'Synthetic capacity '||x,'cap-'||x FROM n").bind(user.workspace_id).run();
  r=await get();assert.equal(r.over_limit,true);assert.equal(r.totals,null);assert.deepEqual(r.rows,[]);assert.deepEqual(r.logs,[]);assert.equal(r.prior_plan,null);
  assert.equal((await get('&client='+a.id)).rows[0].recorded_minutes,66);
 }finally{await mf.dispose()}
});
