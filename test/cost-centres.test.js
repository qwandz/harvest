import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {costProjection} from '../src/cost-centres.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('cost centres: exact RON budgets, expenses, correction, duplicate reference, tenant isolation and stale revision',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const origin='https://example.invalid',env={DB:adapter(db)};
 try{
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','w','23456789'],['c3','other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic '+id,cui);
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w','c1','client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 db.exec("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic'); INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c1')");
 const base='/cost-centres',query=base+'?client=c1&period=2020-01&centre=';
 const call=async(path,method='GET',data=null,status=200,who='a',orig=origin)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:orig,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };
 assert.equal((await call(query)).centres.length,0);
 const centre=(await call(base+'/create','POST',{client:'c1',name:'Synthetic operations',confirm:true},201)).id;
 await call(base+'/create','POST',{client:'c1',name:' synthetic operations ',confirm:true},409);
 await call(base+'/create','POST',{client:'c3',name:'Other tenant',confirm:true},404);
 const queryCentre=query+centre,args={client:'c1',centre,period:'2020-01',confirm:true};
 await call(base+'/budget','POST',{...args,budget:'-1'},400);
 await call(base+'/budget','POST',{...args,budget:'1.00'},201);
 await call(base+'/budget','POST',{...args,budget:'1.00'},409);
 let st=await call(queryCentre);
 await call(base+'/edit-budget','POST',{...args,revision:st.detail.revision,budget:'0.03'},201);
 st=await call(queryCentre);
 const entry={...args,revision:st.detail.revision,entry_date:'2020-01-07',amount:'0.04',description:'Synthetic cost',reference:'ABC'};
 const first=(await call(base+'/expense','POST',entry,201)).id;
 await call(base+'/expense','POST',entry,409);st=await call(queryCentre);
 assert.equal(st.detail.spent,4);assert.equal(st.detail.remaining,-1);
 assert.equal(st.centres[0].spent,4);
 await call(base+'/expense','POST',{...entry,revision:st.detail.revision,reference:' abc '},409);
 await call(base+'/expense','POST',{...entry,revision:st.detail.revision,entry_date:'2020-02-01'},400);
 await call(base+'/edit-budget','POST',{...args,revision:st.detail.revision,budget:'10'},409);
 await call(base+'/reverse','POST',{...args,revision:st.detail.revision,entry:first,reason:'Synthetic correction'},201);st=await call(queryCentre);
 assert.equal(st.detail.spent,0);assert.equal(st.detail.remaining,3);assert.equal(st.detail.entries[0].state,'reversed');
 await call(base+'/reverse','POST',{...args,revision:st.detail.revision,entry:first,reason:'Duplicate'},409);
 await call(base+'/expense','POST',{...entry,revision:st.detail.revision,amount:'0.01'},201);st=await call(queryCentre);assert.equal(st.detail.spent,1);
 await call(base+'/budget','POST',{...args,client:'c2',budget:'1'},404);
 assert.equal((await call(base+'?client=c1&period=2020-02&centre='+centre)).detail,null);
 await call(query,'GET',null,403,'b');await call(query,'GET',null,403,'c');await call(query,'GET',null,401,'');await call(query,'GET',null,404,'d');
 assert.throws(()=>db.prepare("UPDATE cost_entries SET amount=1 WHERE id=?").run(first),/cost_immutable/);
 assert.throws(()=>db.prepare("DELETE FROM cost_entries WHERE id=?").run(first),/cost_immutable/);
 assert.equal(db.prepare("SELECT count(*) n FROM documents").get().n,0);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action LIKE 'cost.%'").get().n,6);
 }finally{db.close()}
});
