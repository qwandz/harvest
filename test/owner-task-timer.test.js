import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handleOwnerTaskTimer,ownerTimerElapsed,ownerTimerReviewInput} from '../src/owner-task-timer.js';

test('owner interval arithmetic and manual correction are bounded and exact',()=>{
 assert.equal(ownerTimerElapsed(10,10),0);assert.equal(ownerTimerElapsed(10,86410),86400);
 assert.equal(ownerTimerElapsed(10,86411),null);assert.equal(ownerTimerElapsed(11,10),null);
 for(const [a,b] of [[null,1],[-1,1],[1,1.1],[1,Infinity]])assert.equal(ownerTimerElapsed(a,b),null);
 assert.deepEqual(ownerTimerReviewInput({outcome:'corrected',corrected_seconds:0,reason:' Manual correction '}),{state:'corrected',effective_seconds:0,reason:'Manual correction'});
 assert.equal(ownerTimerReviewInput({outcome:'discarded',corrected_seconds:null,reason:'Excluded'}).effective_seconds,null);
 for(const b of [{outcome:'discarded',corrected_seconds:0},{outcome:'corrected',corrected_seconds:-1},{outcome:'corrected',corrected_seconds:86401},{outcome:'corrected',corrected_seconds:1.5},{outcome:'active',corrected_seconds:0},{outcome:'corrected',corrected_seconds:null}])assert.throws(()=>ownerTimerReviewInput({...b,reason:'Synthetic'}));
 assert.throws(()=>ownerTimerReviewInput({outcome:'corrected',corrected_seconds:1,reason:' '}));
});

