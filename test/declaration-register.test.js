import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {DECLARATION_FORMS,validReportPeriod} from '../src/declaration-forms.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('declaration register links separate external proof, explicit state transitions, CAS/tenant and immutable history; no filing',async()=>{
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
 const base='/declaration-work',query=base+'?client=c1&month=2026-12';
 const call=async(path,method='GET',data=null,status=200,who='a',orig=origin)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:orig,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };
 assert.ok(DECLARATION_FORMS.some(f=>f[0]==='A4202'));assert.ok(validReportPeriod('2026-T4'));assert.ok(validReportPeriod('2026'));assert.equal(validReportPeriod('2026-13'),false);
 const addDoc=(client,workspace,name)=>{const id=crypto.randomUUID();db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256) VALUES(?,?,?,'owner','upload','other',?,'application/pdf',?,?)").run(id,workspace,client,name,id,id);return id};
 const doc=addDoc('c1','w','Synthetic declaration'),receipt=addDoc('c1','w','Synthetic receipt'),other=addDoc('c2','w','Wrong company receipt');
 const input={client:'c1',form_code:'A4202',report_period:'2026-12',variant:'original',work_month:'2026-12',due_date:'2027-01-20',note:'Synthetic manual verification',confirm:true};
 await call(base+'/create','POST',{...input,client:'c3'},404);await call(base+'/create','POST',{...input,due_date:'2027-02-30'},400);
 const id=(await call(base+'/create','POST',input,201)).id;await call(base+'/create','POST',input,409);
 let st=await call(query);let current=()=>st.records.find(r=>r.id===id);
 const update=async(state,patch={},status=201)=>call(base+'/update','POST',{client:'c1',record:id,revision:current().revision,state,due_date:current().due_date,note:'Synthetic manual action',confirm:true,...patch},status);
 await update('submitted',{index_ref:'123'},400);await update('prepared',{declaration_doc:other},409);await update('prepared',{declaration_doc:doc});st=await call(query);assert.equal(current().declaration_name,'Synthetic declaration');
 await update('submitted',{},400);await update('submitted',{index_ref:'Index 42'});st=await call(query);
 const proof={receipt_doc:receipt,receipt_cui:'12345678',receipt_period:'2026-12',receipt_code:'A4202',receipt_index:'Index 42'};
 await update('accepted',{receipt_doc:receipt},400);
 for(const key of ['receipt_cui','receipt_code','receipt_period','receipt_index'])await update('accepted',{...proof,[key]:'incorrect'},400);
 await update('accepted',{...proof,receipt_doc:doc},400);await update('accepted',{...proof,receipt_doc:other},409);await update('rejected',proof,400);
 await update('rejected',{...proof,internal_due:'2027-01-19'});st=await call(query);
 assert.equal(current().internal_due,'2027-01-19');assert.equal(current().responsible,'owner');
 const correction={...input,variant:'rectificativa 1',parent_id:id,note:'Changed amount'};
 await call(base+'/create','POST',correction,409);assert.equal(current().receipt_name,'Synthetic receipt');
 await update('prepared',{declaration_doc:doc});st=await call(query);assert.equal(current().receipt_doc,null);assert.equal(current().index_ref,null);
 await update('submitted',{index_ref:'Index 43'});st=await call(query);proof.receipt_index='Index 43';
 await update('accepted',proof,409);
 const fresh=addDoc('c1','w','New receipt');
 await update('accepted',{...proof,receipt_doc:fresh});st=await call(query);assert.equal(current().state,'accepted');
 await update('prepared',{declaration_doc:doc},400);
 await call(base+'/create','POST',{...correction,report_period:'2026-11'},409);
 await call(base+'/create','POST',{...correction,form_code:'D300'},409);
 const linked=(await call(base+'/create','POST',correction,201)).id;
 st=await call(query);const child=st.records.find(r=>r.id===linked);
 assert.equal(child.difference,correction.note);assert.match(child.original,/Index 43/);
 assert.equal(child.state,'planned');assert.equal(current().receipt_doc,fresh);
 const history=await call(base+'/history/'+id);assert.equal(history.history.length,7);assert.equal(history.history[0].state,'accepted');assert.equal(history.history[3].state,'rejected');assert.equal(history.history[3].index_ref,'Index 42');
 await call(base+'/history/'+id,'GET',null,404,'d');await call(query,'GET',null,403,'b');
 assert.throws(()=>db.prepare("UPDATE declaration_history SET note='Changed' WHERE record_id=?").run(id),/declaration_immutable/);
 assert.throws(()=>db.prepare("DELETE FROM declaration_history WHERE record_id=?").run(id),/declaration_immutable/);
 assert.equal(db.prepare('SELECT count(*) n FROM documents').get().n,4);
 }finally{db.close()}
});
test('private comparison snapshots preserve conflicts and do not advance filings',async()=>{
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
 const base='/declaration-work',query=base+'?client=c1&month=2026-12';
 const call=async(path,method='GET',data=null,status=200,who='a',orig=origin)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:orig,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };
 const input={client:'c1',form_code:'A4202',report_period:'2026-12',variant:'original',work_month:'2026-12',due_date:'2027-01-20',note:'Synthetic manual verification',confirm:true};
 const annual=(await call(base+'/create','POST',{...input,form_code:'D101',report_period:'2026'},201)).id;
 const annualRecord=(await call(query)).records.find(r=>r.id===annual);
 const annualData={client:'c1',record:annual,revision:annualRecord.revision,previous:null,source_ref:'SAGA 2026',entries:{result:'10',add:'0',subtract:'0',loss:'0',sourceResult:'11',tax:'0',paid:'0',sourceBalance:'0',reason:'Synthetic reason'},confirm:true};
 const a=await call(base+'/compare','POST',annualData,201);
 assert.equal(a.comparison.matched,false);
 await call(base+'/compare','POST',annualData,409);
 await call(base+'/compare','POST',{...annualData,previous:a.id,entries:{...annualData.entries,sourceResult:'10'}},201);
 const list=base+'/comparisons/'+annual;
 await call(list,'GET',null,404,'d');
 assert.deepEqual((await call(list)).rows.map(x=>x.comparison.matched),[true,false]);
 assert.equal((await call(query)).records.find(r=>r.id===annual).state,'planned');
 }finally{db.close()}
});
