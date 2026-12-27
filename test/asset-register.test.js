import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {assetInput,deadlineStatus} from '../src/asset-register.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('assets: scoped private vehicle and equipment cards, exact value, deadline history and stale revisions',async()=>{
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
 const base='/work-assets',query=base+'?client=c1&asset=';
 const call=async(path,method='GET',data=null,status=200,who='a',orig=origin)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:orig,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };
 const vehicle={client:'c1',code:'TX-1',name:'Taxi demo',kind:'vehicle',acquired_date:'2020-01-01',declared_value:'1000,01',location:'Garage',plate:'TEST-1',reference:'Synthetic',confirm:true};
 await call(base+'/create','POST',{...vehicle,declared_value:'-1'},400);await call(base+'/create','POST',{...vehicle,acquired_date:'2099-01-01'},400);
 await call(base+'/create','POST',{...vehicle,client:'c3'},404);await call(base+'/create','POST',vehicle,403,'b');
 const a=(await call(base+'/create','POST',vehicle,201)).id;
 await call(base+'/create','POST',{...vehicle,code:'tx-1'},409);
 let st=await call(query+a);assert.equal(st.assets[0].declared_value,100001);
 let entry={client:'c1',asset:a,revision:st.assets[0].revision,kind:'itp',title:'ITP demo',due_date:'2020-01-02',confirm:true};
 const d=(await call(base+'/deadline','POST',entry,201)).id;await call(base+'/deadline','POST',entry,409);st=await call(query+a);assert.equal(st.assets[0].overdue,1);assert.equal(st.deadlines[0].planning,'overdue');
 await call(base+'/archive','POST',{client:'c1',asset:a,revision:st.assets[0].revision,confirm:true},409);
 await call(base+'/deadline','POST',{...entry,revision:st.assets[0].revision},409);
 await call(base+'/close','POST',{client:'c1',asset:a,revision:st.assets[0].revision,deadline:d,status:'done',outcome_date:'2020-01-03',outcome_note:'Verified synthetic',odometer:'12345',confirm:true},201);
 st=await call(query+a);assert.equal(st.deadlines[0].status,'done');assert.equal(st.deadlines[0].odometer,12345);assert.equal(st.assets[0].overdue,0);
 await call(base+'/deadline','POST',{...entry,revision:st.assets[0].revision,due_date:'2099-01-01'},201);st=await call(query+a);
 const next=st.deadlines.find(x=>x.status==='open');await call(base+'/close','POST',{client:'c1',asset:a,revision:st.assets[0].revision,deadline:next.id,status:'cancelled',outcome_date:'2020-01-03',outcome_note:'Corrected',odometer:'',confirm:true},201);
 st=await call(query+a);await call(base+'/archive','POST',{client:'c1',asset:a,revision:st.assets[0].revision,confirm:true},201);st=await call(query+a);assert.ok(st.assets[0].archived_at);assert.equal(st.deadlines.length,2);
 const e=(await call(base+'/create','POST',{...vehicle,code:'E-1',kind:'equipment',plate:''},201)).id;const equipment=(await call(query+e)).assets.find(x=>x.id===e);
 await call(base+'/deadline','POST',{...entry,asset:e,revision:equipment.revision},400);
 await call(base+'/deadline','POST',{...entry,asset:e,revision:equipment.revision,client:'c2'},404);
 await call(query,'GET',null,403,'b');await call(query,'GET',null,403,'c');await call(query,'GET',null,404,'d');
 assert.throws(()=>db.prepare("UPDATE asset_deadlines SET title='Changed' WHERE id=?").run(d),/asset_guard/);
 assert.throws(()=>db.prepare("DELETE FROM asset_deadlines WHERE id=?").run(d),/asset_immutable/);
 }finally{db.close()}
});
