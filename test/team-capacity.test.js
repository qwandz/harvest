import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleTeamCapacity,workloadSummary,validHandover} from '../src/team-capacity.js';
import {teamCapacityHTML} from '../src/team-capacity-ui.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const err=(status,message)=>Object.assign(new Error(message),{status});
function adapter(db){return {async batch(ss){db.exec('BEGIN');try{const r=ss.map(s=>({meta:{changes:Number(db.prepare(s.sql).run(...s.args).changes)}}));db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}}}
test('capacity distinguishes zero, unknown and insufficient known workload',()=>{
 assert.deepEqual(workloadSummary(null,1,0,0),{available_minutes:null,task_count:1,estimated_count:0,unestimated_count:1,planned_minutes:0,remaining_minutes:null,overloaded:null});
 assert.equal(workloadSummary(0,1,1,0).remaining_minutes,0);
 assert.equal(workloadSummary(10,2,1,20).overloaded,true);
 assert.equal(workloadSummary(10,1,0,0).remaining_minutes,null);
 assert.equal(validHandover({source_user_id:id(1),target_user_id:id(2),absence_start:'2026-02-30',absence_end:'2026-03-01',client_ids:[id(3)],note:'Test'}),false);
});
test('owner-only explicit monthly planning, scoped grant, assignment CAS and immutable handover review',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(`
 CREATE TABLE users(id TEXT PRIMARY KEY,workspace_id TEXT,role TEXT,name TEXT);
 CREATE TABLE team_members(user_id TEXT,workspace_id TEXT,active INTEGER);
 CREATE TABLE team_grants(user_id TEXT,workspace_id TEXT,client_id TEXT);
 CREATE TABLE clients(id TEXT PRIMARY KEY,workspace_id TEXT,name TEXT);
 CREATE TABLE workflow_tasks(id TEXT PRIMARY KEY,workspace_id TEXT,client_id TEXT,period TEXT,title TEXT,status TEXT);
 CREATE TABLE task_responsibilities(workspace_id TEXT,client_id TEXT,task_id TEXT PRIMARY KEY,assignee_user_id TEXT,revision TEXT);
 CREATE TABLE sessions(hash TEXT,user_id TEXT,expires INTEGER);
 CREATE TABLE audit(id TEXT,workspace_id TEXT,user_id TEXT,action TEXT,target TEXT,detail TEXT);
 `);
 db.exec(readFileSync(new URL('../migrations/0063_team_capacity.sql',import.meta.url),'utf8'));
 const ws=id(1),other=id(2),owner=id(3),a=id(4),b=id(5),c=id(6),d=id(7),task=id(8),unestimated=id(9),assignment=id(10),foreign=id(11);
 const run=(q,...args)=>db.prepare(q).run(...args),first=(q,...args)=>db.prepare(q).get(...args),all=(q,...args)=>db.prepare(q).all(...args);
 for(const [i,w,role] of [[owner,ws,'accountant'],[a,ws,'client'],[b,ws,'client'],[foreign,other,'accountant']])run('INSERT INTO users VALUES(?,?,?,?)',i,w,role,'Synthetic '+i);
 for(const i of [a,b])run('INSERT INTO team_members VALUES(?,?,1)',i,ws);
 for(const [i,w] of [[c,ws],[d,other]])run('INSERT INTO clients VALUES(?,?,?)',i,w,'Synthetic <client>');
 for(const i of [a,b])run('INSERT INTO team_grants VALUES(?,?,?)',i,ws,c);
 for(const i of [task,unestimated]){run('INSERT INTO workflow_tasks VALUES(?,?,?,?,?,?)',i,ws,c,'2026-12','Synthetic <task>','open');run('INSERT INTO task_responsibilities VALUES(?,?,?,?,?)',ws,c,i,a,assignment)}
 run('INSERT INTO sessions VALUES(?,?,100)', 'session',owner);
 const h={err,accountant:u=>{if(u.role!=='accountant')throw err(403,'owner')},ok:(v,m)=>{if(!v)throw err(400,m)},first:async(e,q,...args)=>first(q,...args)??null,all:async(e,q,...args)=>all(q,...args),sql:(e,sql,...args)=>({sql,args}),json:(v,status=200)=>Response.json(v,{status}),uuid:()=>crypto.randomUUID(),now:()=>1,sha:async()=> 'session',tokenFrom:()=> 'session',limit:async()=>{}};
 const env={DB:adapter(db)},user={id:owner,workspace_id:ws,role:'accountant'};
 async function call(path,data,status=200,u=user){
  try{const r=await handleTeamCapacity(new Request('https://example.invalid/api/team-capacity'+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env,u,h);assert.equal(r.status,status);return await r.json()}catch(e){if(!e.status)throw e;assert.equal(e.status,status,e.message)}
 }
 const query='?member='+a+'&period=2026-12';
 assert.equal((await call(query)).summary.available_minutes,null);
 await call(query,null,403,{...user,role:'collaborator'});
 await call(query,null,404,{id:foreign,workspace_id:other,role:'accountant'});
 const av={member:a,period:'2026-12',available_minutes:0,revision:null,confirm:true};
 const created=await call('/availability',av,201);
 await call('/availability',av,409);
 assert.equal((await call(query)).summary.available_minutes,0);
 const est={task_id:task,member:a,period:'2026-12',minutes:30,assignment_revision:assignment,revision:null,confirm:true};
 const planned=await call('/estimates',est,201);
 await call('/estimates',est,409);
 const summary=(await call(query)).summary;assert.equal(summary.planned_minutes,30);assert.equal(summary.remaining_minutes,null);assert.equal(summary.overloaded,true);
 await call('/estimates',{...est,task_id:unestimated,minutes:0},201);
 assert.equal((await call(query)).summary.remaining_minutes,-30);
 run('UPDATE task_responsibilities SET revision=? WHERE task_id=?',id(12),task);
 assert.equal((await call(query)).summary.unestimated_count,1);
 await call('/estimates',{...est,revision:planned.revision},404);
 await call('/estimates',{...est,assignment_revision:id(12)},201);
 const before=all('SELECT * FROM team_grants'),assigned=all('SELECT * FROM task_responsibilities');
 const hand={source_user_id:a,target_user_id:b,absence_start:'2026-12-03',absence_end:'2026-12-06',client_ids:[c],note:'Synthetic private handover',confirm:true};
 await call('/handovers',{...hand,client_ids:[d]},409);
 await call('/handovers',hand,201);
 const r=(await call('/handovers')).rows[0],review={state:'approved',review_note:'Reviewed privately',revision:r.revision,confirm:true};
 await call('/handovers/'+r.id+'/review',review,200);
 await call('/handovers/'+r.id+'/review',review,409);
 assert.equal((await call('/handovers/'+r.id+'/history')).versions.length,2);
 assert.deepEqual(all('SELECT * FROM team_grants'),before);
 assert.deepEqual(all('SELECT * FROM task_responsibilities'),assigned);
 assert.throws(()=>run('DELETE FROM team_handover_history WHERE request_id=?',r.id),/immutable/);
 await call('/handovers',hand,201);const second=(await call('/handovers')).rows.find(x=>x.state==='pending');
 run('DELETE FROM team_grants WHERE user_id=? AND client_id=?',b,c);
 await call('/handovers/'+second.id+'/review',{...review,revision:second.revision},409);
 await call('/handovers/'+second.id+'/review',{...review,revision:second.revision,state:'rejected'},200);
 run('DELETE FROM sessions WHERE user_id=?',owner);
 await call('/availability',{...av,revision:created.revision,available_minutes:100},409);
 db.close();
});
test('Romanian UI uses escaped names and refuses to imply inferred capacity',()=>{
 const html=teamCapacityHTML({filters:{mode:'capacity',period:'2026-12',member:id(1)},members:[{id:id(1),name:'<img src=x>'}],data:{summary:workloadSummary(null,0,0,0),rows:[],next:null}});
 assert.ok(html.includes('&lt;img src=x&gt;'));assert.ok(!html.includes('<img src=x>'));assert.ok(html.includes('Nespecificat'));assert.ok(html.includes('Date incomplete'));
});
