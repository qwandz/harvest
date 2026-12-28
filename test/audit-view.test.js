import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {auditDefaultRange,AUDIT_PAGE} from '../src/audit-view.js';import {auditDescriptor} from '../src/audit-catalog.js';
const adapter=db=>({prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}}});
test('audit descriptions are allow-listed and default dates are explicit UTC',()=>{
 assert.deepEqual(auditDefaultRange(new Date('2026-12-31T23:55:00Z')),{from:'2026-12-02',to:'2026-12-31',category:'all',action:'all'});
 assert.equal(auditDescriptor('task.profile_archive').category,'workflow');assert.equal(auditDescriptor('fiscal.dossier_inspected').category,'documents');assert.equal(auditDescriptor('fiscal.dossier_validator_reported').category,'documents');assert.equal(auditDescriptor('some-secret-token').action,'other');assert.equal(auditDescriptor('__proto__').category,'other');
});
test('audit pages are private, stable despite concurrent additions, filtered, opaque and redact all raw payloads',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const origin='https://example.invalid',env={DB:adapter(db)},secret='DO-NOT-EXPOSE-AUDIT-SECRET',foreign='OTHER-TENANT-SECRET';
 try{
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 db.exec("INSERT INTO clients(id,workspace_id,name,cui) VALUES('c','w','synthetic','12345678'),('oc','other','synthetic','12345678')");
 for(const [id,w,client,role,char,name] of [['owner','w',null,'accountant','a','Owner'],['client','w','c','client','b',secret],['staff','w',null,'client','c',secret],['foreign-owner','other',null,'accountant','d',foreign]]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',name,id+'-test',role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');
  db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 const secondHash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('e'.repeat(64)))).toString('hex');
 db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(secondHash,'owner',Math.floor(Date.now()/1000)+3600);
 db.exec("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic'); INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c')");
 const add=(workspace,user,action,stamp='2026-12-20 10:30:00')=>db.prepare('INSERT INTO audit(id,workspace_id,user_id,action,target,detail,created_at) VALUES(?,?,?,?,?,?,?)').run(crypto.randomUUID(),workspace,user,action,secret,secret+' 192.0.2.99',stamp);
 const expected=[];
 for(let i=0;i<57;i++){const action=i%3===0?'document.received':i%3===1?'task.updated':'bank.imported';add('w',i%3===0?'client':i%3===1?'owner':'staff',action);expected.unshift(action);}
 add('w','owner','document.approved','2026-12-01 00:00:00');expected.push('document.approved');
 add('w','foreign-owner',secret,'2026-12-31 23:59:59');expected.unshift('other'); // corrupt legacy actor reference
 add('w','owner','account.mfa_enabled','2027-01-01 00:00:00');add('w','owner','task.created','2026-11-30 23:59:59');
 add('other','foreign-owner',foreign,'2026-12-20 10:30:00');
 add('w','owner','document.received','2026-12-20 10:30:00 '+secret); // invalid timestamp never returned
 const filters={from:'2026-12-01',to:'2026-12-31',category:'all',action:'all'};
 const call=async(patch={},who='a',status=200,method='GET')=>{
  const q=new URLSearchParams({...filters,...patch});const r=await worker.fetch(new Request(origin+'/api/audit?'+q,{method,headers:{Origin:origin,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{})}}),env);
  assert.equal(r.status,status,r.status===status?'':await r.clone().text());return r.json();
 };
 const first=await call();assert.equal(first.events.length,AUDIT_PAGE);assert(first.next&&first.cursor);assert.equal(first.timezone,'UTC');assert.deepEqual(first.events.map(x=>x.action),expected.slice(0,AUDIT_PAGE));
 assert.deepEqual(Object.keys(first.events[0]).sort(),['action','actor','actor_ref','category','created_at','label']);
 assert.equal(first.events[0].actor,'unknown');assert.equal(first.events[0].actor_ref,null);
 assert(first.events.some(x=>x.actor==='client'&&/^[a-f0-9]{12}$/.test(x.actor_ref)));assert(first.events.some(x=>x.actor==='collaborator'));assert(first.events.some(x=>x.actor==='self'&&x.actor_ref===null));
 const inspect=JSON.stringify(first);for(const raw of [secret,foreign,'192.0.2.99','client@example.invalid','foreign-owner','workspace_id','user_id','target','detail','password_hash'])assert(!inspect.includes(raw),raw);
 // New entries with same or earlier timestamp cannot shift the snapshot.
 add('w','owner','report.published','2026-12-05 10:00:00');add('w','owner','report.revoked','2026-12-20 10:30:00');
 const second=await call({cursor:first.next});assert.deepEqual(second.events.map(x=>x.action),expected.slice(AUDIT_PAGE));assert.equal(second.next,null);
 const repeated=await call({cursor:first.cursor});assert.deepEqual(repeated.events,first.events);
 const fresh=await call();assert(fresh.events.some(e=>e.action==='report.revoked'));
 const docs=await call({category:'documents',action:'document.received'});assert.equal(docs.events.length,19);assert(docs.events.every(e=>e.actor==='client'));
 assert.equal(new Set(docs.events.map(e=>e.actor_ref)).size,1);
 const unknown=await call({category:'other'});assert.equal(unknown.events.length,1);assert.equal(unknown.events[0].action,'other');
 const single=await call({from:'2026-12-31',to:'2026-12-31'});assert.equal(single.events.length,1);
 await call({category:'documents',action:'bank.imported'},'a',400);await call({action:secret},'a',400);await call({from:'2026-09-01'},'a',400);await call({to:'2026-02-30'},'a',400);await call({unexpected:'1'},'a',400);
 await call({cursor:first.next,category:'documents'},'a',400);await call({cursor:(first.next[0]==='A'?'B':'A')+first.next.slice(1)},'a',400);await call({cursor:first.next},'e',400);await call({cursor:first.next},'d',400);
 const outside=await call({},'d');assert.equal(outside.events.length,1);assert.equal(outside.events[0].action,'other');assert(!JSON.stringify(outside).includes(foreign));
 await call({},'b',403);await call({},'c',403);await call({},'',401);await call({},'a',405,'POST');
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE workspace_id='w'").get().n,64);
 }finally{db.close()}
});