test('native D1 owner timer: global one-active CAS, source task changes, clock anomalies, immutable history, no external effects',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'owner-timer-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args),err=(status,message)=>Object.assign(Error(message),{status}),sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex');
  const now=()=>Math.floor(Date.now()/1000);
  let firstHook=null;
  const h={sql,err,sha,uuid:()=>crypto.randomUUID(),now,tokenFrom:r=>r.headers.get('X-Token'),accountant:u=>{if(u.role!=='accountant')throw err(403,'Role')},ok:(x,m)=>{if(!x)throw err(400,m)},first:async(env,s,...a)=>{const r=await sql(env,s,...a).first();if(firstHook)await firstHook(s);return r;},all:async(env,s,...a)=>(await sql(env,s,...a).all()).results,checkClient:async(env,u,c)=>{if(!await sql(env,'SELECT id FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id).first())throw err(404,'Firm')},limit:async()=>{},json:(v,s=200)=>Response.json(v,{status:s})};
  const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'other',role:'accountant'},client={id:'client',workspace_id:'w',role:'client'},staff={id:'staff',workspace_id:'w',role:'client'};
  const a=crypto.randomUUID(),b=crypto.randomUUID(),foreign=crypto.randomUUID(),ta=crypto.randomUUID(),tb=crypto.randomUUID(),tf=crypto.randomUUID(),closed=crypto.randomUUID(),sim=crypto.randomUUID();
  for(const w of ['w','other'])await sql(env,'INSERT INTO workspaces(id,name) VALUES(?,?)',w,w).run();
  for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await sql(env,'INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic',cui).run();
  for(const u of [owner,peer,client,staff]){
   await sql(env,'INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===client?a:null,u.id+'@example.invalid',u.id,u.id,u.role,'unused').run();
   await sql(env,'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(u.id),u.id,now()+3600).run();
  }
  const period='2020-02';
  for(const [id,w,c,status,by] of [[ta,'w',a,'open','owner'],[tb,'w',b,'submitted','owner'],[tf,'other',foreign,'open','peer'],[closed,'w',a,'done','owner'],[sim,'w',a,'open','owner']])await sql(env,'INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,note,status,created_by) VALUES(?,?,?,?,?,?,?,?)',id,w,c,period,'Synthetic task','PRIVATE NOTE',status,by).run();
  const base='/api/owner-task-timer',query='?client='+a+'&period='+period;
  const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
   let res;
   try{res=await handleOwnerTaskTimer(new Request('https://example.invalid'+base+path,{method,headers:{'X-Token':u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}
   catch(e){res=Response.json({error:e.message},{status:e.status??500})}
   if(status!==null)assert.equal(res.status,status,path+' '+(res.status===status?'':await res.clone().text()));return {status:res.status,data:await res.json()};
  };
  const post=(p,body,status=201,u=owner)=>call(p,{method:'POST',body,status,u});
  const start=(c,t,status=201,u=owner)=>post('/start',{client:c,task_id:t,confirm:true},status,u);
  const counts=async()=>Object.fromEntries(await Promise.all(['practice_logs','practice_plans','practice_review_work','payroll_employees','workflow_tasks','team_members','team_grants','invoice_tracking','journal_drafts','bank_links'].map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
  const before=await counts();
  await call(query,{u:null,status:401});await call(query,{u:peer,status:404});await call(query,{u:client,status:403});await call('/active',{u:staff,status:403});
  const tasks=(await call('/tasks'+query)).data.tasks;assert.deepEqual(tasks.map(t=>t.id).sort(),[ta,sim].sort());assert.ok(!JSON.stringify(tasks).includes('PRIVATE'));
  await start(a,closed,409);await start(a,tb,409);await start(foreign,tf,404);await start(a,ta,403,staff);
  assert.equal((await call('/active')).data.active,null);
  const race=await Promise.all([start(a,ta,null),start(b,tb,null)]);assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
  const first=race.find(r=>r.status===201).data;
  const active=(await call('/active')).data;assert.equal(active.active.id,first.record.id);assert.equal(active.active.state,'active');assert.ok(Number.isSafeInteger(active.server_now));assert.equal(active.active.raw_elapsed_seconds,null);
  const initial=active.active,c=initial.client_id,path='/'+initial.id,cq='?client='+c;
  assert.equal((await call(query)).data.active.id,initial.id); // global even when firm differs
  await call(path+'?client='+(c===a?b:a),{status:404});
  await post(path+'/review',{client:c,revision:1,outcome:'corrected',corrected_seconds:7,reason:'Private',confirm:true},409);
  await sql(env,'UPDATE workflow_tasks SET status=? WHERE id=?','done',initial.task_id).run();
  assert.equal((await call(path+cq)).data.record.task_stale,true);
  // Simulate exhausted start/review rate quota. Closing the explicit active
  // interval must still succeed, otherwise its observed duration is extended.
  h.limit=async()=>{throw err(429,'Synthetic quota exhausted')};
  await start(a,sim,429);
  await post(path+'/review',{client:c,revision:1,outcome:'corrected',corrected_seconds:7,reason:'Quota test',confirm:true},429);
  // Task state is no longer eligible, but stopping remains possible.
  const stopped=(await post(path+'/stop',{client:c,revision:1,confirm:true})).data.record;
  assert.equal(stopped.state,'stopped');assert.equal(stopped.raw_elapsed_seconds,stopped.stopped_at-stopped.started_at);assert.equal(stopped.effective_seconds,stopped.raw_elapsed_seconds);assert.equal(stopped.revision,2);
  assert.equal((await db.prepare('SELECT status FROM workflow_tasks WHERE id=?').bind(initial.task_id).first()).status,'done');
  assert.equal((await call('/active')).data.active,null);
  await post(path+'/review',{client:c,revision:2,outcome:'corrected',corrected_seconds:7,reason:'Quota test',confirm:true},429);
  h.limit=async()=>{};
  await post(path+'/stop',{client:c,revision:1,confirm:true},409);
  await post(path+'/review',{client:c,revision:2,outcome:'corrected',corrected_seconds:86401,reason:'Too long',confirm:true},400);
  const review={client:c,revision:2,outcome:'corrected',corrected_seconds:17,reason:'Synthetic correction',confirm:true};
  const reviewRace=await Promise.all([post(path+'/review',review,null),post(path+'/review',review,null)]);assert.deepEqual(reviewRace.map(r=>r.status).sort(),[201,409]);
  const corrected=reviewRace.find(r=>r.status===201).data.record;assert.equal(corrected.raw_elapsed_seconds,stopped.raw_elapsed_seconds);assert.equal(corrected.effective_seconds,17);
  const discarded=(await post(path+'/review',{client:c,revision:3,outcome:'discarded',corrected_seconds:null,reason:'Excluded',confirm:true})).data.record;
  assert.equal(discarded.effective_seconds,null);assert.equal(discarded.stopped_at,stopped.stopped_at);
  const history=(await call(path+'/history'+cq)).data.history;assert.deepEqual(history.map(r=>r.state),['discarded','corrected','stopped','active']);assert.equal(history[2].raw_elapsed_seconds,stopped.raw_elapsed_seconds);assert.equal(history[3].stopped_at,null);
  // Native test-only clock-skew simulation: insert a preexisting interval
  // using a synthetic past/future DB epoch after disabling only the initial
  // clock guard. Restore guard before actual API stop; history trigger stays.
  const trigger=(await db.prepare("SELECT sql FROM sqlite_master WHERE name='owner_task_timer_insert_guard'").first()).sql;
  const seed=async(delta)=>{
   const id=crypto.randomUUID();
   await db.prepare('DROP TRIGGER owner_task_timer_insert_guard').run();
   try{
    await sql(env,"INSERT INTO owner_task_timer_sessions(id,workspace_id,client_id,owner_id,task_id,task_title,task_period,task_status_at_start,task_updated_at,revision,started_at,state,reason) SELECT ?,t.workspace_id,t.client_id,'owner',t.id,t.title,t.period,t.status,t.updated_at,1,unixepoch()+?,'active','' FROM workflow_tasks t WHERE t.id=?",id,delta,sim).run();
   }finally{await db.prepare(trigger).run()}
   return id;
  };
  for(const delta of [-86401,600]){
   const id=await seed(delta),p='/'+id;
   const bad=(await post(p+'/stop',{client:a,revision:1,confirm:true})).data.record;
   assert.equal(bad.state,'needs_review');assert.equal(bad.raw_elapsed_seconds,null);assert.equal(bad.effective_seconds,null);
   const fixed=(await post(p+'/review',{client:a,revision:2,outcome:'corrected',corrected_seconds:1,reason:'Synthetic clock review',confirm:true})).data.record;
   assert.equal(fixed.raw_elapsed_seconds,null);assert.equal(fixed.effective_seconds,1);assert.equal(fixed.started_at,bad.started_at);assert.equal(fixed.stopped_at,bad.stopped_at);
  }
  // Revocation after a successful pre-read but before commit: actual SQL
  // authorization guard prevents the new revision and audit side effect.
  firstHook=async query=>{if(query.includes('FROM owner_task_timer_sessions r WHERE r.workspace_id=? AND r.owner_id=? AND r.client_id=? AND r.id=?')){firstHook=null;await sql(env,'DELETE FROM sessions WHERE user_id=?',owner.id).run();}};
  await post(path+'/review',{client:c,revision:4,outcome:'corrected',corrected_seconds:3,reason:'Revoked session',confirm:true},409);
  await sql(env,'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(owner.id),owner.id,now()+3600).run();
  assert.equal((await call(path+cq)).data.record.revision,4);
  assert.deepEqual(await counts(),before);
  assert.ok((await db.prepare("SELECT detail FROM audit WHERE action LIKE 'owner_task_timer.%'").all()).results.every(r=>r.detail===''));
  await assert.rejects(sql(env,'UPDATE owner_task_timer_sessions SET started_at=started_at+1 WHERE id=?',initial.id).run(),/owner_task_timer_guard/);
  await assert.rejects(sql(env,'DELETE FROM owner_task_timer_sessions WHERE id=?',initial.id).run(),/owner_task_timer_immutable/);
  await assert.rejects(sql(env,'UPDATE owner_task_timer_versions SET snapshot=? WHERE session_id=?','{}',initial.id).run(),/owner_task_timer_immutable/);
  // Actual database clock rejects a session with a stale application clock.
  await sql(env,'UPDATE sessions SET expires=? WHERE user_id=?',now()-1,owner.id).run();h.now=()=>now()-100;
  await start(a,sim,403);
 }finally{await mf.dispose()}
});
