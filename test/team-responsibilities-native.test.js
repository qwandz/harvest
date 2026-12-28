import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {handleTeamResponsibilities} from '../src/team-responsibilities.js';
import {handleTeam} from '../src/team.js';
const migration=name=>readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8');

function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE workspaces(id TEXT PRIMARY KEY);
 CREATE TABLE clients(id TEXT PRIMARY KEY,workspace_id TEXT REFERENCES workspaces(id),name TEXT,cui TEXT);
 CREATE TABLE users(id TEXT PRIMARY KEY,workspace_id TEXT REFERENCES workspaces(id),role TEXT,client_id TEXT,name TEXT);
 CREATE TABLE sessions(hash TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),expires INTEGER);
 CREATE TABLE audit(id TEXT PRIMARY KEY,workspace_id TEXT,user_id TEXT,action TEXT,target TEXT,detail TEXT);
 CREATE TABLE workflow_tasks(id TEXT PRIMARY KEY,workspace_id TEXT,client_id TEXT,period TEXT,title TEXT,due_date TEXT,status TEXT,kind TEXT);
 INSERT INTO workspaces VALUES('w'),('v');
 INSERT INTO clients VALUES('c','w','Synthetic One','123'),('c2','w','Synthetic Two','456'),('foreign','v','Synthetic Foreign','789');
 INSERT INTO users VALUES('owner','w','accountant',NULL,'Owner'),('a','w','client',NULL,'Staff A'),('b','w','client',NULL,'Staff B'),('z','v','client',NULL,'Foreign Staff'),('other','v','accountant',NULL,'Other Owner');
 INSERT INTO sessions VALUES('owner-cookie','owner',999999),('other-cookie','other',999999);
 INSERT INTO workflow_tasks VALUES('t','w','c','2026-12','Synthetic task','2026-12-31','open','other'),('closed','w','c','2026-12','Synthetic closed',NULL,'done','other'),('f','v','foreign','2026-12','Foreign task',NULL,'open','other');
 `);
 db.exec(migration('0018_team.sql'));
 db.exec(migration('0062_team_responsibilities.sql'));
 db.exec("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('a','w','r'),('b','w','r'),('z','v','r'); INSERT INTO team_grants VALUES('a','w','c'),('b','w','c'),('z','v','foreign')");
 const err=(status,message)=>Object.assign(Error(message),{status}),first=(env,sql,...args)=>db.prepare(sql).get(...args),h={
  err,ok:(yes,msg)=>{if(!yes)throw err(400,msg)},accountant:u=>{if(u.role!=='accountant')throw err(403,'role')},first,all:(env,sql,...args)=>db.prepare(sql).all(...args),
  sql:(env,sql,...args)=>({sql,args}),uuid:randomUUID,sha:async x=>x,tokenFrom:req=>req.headers.get('Cookie'),now:()=>100,limit:async()=>{},
  async checkClient(env,u,id){const c=first(env,'SELECT id FROM clients WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!c)throw err(404,'client');return c},
  json:(v,status=200)=>Response.json(v,{status})
 };
 const env={DB:{async batch(stmts){db.exec('BEGIN');try{const values=stmts.map(({sql,args})=>db.prepare(sql).run(...args));db.exec('COMMIT');return values}catch(e){db.exec('ROLLBACK');throw e}}}};
 const owner={id:'owner',workspace_id:'w',role:'accountant'},staff={id:'a',workspace_id:'w',role:'collaborator'},other={id:'other',workspace_id:'v',role:'accountant'};
 const call=async(path='',body=null,user=owner,expected=200)=>{
  const req=new Request('https://synthetic.invalid/api/team-responsibilities'+path,{method:body?'POST':'GET',headers:{Cookie:user?.id+'-cookie','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  let res;try{res=await handleTeamResponsibilities(req,env,user,h)}catch(e){assert.equal(e.status,expected,String(e.stack));return null}assert.equal(res.status,expected);return res.json();
 };
 return {db,env,h,owner,staff,other,call};
}
const firm=(over={})=>({mode:'firms',client_id:'c',target_id:'c',revision:null,primary_user_id:'a',backup_user_id:'b',confirm:true,...over});
const task=(over={})=>({mode:'tasks',client_id:'c',target_id:'t',revision:null,assignee_user_id:'a',confirm:true,...over});
test('firm primary and backup require existing grants, distinct active staff and revision',async()=>{
 const {db,call,staff,other}=fixture();try{
  await call('?mode=firms',null,staff,403);await call('?mode=firms',null,null,401);
  const list=await call('?mode=firms');assert.equal(list.rows.length,2);assert.equal(list.rows[0].primary_state,'unassigned');
  await call('',firm({backup_user_id:'a'}),undefined,400);
  await call('',firm({primary_user_id:'z'}),undefined,409);
  await call('',firm({client_id:'c2',target_id:'c2'}),undefined,409);
  await call('',firm(),other,404);
  const created=await call('',firm(),undefined,201);
  await call('',firm(),undefined,409);
  const active=(await call('?mode=firms&client=c')).rows[0];assert.equal(active.primary_state,'active');assert.equal(active.backup_state,'active');
  db.exec("DELETE FROM team_grants WHERE user_id='a' AND client_id='c'");
  let row=(await call('?mode=firms&client=c')).rows[0];assert.equal(row.primary_state,'unavailable');assert.equal(row.backup_state,'active');assert.equal(row.revision,created.revision);assert.deepEqual(row.candidates.map(x=>x.id),['b']);
  await call('',firm({revision:created.revision}),undefined,409);
  const updated=await call('',firm({revision:created.revision,primary_user_id:null}));
  await call('',firm({revision:created.revision,primary_user_id:null}),undefined,409);
  row=(await call('?mode=firms&client=c')).rows[0];assert.equal(row.primary_state,'unassigned');assert.equal(row.revision,updated.revision);
  assert.equal(db.prepare('SELECT count(*) n FROM audit').get().n,2);
  assert.equal(db.prepare("SELECT count(*) n FROM team_grants WHERE workspace_id='w'").get().n,1);
 }finally{db.close()}
});
test('assign real tasks only, show stale revoked assignments, staff receives own marker only',async()=>{
 const {db,call,env,h,staff}=fixture();try{
  await call('',task({target_id:'missing'}),undefined,404);await call('',task({target_id:'closed'}),undefined,409);
  await call('',task({assignee_user_id:'z'}),undefined,409);
  const created=await call('',task(),undefined,201);
  let row=(await call('?mode=tasks&client=c&period=2026-12')).rows.find(r=>r.id==='t');assert.equal(row.assignee_state,'active');
  assert.equal(db.prepare("SELECT status FROM workflow_tasks WHERE id='t'").get().status,'open');
  const ownItems=(await (await handleTeam(new Request('https://synthetic.invalid/api/staff/tasks?client=c'),env,staff,h)).json()).rows;
  assert.equal(Number(ownItems.find(r=>r.id==='t').assigned_to_me),1);assert.ok(ownItems.every(r=>!Object.hasOwn(r,'assignee_user_id')));
  await call('',task({revision:created.revision,assignee_user_id:'b'}));
  const staffResponse=await handleTeam(new Request('https://synthetic.invalid/api/staff/tasks?client=c'),env,staff,h);
  const items=(await staffResponse.json()).rows;assert.ok(items.every(r=>!Object.hasOwn(r,'assignee_user_id')));
  // With the staff-only enrichment the assigned-to-other boolean is false.
  assert.ok(items.every(r=>!r.assigned_to_me));
  db.exec("UPDATE team_members SET active=0 WHERE user_id='b'");
  row=(await call('?mode=tasks&client=c')).rows.find(r=>r.id==='t');assert.equal(row.assignee_state,'unavailable');
  await call('',task({revision:row.revision,assignee_user_id:null}));
  assert.equal((await call('?mode=tasks&client=c')).rows.find(r=>r.id==='t').assignee_state,'unassigned');
  assert.equal(db.prepare('SELECT count(*) n FROM workflow_tasks').get().n,3);
 }finally{db.close()}
});
test('keyset pages never misrepresent complete portfolio and session expiry rejects writes',async()=>{
 const {db,call}=fixture();try{
  const add=db.prepare("INSERT INTO clients VALUES(?,'w',?,'000')");
  for(let i=0;i<30;i++)add.run('test-'+String(i).padStart(2,'0'),'Synthetic '+i);
  const p=await call('?mode=firms');assert.equal(p.rows.length,25);assert.equal(p.next,p.rows.at(-1).id);
  const next=await call('?mode=firms&after='+p.next);assert.equal(next.rows.length,7);assert.equal(next.next,null);
  assert.equal(new Set([...p.rows,...next.rows].map(r=>r.id)).size,32);
  await call('?mode=firms&mode=tasks',null,undefined,400);
  db.exec("DELETE FROM sessions WHERE user_id='owner'");
  await call('',firm(),undefined,403);assert.equal(db.prepare('SELECT count(*) n FROM audit').get().n,0);
 }finally{db.close()}
});
