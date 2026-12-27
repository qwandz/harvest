import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import worker from '../src/worker.js';import {workAccountInput} from '../src/work-accounts.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}




test('manual working account code normalization and optional user classification',()=>{
 const b=workAccountInput({name:' Synthetic label ',code:'  a1.2-b_3 ',classification:'expense',confirm:true});assert.deepEqual(b,{name:'Synthetic label',code:'A1.2-B_3',classification:'expense'});
 assert.equal(workAccountInput({name:'Other',code:'001',confirm:true}).classification,null);
 for(const invalid of [{name:'',code:'A',confirm:true},{name:'Test',code:'a b',confirm:true},{name:'Test',code:'ß',confirm:true},{name:'Test',code:'A'.repeat(33),confirm:true},{name:'Test',code:'-A',confirm:true},{name:'Test',code:100,confirm:true},{name:'Test',code:'A',classification:'fiscal',confirm:true},{name:'Test',code:'A',balance:0,confirm:true},{name:'Test',code:'A',confirm:false}])assert.throws(()=>workAccountInput(invalid));
});
test('private working accounts scope, explicit code duplicates, revision archive and 200 cap, no accounting effects',async()=>{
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
 const call=async(path,method='GET',data=null,status=200,who='a')=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };



 const base='/work-accounts',input={name:'Synthetic work label',code:'abc.01',classification:'expense',confirm:true};
 assert.equal((await call(base+'?client=c1')).accounts.length,0);
 const item=(await call(base,'POST',{...input,client:'c1'},201)).account;assert.equal(item.code,'ABC.01');assert.equal(item.classification,'expense');
 const missing=(await call(base,'POST',{name:'Synthetic work label',code:'001',client:'c1',confirm:true},201)).account;assert.equal(missing.classification,null);assert.equal(missing.code,'001');
 await call(base,'POST',{...input,name:'Different',code:'  ABC.01  ',client:'c1'},409);
 const foreign=(await call(base,'POST',{...input,client:'c3'},201,'d')).account;
 await call(base+'?client=c3','GET',null,404);await call(base+'?client=c1','GET',null,403,'b');await call(base+'?client=c1','GET',null,403,'c');await call(base+'?client=c1','GET',null,401,'');
 await call(base+'/'+foreign.id,'PATCH',{...input,revision:foreign.revision},404);
 assert.equal((await call(base+'?client=c2')).accounts.length,0);assert.equal((await call(base+'?client=c1')).accounts.length,2);
 const edited=(await call(base+'/'+item.id,'PATCH',{...input,name:'Changed',classification:null,revision:item.revision})).account;assert.equal(edited.classification,null);assert.notEqual(edited.revision,item.revision);
 await call(base+'/'+item.id,'PATCH',{...input,revision:item.revision},409);
 await call(base+'/'+item.id,'PATCH',{...input,revision:edited.revision,client:'c2'},400);
 const archived=(await call(base+'/'+item.id+'/archive','POST',{revision:edited.revision,confirm:true})).account;assert(archived.archived_at);await call(base+'/'+item.id,'PATCH',{...input,revision:archived.revision},409);
 await call(base,'POST',{...input,client:'c1'},409);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE target=? AND action LIKE 'work_account.%'").get(item.id).n,3);assert.equal(db.prepare('SELECT count(*) n FROM documents').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM exports').get().n,0);
 for(let i=2;i<200;i++)db.prepare('INSERT INTO work_accounts(id,workspace_id,client_id,created_by,name,code,revision) VALUES(?,?,?,?,?,?,?)').run(crypto.randomUUID(),'w','c1','owner','Synthetic '+i,'TEST'+i,crypto.randomUUID());
 assert.equal((await call(base+'?client=c1')).accounts.length,200);await call(base,'POST',{name:'201st',code:'201',client:'c1',confirm:true},409);
 assert.throws(()=>db.prepare("UPDATE work_accounts SET name='Altered',revision=? WHERE id=?").run(crypto.randomUUID(),item.id),/work_accounts_immutable/);
 }finally{db.close()}
});
