import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import worker from '../src/worker.js';import {contractInput} from '../src/commercial-contracts.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}




test('manual contract dates and template intent are explicit and strictly validated',()=>{
 const b={title:'Synthetic',counterparty:'Synthetic business',reference:'  ABC  ',cadence:'monthly',start_date:'2026-01-01',end_date:'2026-12-31',next_date:'2026-12-27',template_mode:'none',confirm:true};
 const v=contractInput(b);assert.equal(v.reference_key,'abc');assert.equal(v.next_date,'2026-12-27');
 for(const invalid of [{...b,end_date:'2025-12-31'},{...b,next_date:'2027-01-01'},{...b,next_date:'2026-02-30'},{...b,cadence:'automatic'},{...b,template_mode:'keep'},{...b,template_mode:'replace'},{...b,draft_id:crypto.randomUUID()},{...b,confirm:false}])assert.throws(()=>contractInput(invalid));
 assert.equal(contractInput({...b,template_mode:'keep'},true).mode,'keep');
});
test('contracts are private, date planning manual, snapshots immutable from source edits, atomic stale source and caps',async()=>{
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



 const base='/commercial-contracts',dInput={title:'Synthetic estimate',recipient:'Synthetic customer',lines:[{description:'Synthetic service',net:'0.10',tax:'0.02'},{description:'Other',net:'0.20',tax:'0'}],confirm:true};
 const d=(await call('/commercial-drafts','POST',{...dInput,client:'c1'},201)).draft,other=(await call('/commercial-drafts','POST',{...dInput,client:'c2'},201)).draft,foreign=(await call('/commercial-drafts','POST',{...dInput,client:'c3'},201,'d')).draft;
 const input={title:'Synthetic contract',counterparty:'Synthetic business',reference:'C-01',start_date:'2000-01-01',end_date:'2099-12-31',next_date:'2001-01-01',cadence:'monthly',template_mode:'replace',draft_id:d.id,draft_revision:d.revision,confirm:true};
 const item=(await call(base,'POST',{...input,client:'c1'},201)).contract;assert.equal(item.planning,'overdue');assert.deepEqual(item.template.lines,d.lines);assert.equal(item.template.title,d.title);
 const noTemplate=(await call(base,'POST',{title:'No template',counterparty:'Synthetic',cadence:'manual',template_mode:'none',client:'c1',confirm:true},201)).contract;assert.equal(noTemplate.planning,'unset');assert.equal(noTemplate.template,null);
 await call(base,'POST',{...input,reference:'  c-01  ',client:'c1'},409);
 await call(base,'POST',{...input,reference:'C-02',client:'c1',draft_id:other.id,draft_revision:other.revision},409);await call(base,'POST',{...input,reference:'C-02',client:'c1',draft_id:foreign.id,draft_revision:foreign.revision},409);
 await call(base+'?client=c3','GET',null,404);await call(base+'?client=c1','GET',null,403,'b');await call(base+'?client=c1','GET',null,403,'c');await call(base+'?client=c1','GET',null,401,'');await call(base+'/'+item.id,'PATCH',{...input,revision:item.revision},404,'d');
 const newSource=(await call('/commercial-drafts/'+d.id,'PATCH',{...dInput,title:'Changed source',revision:d.revision})).draft;
 const kept=(await call(base+'/'+item.id,'PATCH',{title:'Edited contract',counterparty:'Synthetic business',reference:'C-01',start_date:'2000-01-01',end_date:'2099-12-31',next_date:'2099-01-01',cadence:'quarterly',template_mode:'keep',revision:item.revision,confirm:true})).contract;assert.deepEqual(kept.template,item.template);assert.equal(kept.planning,'future');
 await call(base+'/'+item.id,'PATCH',{...input,revision:item.revision},409);
 await call(base+'/'+item.id,'PATCH',{...input,revision:kept.revision},409); // stale source revision
 const replaced=(await call(base+'/'+item.id,'PATCH',{...input,draft_revision:newSource.revision,revision:kept.revision})).contract;assert.equal(replaced.template.title,'Changed source');
 // Race after source read but before contract insert. Trigger rechecks source scope/revision.
 const batch=env.DB.batch.bind(env.DB);let raced=false;
 env.DB.batch=async stmts=>{if(!raced){raced=true;db.prepare('UPDATE commercial_drafts SET title=?,revision=? WHERE id=?').run('Race changed',crypto.randomUUID(),newSource.id);}return batch(stmts)};
 await call(base,'POST',{...input,reference:'RACE',client:'c1',draft_revision:newSource.revision},409);env.DB.batch=batch;
 assert.equal(db.prepare('SELECT count(*) n FROM commercial_contracts').get().n,2);
 const current=(await call('/commercial-drafts?client=c1')).drafts.find(x=>x.id===d.id);await call('/commercial-drafts/'+d.id+'/archive','POST',{revision:current.revision,confirm:true});
 const retained=(await call(base+'?client=c1')).contracts.find(x=>x.id===item.id);assert.deepEqual(retained.template,replaced.template);
 // Copying snapshot is an ordinary independently confirmed draft create, never automatic.
 const copied=(await call('/commercial-drafts','POST',{client:'c1',title:retained.template.title,recipient:retained.template.recipient,lines:retained.template.lines.map(l=>({description:l.description,net:(l.net/100).toFixed(2),tax:(l.tax/100).toFixed(2)})),confirm:true},201)).draft;assert.deepEqual(copied.totals,{net:30,tax:2,gross:32});assert.notEqual(copied.id,d.id);
 const archived=(await call(base+'/'+item.id+'/archive','POST',{revision:retained.revision,confirm:true})).contract;assert(archived.archived_at);assert.equal(archived.planning,'archived');assert.deepEqual(archived.template,retained.template);
 await call(base+'/'+item.id,'PATCH',{...input,revision:archived.revision},409);await call(base,'POST',{title:'Repeat',counterparty:'Synthetic',reference:'C-01',cadence:'manual',template_mode:'none',client:'c1',confirm:true},409);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE target=? AND action LIKE 'contract.%'").get(item.id).n,4);
 assert.equal(db.prepare('SELECT count(*) n FROM documents').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM exports').get().n,0);
 for(let i=2;i<50;i++)db.prepare("INSERT INTO commercial_contracts(id,workspace_id,client_id,created_by,title,counterparty,cadence,revision) VALUES(?,?,?,?,?,?,'manual',?)").run(crypto.randomUUID(),'w','c1','owner','Synthetic '+i,'Synthetic',crypto.randomUUID());
 assert.equal((await call(base+'?client=c1')).contracts.length,50);await call(base,'POST',{title:'51st',counterparty:'Synthetic',cadence:'manual',template_mode:'none',client:'c1',confirm:true},409);
 assert.throws(()=>db.prepare("UPDATE commercial_contracts SET title='Altered',revision=? WHERE id=?").run(crypto.randomUUID(),item.id),/commercial_contract_immutable/);
 }finally{db.close()}
});
