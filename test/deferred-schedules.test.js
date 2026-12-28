import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {deferredAllocation,deferredMonthlyRows,deferredTotals,handleDeferredSchedules,DEFERRED_LIMITS} from '../src/deferred-schedules.js';
import {deferredMinor,deferredHTML,deferredSummaryCSV,deferredDetailCSV} from '../src/deferred-schedules-ui.js';
const sample={id:'a',client_id:'c',direction:'expense',title:'<Asset>',reference:'=FORMULA("safe")',start_period:'2025-11',months:3,amount_minor:100,currency:'RON',revision:'r',archived_at:null};
test('exact equal-month planning across years, remainder cents and before/after boundaries',()=>{
 const rows=deferredMonthlyRows(sample);
 assert.deepEqual(rows,[{period:'2025-11',current_minor:34,planned_to_minor:34,remaining_minor:66},{period:'2025-12',current_minor:33,planned_to_minor:67,remaining_minor:33},{period:'2026-01',current_minor:33,planned_to_minor:100,remaining_minor:0}]);
 assert.deepEqual(deferredAllocation(sample,'2025-10'),{end_period:'2026-01',current_minor:0,planned_to_minor:0,remaining_minor:100,months_elapsed:0});
 assert.deepEqual(deferredAllocation(sample,'2026-02'),{end_period:'2026-01',current_minor:0,planned_to_minor:100,remaining_minor:0,months_elapsed:3});
 assert.deepEqual(deferredMonthlyRows({...sample,amount_minor:1}).map(x=>x.current_minor),[1,0,0]);
 for(const bad of [{amount_minor:0},{amount_minor:-1},{amount_minor:1.01},{amount_minor:10000000000},{months:0},{months:121},{months:1.5},{start_period:'2025-13'},{start_period:'2099-12',months:2}])assert.throws(()=>deferredMonthlyRows({...sample,...bad}));
 assert.equal(deferredMinor('0,01'),1);assert.equal(deferredMinor('99999999.99'),9999999999);
 for(const bad of ['0','1.999','-1','1e3','100000000','1,23.4',''])assert.throws(()=>deferredMinor(bad));
 const p={...sample,...deferredAllocation(sample,'2025-12')},q={...p,direction:'revenue',currency:'EUR'},a={...p,archived_at:'x'};
 assert.deepEqual(deferredTotals([p,q,a]),[{direction:'expense',currency:'RON',amount_minor:100,current_minor:33,planned_to_minor:67,remaining_minor:33,count:1},{direction:'revenue',currency:'EUR',amount_minor:100,current_minor:33,planned_to_minor:67,remaining_minor:33,count:1}]);
});
test('Romanian plan UI and safe CSV distinguish planned amounts, source references and archived entries',()=>{
 const p={...sample,...deferredAllocation(sample,'2025-12')},d={client:{id:'c',name:'<Client>'},period:'2025-12',today:'2025-12-27',plans:[p],totals:deferredTotals([p]),limits:DEFERRED_LIMITS,over_limit:false};
 const html=deferredHTML([{id:'c',name:'<Client>',cui:'12345678'}],{filters:{client:'c',period:d.period},data:d,detail:p});
 assert.match(html,/&lt;Client&gt;/);assert.match(html,/&lt;Asset&gt;/);assert.doesNotMatch(html,/<Asset>/);
 assert.match(html,/nu generează note contabile/);assert.match(html,/Grafic lunar/);assert.match(html,/Plan cumulat până la lună/);
 const summary=deferredSummaryCSV(d),detail=deferredDetailCSV(d,p);
 assert.match(summary,/'=FORMULA/);assert.match(summary,/"100";"33";"67";"33"/);assert.match(detail,/"2025-11";"34";"34";"66"/);
 assert.match(deferredHTML([],{filters:{client:'c',period:d.period},data:{...d,over_limit:true}}),/Nu prezentăm totaluri parțiale/);
});
test('native D1 deferred API: owner scoping, exact totals, guarded CAS and immutable archived snapshots',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'synthetic-deferred'},host:'127.0.0.1',port:0}));
 try{
  const DB=await mf.getD1Database('DB'),env={DB};
  const schema=`CREATE TABLE workspaces(id TEXT PRIMARY KEY,name TEXT NOT NULL);
   CREATE TABLE clients(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),name TEXT NOT NULL,cui TEXT NOT NULL);
   CREATE TABLE users(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),role TEXT NOT NULL);
   CREATE TABLE sessions(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
   CREATE TABLE team_members(user_id TEXT PRIMARY KEY REFERENCES users(id));
   CREATE TABLE audit(id TEXT PRIMARY KEY,workspace_id TEXT,user_id TEXT,action TEXT,target TEXT,detail TEXT);
   INSERT INTO workspaces VALUES('w','Synthetic Cabinet'),('x','Other Cabinet');
   INSERT INTO clients VALUES('c','w','Synthetic Firm','12345678'),('d','w','Second Firm','23456789'),('f','x','Other firm','34567890');
   INSERT INTO users VALUES('u','w','accountant'),('p','x','accountant'),('client','w','client'),('staff','w','collaborator');
   INSERT INTO sessions VALUES('owner-token','u',9999999999999),('peer-token','p',9999999999999),('client-token','client',9999999999999),('staff-token','staff',9999999999999);
   INSERT INTO team_members VALUES('staff');`;
  await DB.batch(unstable_splitSqlQuery(schema).map(s=>DB.prepare(s)));
  await DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/0047_deferred_schedules.sql',import.meta.url),'utf8')).map(s=>DB.prepare(s)));
  const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args),err=(status,message)=>Object.assign(Error(message),{status});
  const h={sql,first:(env,s,...args)=>sql(env,s,...args).first(),all:async(env,s,...args)=>(await sql(env,s,...args).all()).results,uuid:()=>crypto.randomUUID(),json:(v,status=200)=>Response.json(v,{status}),err,ok:(x,m)=>{if(!x)throw err(400,m)},accountant:u=>{if(u.role!=='accountant')throw err(403,'owner only')},checkClient:async(env,u,id)=>{const row=await sql(env,'SELECT * FROM clients WHERE id=? AND workspace_id=?',id,u.workspace_id).first();if(!row)throw err(404,'client');return row},limit:async()=>{},sha:async x=>x,tokenFrom:req=>req.headers.get('X-Test-Token'),now:()=>Date.now()};
  const owner={id:'u',workspace_id:'w',role:'accountant',token:'owner-token'},peer={id:'p',workspace_id:'x',role:'accountant',token:'peer-token'},client={id:'client',workspace_id:'w',role:'client',token:'client-token'},staff={id:'staff',workspace_id:'w',role:'collaborator',token:'staff-token'};
  const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
   const headers={'Content-Type':'application/json','X-Test-Token':u?.token||''};
   const req=new Request('http://localhost/api/deferred-schedules'+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});let res;
   try{res=await handleDeferredSchedules(req,env,u,h)}catch(e){res=Response.json({error:e.message},{status:e.status||500})}
   const j=await res.json();if(status!==null)assert.equal(res.status,status,method+' '+path+' '+JSON.stringify(j));return {...j,http:res.status};
  };
  const base={client:'c',direction:'expense',title:'Synthetic advance',reference:'F-1 / segment A',start_period:'2025-11',months:3,amount_minor:100,currency:'RON',confirm:true};
  const create=(body=base,u=owner,status=201)=>call('',{method:'POST',body,u,status});
  const p=(await create()).plan,q=(await create({...base,direction:'revenue',reference:'F-2',amount_minor:250,currency:'EUR'})).plan;
  await create({...base,reference:'  f-1 / SEGMENT A  '},owner,409);
  for(const bad of [{amount_minor:0},{amount_minor:'100'},{amount_minor:-1},{months:121},{months:1.5},{direction:'net'},{currency:'JPY'},{start_period:'2099-12',months:2},{start_period:'2025-13'},{reference:'\x00bad'},{confirm:false},{unrecognized:true}])await create({...base,reference:'different',...bad},owner,400);
  await create({...base,client:'f'},owner,404);await create({...base,client:'c'},peer,404);
  await call('?client=c&period=2025-12',{u:peer,status:404});await call('?client=c&period=2025-12',{u:client,status:403});await call('?client=c&period=2025-12',{u:staff,status:403});await call('?client=c&period=2025-12',{u:null,status:401});
  await call('?client=c&period=2025-12&period=2025-11',{status:400});
  let report=await call('?client=c&period=2025-12');assert.equal(report.plans.length,2);assert.deepEqual(report.totals,[{direction:'expense',currency:'RON',amount_minor:100,current_minor:33,planned_to_minor:67,remaining_minor:33,count:1},{direction:'revenue',currency:'EUR',amount_minor:250,current_minor:83,planned_to_minor:167,remaining_minor:83,count:1}]);
  const update={direction:'expense',title:'Corrected synthetic',reference:base.reference,start_period:base.start_period,months:3,amount_minor:103,currency:'RON',confirm:true,revision:p.revision,reason:'Synthetic correction'};
  const results=await Promise.all([call('/'+p.id,{method:'PATCH',body:update,status:null}),call('/'+p.id,{method:'PATCH',body:{...update,amount_minor:104},status:null})]);
  assert.deepEqual(results.map(x=>x.http).sort(),[200,409]);const changed=results.find(x=>x.http===200).plan;
  await call('/'+p.id,{method:'PATCH',body:update,status:409});await call('/'+p.id,{method:'PATCH',body:{...update,revision:changed.revision,client:'d'},status:400});
  const history=await call('/'+p.id+'/history');assert.equal(history.versions.length,2);assert.equal(history.versions[1].snapshot.amount_minor,100);
  assert.equal(history.versions[0].reason,'Synthetic correction');assert.equal(history.versions[0].snapshot.amount_minor,changed.amount_minor);
  await call('/'+p.id+'/history',{u:peer,status:404});
  const archived=(await call('/'+p.id+'/archive',{method:'POST',body:{revision:changed.revision,reason:'Synthetic archive',confirm:true}})).plan;assert(archived.archived_at);
  await call('/'+p.id,{method:'PATCH',body:{...update,revision:archived.revision},status:409});await call('/'+p.id+'/archive',{method:'POST',body:{revision:archived.revision,reason:'Already archived',confirm:true},status:409});
  report=await call('?client=c&period=2025-12');assert.equal(report.plans.length,2);assert.equal(report.totals.length,1);assert.equal(report.totals[0].currency,'EUR');
  const hist=await call('/'+p.id+'/history');assert.equal(hist.versions.length,3);assert(hist.versions[0].snapshot.archived_at);
  await assert.rejects(()=>DB.prepare('UPDATE deferred_schedule_versions SET reason=? WHERE schedule_id=?').bind('tampered',p.id).run());
  await assert.rejects(()=>DB.prepare('DELETE FROM deferred_schedules WHERE id=?').bind(p.id).run());
  const audit=(await DB.prepare('SELECT action,detail FROM audit ORDER BY rowid').all()).results;assert.deepEqual(audit.map(x=>x.action),['deferred.created','deferred.created','deferred.updated','deferred.archived']);assert(audit.every(x=>x.detail===''));
  // Native DB guard reserves the 50th snapshot for archive, even if all
  // correction slots have been consumed.
  for(let i=0;i<48;i++)await DB.prepare('UPDATE deferred_schedules SET revision=?,changed_by=?,reason=?,amount_minor=? WHERE id=?').bind(crypto.randomUUID(),'u','Synthetic revision',251+i,q.id).run();
  const current=await DB.prepare('SELECT revision FROM deferred_schedules WHERE id=?').bind(q.id).first();
  await call('/'+q.id,{method:'PATCH',body:{...update,reference:'F-2',direction:'revenue',currency:'EUR',revision:current.revision},status:409});
  await call('/'+q.id+'/archive',{method:'POST',body:{revision:current.revision,reason:'Final archive',confirm:true}});
  assert.equal((await call('/'+q.id+'/history')).versions.length,50);
  // Revoked owner session cannot make a write or audit despite a stale route identity.
  await DB.prepare('DELETE FROM sessions WHERE hash=?').bind('owner-token').run();
  await create({...base,client:'d',reference:'Revoked'},owner,409);
  assert.equal((await DB.prepare('SELECT count(*) n FROM deferred_schedules WHERE client_id=?').bind('d').first()).n,0);
 }finally{await mf.dispose()}
});
