import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {handleDocumentLifecycle} from '../src/document-lifecycle.js';

test('month reassignment keeps original evidence and blocks stale, approved, closed and unconfirmed changes',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 const dir=new URL('../migrations/',import.meta.url);
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL(f,dir),'utf8'));
 const sha=v=>createHash('sha256').update(v).digest('hex'),id=randomUUID(),bytes=new Uint8Array([1,2,3]);
 db.exec(`INSERT INTO workspaces(id,name) VALUES('w','Cabinet');
 INSERT INTO users(id,workspace_id,email,name,role,password_hash) VALUES('u','w','test@example.invalid','Test','accountant','x');
 INSERT INTO clients(id,workspace_id,name,cui) VALUES('a','w','Firma','123');
 INSERT INTO sessions(hash,user_id,expires) VALUES('${sha('test')}','u',9999999999);
 INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,created_at)
 VALUES('${id}','w','a','u','upload','invoice','scan.png','image/png','w/a/${id}','${sha(bytes)}','review','{"date":"2026-12-31"}','2027-01-02 09:00:00');`);
 const h={sha,tokenFrom:()=>'test',now:()=>1,accountant:()=>{},uuid:randomUUID,json:x=>x,err:(_,msg)=>Error(msg),ok:(v,msg)=>{if(!v)throw Error(msg)},
  first:(_,sql,...args)=>db.prepare(sql).get(...args),sql:(_,sql,...args)=>()=>({meta:db.prepare(sql).run(...args)})};
 const env={FILES:{get:key=>{assert.equal(key,'w/a/'+id);return new Response(bytes)}},DB:{batch:ops=>ops.map(f=>f())}};
 const call=b=>handleDocumentLifecycle(new Request('https://example.invalid/api/document-lifecycle/'+id+'/month',b?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}:{}),env,{workspace_id:'w',id:'u'},h);
 const p=await call();assert.equal(p.work_period,'2026-12');
 const b={revision:p.revision,confirm:true,period:'2027-01',reason:'wrong_month'};
 await assert.rejects(call({...b,confirm:false}),/Confirmă/);
 await assert.rejects(call({...b,period:'2027-13'}),/Confirmă/);
 db.exec("INSERT INTO monthly_packets(workspace_id,client_id,period,status) VALUES('w','a','2027-01','submitted')");
 await assert.rejects(call(b),/protejat/);
 db.exec("DELETE FROM monthly_packets");
 bytes[0]=9;await assert.rejects(call(b),/Originalul/);bytes[0]=1;
 await call(b);await assert.rejects(call(b),/protejat/);
 assert.equal((await call()).work_period,'2027-01');
 const d=db.prepare('SELECT * FROM documents').get();
 assert.equal(d.sha256,sha(bytes));assert.equal(d.created_at,'2027-01-02 09:00:00');assert.equal(JSON.parse(d.data).date,'2026-12-31');
 const events=db.prepare("SELECT * FROM audit WHERE action='document.month_changed'").all();
 assert.equal(events.length,1);assert.equal(JSON.parse(events[0].detail).from,p.work_period);assert.equal(events[0].target,id);assert.equal(JSON.parse(events[0].detail).to,b.period);
 db.exec("UPDATE documents SET status='approved'");
 assert.throws(()=>db.exec("UPDATE documents SET intake_period='2027-02'"),/protected/);
});
