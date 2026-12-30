import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {claimTransfer,finishTransfer,interruptTransfer} from '../src/saga-transfer.js';

function setup(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(`CREATE TABLE workspaces(id PRIMARY KEY); CREATE TABLE users(id PRIMARY KEY);
 CREATE TABLE exports(id PRIMARY KEY,workspace_id,saga_state,saga_sent_at);
 CREATE TABLE audit(id PRIMARY KEY,workspace_id,user_id,action,target,detail);
 CREATE TABLE saga_connections(workspace_id PRIMARY KEY,encrypted,state,updated_at);
 CREATE TABLE export_evidence_reviews(export_id);
 INSERT INTO workspaces VALUES('w'); INSERT INTO users VALUES('u');
 INSERT INTO exports VALUES('a','w','not_sent',NULL),('b','w','not_sent',NULL);
 INSERT INTO saga_connections VALUES('w','key','ready',NULL);`);
 db.exec(readFileSync(new URL('../migrations/0113_import_followup.sql',import.meta.url),'utf8'));
 db.batch=statements=>{db.exec('BEGIN');try{const rows=statements.map(f=>f());db.exec('COMMIT');return rows}catch(e){db.exec('ROLLBACK');throw e}};
 return {db,stmt:(sql,...args)=>()=>({meta:db.prepare(sql).run(...args)}),workspace:'w',user:'u',id:'a',encrypted:'key'};
}

test('interrupted submission retains its actor, cannot be resubmitted or falsely acknowledged by a late response',async t=>{
 const x=setup(t),{db}=x;
 assert(await claimTransfer(x));assert(!await claimTransfer({...x,id:'b'}));
 const now=db.prepare('SELECT updated_at FROM saga_connections').get().updated_at;
 assert(!await interruptTransfer(x,now,'early'));
 db.exec("UPDATE saga_connections SET updated_at='2020-01-01 10:00:00'");
 assert(!await interruptTransfer(x,now,'stale'));
 assert(await interruptTransfer(x,'2020-01-01 10:00:00','stop'));
 db.exec("UPDATE saga_connections SET state='ready'");
 assert(!await claimTransfer(x));assert(await claimTransfer({...x,id:'b'}));
 assert(!await finishTransfer(x,'old-response',{httpStatus:200,state:'queued'},'late'));
 assert.equal(db.prepare("SELECT saga_state FROM exports WHERE id='a'").get().saga_state,'unknown');
 assert.equal(db.prepare('SELECT state FROM saga_connections').get().state,'sending');
 assert.equal(db.prepare("SELECT actor FROM saga_import_attempts WHERE export_id='a'").get().actor,'u');
 assert.deepEqual(db.prepare('SELECT * FROM audit').all().map(x=>[x.action,x.target]),[['saga.unknown','a']]);
});

test('manual evidence, throttling and refused credentials guard later submissions',async t=>{
 const x=setup(t),{db}=x;
 db.exec("INSERT INTO export_evidence_reviews VALUES('a')");
 assert(!await claimTransfer(x));db.exec("DELETE FROM export_evidence_reviews");
 assert(await claimTransfer(x));
 assert(await finishTransfer(x,'key',{state:'rejected',httpStatus:429,retryAfter:75},'slow'));
 const b={...x,id:'b'};assert(!await claimTransfer(b));
 db.exec('UPDATE saga_import_attempts SET retry_at=unixepoch()-1');
 assert(!await claimTransfer(x));assert(await claimTransfer(b));
 assert(await finishTransfer(b,'key',{state:'rejected',httpStatus:401,reauthorize:true},'auth'));
 assert.equal(db.prepare('SELECT state FROM saga_connections').get().state,'reauthorize');
 assert.deepEqual(db.prepare('SELECT http_status FROM saga_import_attempts ORDER BY export_id').all().map(r=>r.http_status),[429,401]);
});
