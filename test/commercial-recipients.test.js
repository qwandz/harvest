import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import worker from '../src/worker.js';import {recipientInput} from '../src/commercial-recipients.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}



test('commercial recipient fields are manual, optional and normalized, with bounded display snapshot',()=>{
 const b=recipientInput({name:'  BUSINESS   Test ',reference:'AbC',confirm:true});assert.equal(b.name_key,'business test');assert.equal(b.reference_key,'abc');assert.equal(recipientInput({name:'Other',confirm:true}).reference,null);
 const long=recipientInput({name:'a'.repeat(120),reference:'b'.repeat(50),confirm:true});assert((long.name+' · '+long.reference).length<=180);
 for(const invalid of [{name:'',confirm:true},{name:'a'.repeat(121),confirm:true},{name:'Test',reference:'x'.repeat(51),confirm:true},{name:'Test',reference:1,confirm:true},{name:'Test',email:'x@example.invalid',confirm:true},{name:'Test',confirm:false}])assert.throws(()=>recipientInput(invalid));
});
test('private recipient directory scope, duplicates, independent draft snapshots, revision archive and 100 cap',async()=>{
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


 const base='/commercial-recipients',input={name:'Synthetic business',reference:'TEST-01',confirm:true};
 const item=(await call(base,'POST',{...input,client:'c1'},201)).recipient;assert.equal(item.reference,'TEST-01');
 const missing=(await call(base,'POST',{name:'Other test',client:'c1',confirm:true},201)).recipient;assert.equal(missing.reference,null);
 await call(base,'POST',{...input,name:'SYNTHETIC   BUSINESS',reference:'NEW',client:'c1'},409);
 await call(base,'POST',{...input,name:'Different',reference:'test-01',client:'c1'},409);
 const foreign=(await call(base,'POST',{...input,client:'c3'},201,'d')).recipient;
 await call(base+'?client=c3','GET',null,404);await call(base+'?client=c1','GET',null,403,'b');await call(base+'?client=c1','GET',null,403,'c');await call(base+'?client=c1','GET',null,401,'');
 await call(base+'/'+foreign.id,'PATCH',{...input,revision:foreign.revision},404);
 assert.equal((await call(base+'?client=c2')).recipients.length,0);assert.equal((await call(base+'?client=c1')).recipients.length,2);
 const snapshot=item.name+' · '+item.reference,draft=(await call('/commercial-drafts','POST',{title:'Synthetic draft',recipient:snapshot,client:'c1',lines:[{description:'Test',net:'12.34',tax:'0'}],confirm:true},201)).draft;
 const edited=(await call(base+'/'+item.id,'PATCH',{...input,name:'Changed',reference:'NEW-REF',revision:item.revision})).recipient;assert.equal(edited.reference,'NEW-REF');assert.notEqual(edited.revision,item.revision);
 await call(base+'/'+item.id,'PATCH',{...input,revision:item.revision},409);
 await call(base+'/'+item.id,'PATCH',{...input,revision:edited.revision,client:'c2'},400);
 const archived=(await call(base+'/'+item.id+'/archive','POST',{revision:edited.revision,confirm:true})).recipient;assert(archived.archived_at);await call(base+'/'+item.id,'PATCH',{...input,revision:archived.revision},409);
 await call(base,'POST',{...input,name:'Changed',reference:'OTHER',client:'c1'},409);
 const saved=(await call('/commercial-drafts?client=c1')).drafts.find(x=>x.id===draft.id);assert.equal(saved.recipient,snapshot);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE target=? AND action LIKE 'recipient.%'").get(item.id).n,3);assert.equal(db.prepare('SELECT count(*) n FROM documents').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM clients').get().n,3);
 for(let i=2;i<100;i++)db.prepare('INSERT INTO commercial_recipients(id,workspace_id,client_id,created_by,name,name_key,revision) VALUES(?,?,?,?,?,?,?)').run(crypto.randomUUID(),'w','c1','owner','Synthetic '+i,'synthetic '+i,crypto.randomUUID());
 assert.equal((await call(base+'?client=c1')).recipients.length,100);await call(base,'POST',{name:'101st',client:'c1',confirm:true},409);
 assert.throws(()=>db.prepare("UPDATE commercial_recipients SET name='Altered',revision=? WHERE id=?").run(crypto.randomUUID(),item.id),/commercial_recipients_immutable/);
 }finally{db.close()}
});
