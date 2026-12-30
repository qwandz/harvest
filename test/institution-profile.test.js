import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {services,splitInstitutions,handleInstitutionProfile} from '../src/institution-profile.js';
import {institutionSummary} from '../src/institution-profile-ui.js';

test('institution applicability starts unknown, roles and guides are available for every choice',()=>{
 assert.equal(splitInstitutions([]).review.length,8);
 for(const id of services)assert(Object.values(institutionSummary(id)).every(Boolean));
 const g=splitInstitutions([{service:'intrastat',state:'excluded'},{service:'onrc',state:'confirmed'}]);
 assert.deepEqual(g.confirmed,['onrc']);assert.deepEqual(g.excluded,['intrastat']);assert.equal(g.review.length,6);
});
test('company decisions never grant provider access or cross CUI and stale revisions are refused',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(`CREATE TABLE workspaces(id PRIMARY KEY);CREATE TABLE clients(id PRIMARY KEY,workspace_id,cui);
 CREATE TABLE users(id PRIMARY KEY,workspace_id,role);CREATE TABLE team_members(user_id);
 CREATE TABLE sessions(hash,user_id,expires);CREATE TABLE audit(id,workspace_id,user_id,action,target,detail);
 INSERT INTO workspaces VALUES('w');INSERT INTO users VALUES('u','w','accountant');INSERT INTO sessions VALUES('h','u',2);
 INSERT INTO clients VALUES('a','w','123'),('b','w','456');`);
 db.exec(readFileSync(new URL('../migrations/0121_institution_profiles.sql',import.meta.url),'utf8'));
 db.batch=ops=>ops.map(f=>f());
 const h={accountant:()=>{},checkClient:(_,u,id)=>db.prepare('SELECT * FROM clients WHERE id=?').get(id),ok:(x,m)=>{if(!x)throw Error(m)},err:(_,m)=>Error(m),tokenFrom:()=>'h',sha:x=>x,uuid:()=>crypto.randomUUID(),now:()=>1,sql:(_,sql,...args)=>()=>({meta:db.prepare(sql).run(...args)}),all:(_,sql,...args)=>db.prepare(sql).all(...args),json:x=>x};
 const run=(body,client='a')=>handleInstitutionProfile(new Request('https://example.invalid/api/institution-profile?client='+client,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),{DB:db},{workspace_id:'w',id:'u'},h);
 const b={client:'a',cui:'123',service:'afm',state:'confirmed',confirm:true,revision:0};
 await run(b);await assert.rejects(run(b));await assert.rejects(run({...b,client:'b'}));
 assert.equal((await run(null,'b')).items.length,0);
 await run({...b,state:'excluded',revision:1});
 assert.equal((await run()).items[0].state,'excluded');
 db.exec("UPDATE clients SET cui='789' WHERE id='a'");
 assert.equal((await run()).items.length,0);
 assert.equal(db.prepare('SELECT count(*) n FROM audit').get().n,2);
});
