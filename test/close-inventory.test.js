import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync,readFileSync} from 'node:fs';
import {closeInventory} from '../src/close-inventory.js';
test('month seal captures originals atomically and detects changes with scoped export counts',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
 db.exec(`INSERT INTO workspaces(id,name) VALUES('w','Synthetic');
 INSERT INTO users(id,workspace_id,email,name,username,role,password_hash) VALUES('u','w','a@example.invalid','Operator','owner-firm','accountant','unused');
 INSERT INTO clients(id,workspace_id,name,cui) VALUES('a','w','Test A','12345678'),('b','w','Test B','23456789');`);
 const doc=(id,c='a')=>db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,intake_period) VALUES(?,'w',?,'u','upload','other','Original','application/pdf',?,?,'2026-01')").run(id,c,'w/'+c+'/'+id,(id==='m'?'f':id==='new'?'d':'a').repeat(64));
 doc('d');doc('m');doc('b','b');
 db.prepare("INSERT INTO work_month_seals(id,workspace_id,client_id,period,version,state,source_hash,snapshot,report,reason,actor) VALUES('seal','w','a','2026-01',1,'sealed',?,'[]','{}','reviewed','u')").run('a'.repeat(64));
 const h={first:(d,q,...a)=>d.prepare(q).get(...a),all:(d,q,...a)=>d.prepare(q).all(...a)};
 const load=(c='a')=>closeInventory(db,h,['w',c],'2026-01',1);
 assert.equal((await load()).total,0);assert.equal(await load('b'),null);
 doc('new');
 assert.equal((await load()).total,1);
 assert.throws(()=>db.exec("UPDATE documents SET intake_period='2026-02' WHERE id='m'"),/document_month_protected/);
 db.exec(`INSERT INTO work_month_seals(id,workspace_id,client_id,period,version,state,source_hash,snapshot,report,reason,actor)
 SELECT 'second',workspace_id,client_id,period,2,'reopened',source_hash,snapshot,report,'late arrival','u' FROM work_month_seals;
 UPDATE documents SET status='approved' WHERE id='d';
 INSERT INTO exports(id,workspace_id,client_id,user_id,document_ids,object_key) VALUES('e','w','a','u','["d","m"]','test');`);
 const r=await load();assert.equal(r.approved_by,'Operator');assert.equal(r.originals,2);assert.equal(r.exports[0].amount,1);
 assert.deepEqual(r.changes.map(x=>x.reason),['added','changed']);
 assert.throws(()=>db.exec('DELETE FROM close_originals'),/immutable/);
});
