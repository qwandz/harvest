import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import worker from '../src/worker.js';import {journalInput} from '../src/journal-drafts.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}





test('journal strictly positive exact debit and credit, balanced and bounded',()=>{
 const id=crypto.randomUUID(),revision=crypto.randomUUID(),line={account_id:id,account_revision:revision,side:'debit',amount:'0.10'},input={entry_date:'2026-12-27',description:'Synthetic',confirm:true,lines:[line,{...line,side:'credit',amount:'0,10'}]};
 assert.deepEqual(journalInput(input).totals,{debit:10,credit:10});
 for(const b of [{...input,entry_date:'2026-02-30'},{...input,lines:[line]},{...input,lines:Array(21).fill(line)},{...input,lines:[line,{...line,side:'credit',amount:'0.11'}]},{...input,lines:[{...line,amount:'0'},input.lines[1]]},{...input,lines:[{...line,amount:'1.001'},input.lines[1]]},{...input,lines:[{...line,code:'FAKE'},input.lines[1]]}])assert.throws(()=>journalInput(b));
});
test('private journal drafts balanced snapshots, tenant scope, stale and atomic account race, archive and cap',async()=>{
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




 const account=(client,code,who='a')=>call('/work-accounts','POST',{client,code,name:'Synthetic '+code,confirm:true},201,who);
 const a=(await account('c1','100')).account,b=(await account('c1','200')).account,other=(await account('c2','100')).account,foreign=(await account('c3','100','d')).account;
 const line=(x,side,amount='0.10')=>({account_id:x.id,account_revision:x.revision,side,amount});
 const base='/journal-drafts',input={entry_date:'2026-12-27',description:'Synthetic journal draft',lines:[line(a,'debit','0.10'),line(a,'debit','0.20'),line(b,'credit','0.30')],confirm:true};
 const draft=(await call(base,'POST',{...input,client:'c1'},201)).draft;assert.deepEqual(draft.totals,{debit:30,credit:30});assert.equal(draft.lines[0].code,'100');assert.equal(draft.lines[0].name,'Synthetic 100');
 await call(base,'POST',{...input,client:'c1',lines:[line(other,'debit'),line(b,'credit')]},409);await call(base,'POST',{...input,client:'c1',lines:[line(foreign,'debit'),line(b,'credit')]},409);
 await call(base+'?client=c3','GET',null,404);await call(base+'?client=c1','GET',null,403,'b');await call(base+'?client=c1','GET',null,403,'c');await call(base+'?client=c1','GET',null,401,'');
 await call(base+'/'+draft.id,'PATCH',{...input,revision:draft.revision},404,'d');
 assert.equal((await call(base+'?client=c2')).drafts.length,0);
 const edited=(await call(base+'/'+draft.id,'PATCH',{...input,description:'Edited',revision:draft.revision})).draft;assert.notEqual(edited.revision,draft.revision);
 await call(base+'/'+draft.id,'PATCH',{...input,revision:draft.revision},409);
 const changed=(await call('/work-accounts/'+a.id,'PATCH',{name:'Changed',code:'101',revision:a.revision,confirm:true})).account;
 const saved=(await call(base+'?client=c1')).drafts[0];assert.equal(saved.lines[0].name,'Synthetic 100');assert.equal(saved.lines[0].code,'100');
 await call(base+'/'+draft.id,'PATCH',{...input,revision:edited.revision},409);
 // Inject account change precisely before the transactional insert, after
 // the API read and preview-revision validation. DB trigger must refuse.
 const originalBatch=env.DB.batch.bind(env.DB);let raced=false;
 env.DB.batch=async stmts=>{if(!raced){raced=true;db.prepare('UPDATE work_accounts SET revision=?,name=? WHERE id=?').run(crypto.randomUUID(),'Race changed',changed.id);}return originalBatch(stmts)};
 await call(base,'POST',{...input,client:'c1',lines:[line(changed,'debit'),line(b,'credit')]},409);env.DB.batch=originalBatch;
 assert.equal(db.prepare('SELECT count(*) n FROM journal_drafts').get().n,1);assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='journal_draft.created'").get().n,1);
 const archived=(await call(base+'/'+draft.id+'/archive','POST',{revision:edited.revision,confirm:true})).draft;assert(archived.archived_at);assert.deepEqual(archived.lines,saved.lines);await call(base+'/'+draft.id,'PATCH',{...input,revision:archived.revision},409);
 const historyPath=base+'/'+draft.id+'/history',history=(await call(historyPath)).versions;
 assert.deepEqual(history.map(v=>v.event),['archived','edited','created']);assert.deepEqual(history.map(v=>v.version_no),[3,2,1]);assert.equal(history[2].description,'Synthetic journal draft');assert.equal(history[1].description,'Edited');assert.equal(history[2].lines[0].code,'100');assert.deepEqual(history[0].totals,{debit:30,credit:30});assert(!('account_id' in history[0].lines[0]));assert(!('revision' in history[0]));assert(!('user_id' in history[0]));
 await call(historyPath,'GET',null,403,'b');await call(historyPath,'GET',null,403,'c');await call(historyPath,'GET',null,404,'d');await call(historyPath,'GET',null,401,'');await call(historyPath,'POST',{},405);await call(historyPath+'?other=1','GET',null,400);
 assert.throws(()=>db.prepare("UPDATE journal_draft_versions SET description='Tamper' WHERE draft_id=?").run(draft.id),/journal_version_immutable/);
 assert.throws(()=>db.prepare("DELETE FROM journal_draft_versions WHERE draft_id=?").run(draft.id),/journal_version_immutable/);
 assert.throws(()=>db.prepare("DELETE FROM journal_drafts WHERE id=?").run(draft.id),/journal_version_immutable/);
 assert.throws(()=>db.prepare("INSERT OR REPLACE INTO journal_draft_versions SELECT * FROM journal_draft_versions WHERE draft_id=? AND version_no=1").run(draft.id),/journal_version_insert_guard/);
 const fresh=(await call('/work-accounts?client=c1')).accounts.find(x=>x.id===changed.id),valid=(await call(base,'POST',{...input,client:'c1',lines:[line(fresh,'debit'),line(b,'credit')]},201)).draft;
 let latest=valid;for(let i=2;i<=20;i++){latest=(await call(base+'/'+valid.id,'PATCH',{...input,description:'Version '+i,lines:[line(fresh,'debit'),line(b,'credit')],revision:latest.revision})).draft;}
 const limitPath=base+'/'+valid.id+'/history';assert.equal((await call(limitPath)).versions.length,20);
 await call(base+'/'+valid.id,'PATCH',{...input,lines:[line(fresh,'debit'),line(b,'credit')],revision:latest.revision},409);
 await call(base+'/'+valid.id+'/archive','POST',{revision:latest.revision,confirm:true});
 const max=(await call(limitPath)).versions;assert.equal(max.length,21);assert.equal(max[0].event,'archived');assert.equal(max[0].description,'Version 20');assert.equal(max[20].event,'created');
 for(let i=2;i<50;i++)db.prepare('INSERT INTO journal_drafts(id,workspace_id,client_id,created_by,entry_date,description,lines,revision) VALUES(?,?,?,?,?,?,?,?)').run(crypto.randomUUID(),'w','c1','owner','2026-12-27','Synthetic cap',JSON.stringify(valid.lines),crypto.randomUUID());
 assert.equal((await call(base+'?client=c1')).drafts.length,50);await call(base,'POST',{...input,client:'c1',lines:[line(fresh,'debit'),line(b,'credit')]},409);
 assert.throws(()=>db.prepare("UPDATE journal_drafts SET description='Altered',revision=? WHERE id=?").run(crypto.randomUUID(),archived.id),/journal_draft_immutable|journal_archive_preserve/);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE target=? AND action LIKE 'journal_draft.%'").get(draft.id).n,3);assert.equal(db.prepare('SELECT count(*) n FROM documents').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM exports').get().n,0);
 }finally{db.close()}
});
test('journal version migration preserves only current baseline including archived drafts',()=>{
 const db=new DatabaseSync(':memory:');try{
 for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort().filter(n=>n<'0029_journal_versions.sql'))db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run('w','Synthetic');
 db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run('c','w','Synthetic','12345678');
 db.prepare("INSERT INTO users(id,workspace_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,'accountant','unused')").run('u','w','synthetic@example.invalid','Synthetic','synthetic');
 const account=crypto.randomUUID(),revision=crypto.randomUUID();db.prepare('INSERT INTO work_accounts(id,workspace_id,client_id,created_by,name,code,revision) VALUES(?,?,?,?,?,?,?)').run(account,'w','c','u','Work','100',revision);
 const lines=JSON.stringify(['debit','credit'].map(side=>({account_id:account,account_revision:revision,code:'100',name:'Work',side,amount:100})));
 const insert=id=>db.prepare('INSERT INTO journal_drafts(id,workspace_id,client_id,created_by,entry_date,description,lines,revision) VALUES(?,?,?,?,?,?,?,?)').run(id,'w','c','u','2026-12-27','Original',lines,crypto.randomUUID());insert('d1');insert('d2');
 db.prepare("UPDATE journal_drafts SET description='Current only',revision=?,updated_at='2026-12-27 08:00:00' WHERE id='d1'").run(crypto.randomUUID());
 db.prepare("UPDATE journal_drafts SET archived_at='2026-12-27 08:15:00',revision=?,updated_at='2026-12-27 08:15:00' WHERE id='d2'").run(crypto.randomUUID());
 db.exec(readFileSync(new URL('../migrations/0029_journal_versions.sql',import.meta.url),'utf8'));
 const versions=db.prepare('SELECT * FROM journal_draft_versions ORDER BY draft_id').all();assert.equal(versions.length,2);assert.equal(versions[0].event,'baseline');assert.equal(versions[0].description,'Current only');assert.equal(versions[0].saved_at,'2026-12-27 08:00:00');assert.equal(versions[1].archived_at,'2026-12-27 08:15:00');
 db.prepare("UPDATE journal_drafts SET description='After migration',revision=? WHERE id='d1'").run(crypto.randomUUID());
 assert.deepEqual(db.prepare("SELECT event FROM journal_draft_versions WHERE draft_id='d1' ORDER BY version_no").all().map(v=>v.event),['baseline','edited']);
 }finally{db.close()}
});
