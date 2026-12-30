import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {accountingDay} from '../src/workflow.js';
import {controlDocumentPeriod,CONTROL_CENTRE_LIMIT} from '../src/control-centre.js';

test('native D1 Control Centre uses complete scoped snapshot, evidence, deadlines and observed indicators',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'control-centre-synthetic'},host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),env={DB:db},origin='https://example.invalid';
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
 const a=crypto.randomUUID(),b=crypto.randomUUID(),c=crypto.randomUUID();
 for(const w of ['w','other'])await db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(w,w).run();
 for(const [id,w,cui,name] of [[a,'w','12345678','Firm A'],[b,'w','23456789','Firm B'],[c,'other','12345678','FOREIGN']])await db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(id,w,name,cui).run();
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w',a,'client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  await db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').bind(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused').run();
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');await db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(hash,id,Math.floor(Date.now()/1000)+3600).run();
 }
 await db.batch([db.prepare("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')"),db.prepare("INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w',?)").bind(a)]);
 const today=accountingDay(),dateOffset=n=>new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10),period='2025-04',prior='2025-03',base='/control-centre?period='+period;
 let n=0;const call=async(path,method='GET',data=null,status=200,who='a')=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++n),...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };
 // Native fixture rows. Exact count must include >300 document records;
 // absence of a valid intake/source date remains separate from month totals.
 const docStmt=(id,client=a,{workspace='w',kind='invoice',status='approved',data='{}',intake=period,source='upload',anaf=null}={})=>db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period,anaf_id) VALUES(?,?,?,?,?,?,?,'application/pdf',?,?,?,?,?,?)").bind(id,workspace,client,workspace==='w'?'owner':'foreign',source,kind,'PRIVATE DOC',id,id,status,data,intake,anaf);
 for(let i=0;i<320;i+=40)await db.batch(Array.from({length:40},(_,j)=>docStmt('bulk-'+(i+j),a)));
 const original=crypto.randomUUID(),receipt=crypto.randomUUID(),badReceipt=crypto.randomUUID(),linked=crypto.randomUUID(),wrongMonth=crypto.randomUUID();
 await db.batch([
  docStmt(original,a,{kind:'other'}),docStmt(receipt,a,{kind:'other'}),docStmt(badReceipt,a,{kind:'other'}),
  docStmt(linked,a,{kind:'invoice',status:'review'}),docStmt(wrongMonth,a,{kind:'invoice',intake:prior}),
  docStmt('bad-json',a,{status:'approved',data:'{bad'}),docStmt('rejected',a,{status:'rejected',data:'{bad'}),
  docStmt('fallback',a,{intake:null,data:'{"date":"2025-04-30"}'}),docStmt('fallback-bad-intake',a,{intake:'2025-19',data:'{"date":"2025-04-01"}'}),
  docStmt('unknown',a,{intake:null,data:'{"date":"2025-04-31"}'}),docStmt('unknown-invalid',a,{intake:null,data:'[1]'}),docStmt('out-of-month',a,{intake:prior,data:'{"date":"2025-04-01"}'}),
  docStmt('anaf-good',a,{kind:'invoice',source:'anaf',anaf:'download-1'}),docStmt('anaf-imitation',a,{kind:'invoice',source:'upload',anaf:'download-2'}),
  docStmt('z-ok',a,{kind:'z'}),docStmt('z-bad',a,{kind:'z',status:'rejected'}),docStmt('bank-review',a,{kind:'bank',status:'review'}),
  docStmt('foreign-doc',c,{workspace:'other',source:'anaf',anaf:'foreign'}),docStmt('other-firm',b,{kind:'z'})
 ]);
 const monthExpr=controlDocumentPeriod('d');
 assert.throws(()=>controlDocumentPeriod('d;DROP'),/alias/i);
 const fallback=await db.prepare('SELECT '+monthExpr+' AS month FROM documents d WHERE id=?').bind('fallback-bad-intake').first();assert.equal(fallback.month,period);
 await db.batch([db.prepare("INSERT INTO monthly_packets(workspace_id,client_id,period,status,note) VALUES('w',?,?,'submitted','PRIVATE PACKET')").bind(a,period),
 db.prepare("INSERT INTO integration_checks(workspace_id,client_id,provider,state,message) VALUES('w',?,'anaf','failed','PRIVATE TOKEN MESSAGE')").bind(a),
 db.prepare("INSERT INTO integration_checks(workspace_id,client_id,provider,state,message) VALUES('other',?,'anaf','verified','FOREIGN TOKEN')").bind(c)]);
 const task=async(id,client,status,kind,due,month=period,workspace='w')=>db.prepare('INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,note,kind,due_date,status,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,workspace,client,month,'Synthetic task','PRIVATE TASK NOTE',kind,due,status,workspace==='w'?'owner':'foreign').run();
 await task('linked-task',a,'submitted','invoice',today);await task('waiting-task',a,'submitted','invoice',dateOffset(-1));await task('done-task',a,'done',null,dateOffset(-1));await task('cancelled-task',a,'cancelled',null,today);await task('old-task',a,'open',null,dateOffset(7),prior);await task('invalid-task',a,'open',null,'2025-02-30');await task('far-task',a,'open',null,dateOffset(8));await task('foreign-task',c,'open',null,today,period,'other');
 await db.batch([db.prepare('INSERT INTO workflow_task_documents(task_id,document_id) VALUES(?,?)').bind('linked-task',linked),db.prepare('INSERT INTO workflow_task_documents(task_id,document_id) VALUES(?,?)').bind('waiting-task',wrongMonth)]);
 for(let j=0;j<16;j++)await task('deadline-'+j,b,'open',null,dateOffset(-2),prior);
 const obligation=(id,client,due,state='open')=>db.prepare("INSERT INTO hub_obligations(id,workspace_id,client_id,period,title,category,due_date,amount_cents,state,reference,created_by) VALUES(?,'w',?,?,'Synthetic obligation','Tax',?,123456,?,'PRIVATE REFERENCE','owner')").bind(id,client,prior,due,state).run();
 await obligation('obligation-open',a,dateOffset(2));await obligation('obligation-paid',a,today,'paid');
 const profileBase={client:a,form_code:'D112',title:'Test form',variant:'standard',applicability:'required',cadence:'monthly',source_url:'https://anaf.ro/',note:'PRIVATE PROFILE NOTE',confirm:true};
 const pf=(await call('/declaration-profiles/create','POST',profileBase,201)).id;
 const generated=(await call('/declaration-profiles/generate','POST',{client:a,profile:pf,revision:pf,report_period:'2025-04',work_month:period,due_date:dateOffset(-1),note:'PRIVATE DECL',confirm:true},201)).id;
 await call('/declaration-profiles/update','POST',{client:a,profile:pf,revision:pf,applicability:'required',cadence:'monthly',source_url:'https://anaf.ro/',note:'PRIVATE new profile',confirm:true},201);
 await call('/declaration-profiles/create','POST',{...profileBase,form_code:'D300'},201);
 await call('/declaration-profiles/create','POST',{...profileBase,form_code:'D394',applicability:'undetermined'},201);
 await call('/declaration-profiles/create','POST',{...profileBase,form_code:'D100',variant:'good',applicability:'not_required'},201);
 const decl=async(code,variant)=>{const id=(await call('/declaration-work/create','POST',{client:a,form_code:code,title:'Synthetic declaration',variant,report_period:'2025-04',work_month:period,due_date:dateOffset(-1),note:'PRIVATE NOTE',confirm:true},201)).id;return {id,revision:id}};
 const change=async(d,state,receiptDoc=null)=>{const r=await call('/declaration-work/update','POST',{client:a,record:d.id,revision:d.revision,state,due_date:dateOffset(-1),declaration_doc:original,receipt_doc:receiptDoc,receipt_cui:'12345678',receipt_period:'2025-04',receipt_code:'D100',receipt_index:'PRIVATE INDEX',index_ref:'PRIVATE INDEX',note:'PRIVATE NOTE',confirm:true},201);const row=await db.prepare('SELECT revision FROM declaration_work WHERE id=?').bind(d.id).first();return {id:r.id,revision:row.revision}};
 let good=await decl('D100','good');good=await change(good,'prepared');good=await change(good,'submitted');good=await change(good,'accepted',receipt);
 let bad=await decl('D100','bad');bad=await change(bad,'prepared');bad=await change(bad,'submitted');bad=await change(bad,'accepted',badReceipt);
 await db.prepare("UPDATE documents SET data='{bad' WHERE id=?").bind(badReceipt).run();
 let pending=await decl('D100','pending');pending=await change(pending,'prepared');pending=await change(pending,'submitted');
 let not=await decl('D100','not');not=await change(not,'not_required');
 await db.batch([db.prepare("INSERT INTO client_messages(id,workspace_id,client_id,author_id,author_role,body) VALUES('msg1','w',?,'client','client','PRIVATE MESSAGE')").bind(a),db.prepare("INSERT INTO client_messages(id,workspace_id,client_id,author_id,author_role,body) VALUES('msg2','w',?,'owner','accountant','PRIVATE OUTBOUND')").bind(a)]);
 let r=await call(base),x=r.rows.find(x=>x.id===a),y=r.rows.find(x=>x.id===b);
 assert.equal(r.rows.length,2);assert.equal(r.week,dateOffset(7));assert.equal(x.packet_status,'submitted');assert.equal(y.packet_status,'missing');
 assert.equal(x.docs_total,333);assert.equal(x.docs_review,2);assert.equal(x.docs_invalid,2);assert.equal(x.docs_rejected,2);assert.equal(x.docs_verified,327);assert.equal(x.unassigned_docs,2);
 assert.equal(x.anaf_docs,1);assert.equal(x.anaf_check_state,'failed');assert(x.anaf_checked_at);assert.equal(y.anaf_check_state,null);assert.equal(y.anaf_docs,0);
 assert.deepEqual([x.z_docs,x.z_review,x.bank_docs,x.bank_review],[2,1,1,1]);
 assert.deepEqual([x.tasks_total,x.tasks_done,x.tasks_open,x.requests_waiting,x.requests_received],[5,1,4,1,1]);
 assert.deepEqual([x.decl_total,x.decl_open,x.decl_receipt,x.decl_problem,x.decl_confirmed,x.decl_not_required],[5,1,1,1,1,1]);
 assert.deepEqual([x.profiles_total,x.profiles_required,x.profiles_unknown,x.profiles_not_required,x.profiles_with_record,x.profiles_stale,x.profiles_disagree,x.profile_missing,x.d112_records,x.d112_profiles],[4,2,1,1,2,1,1,1,1,1]);
 assert.equal(x.unread_messages,1);assert.equal(y.d112_records,0);assert.equal(y.d112_profiles,0);
 assert.deepEqual([x.deadline_overdue,x.deadline_today,x.deadline_week],[2,1,2]);
 assert.deepEqual(r.deadline_summary,{overdue:18,today:1,week:2,matched:21});assert.equal(r.deadlines.length,15);assert(r.deadlines.every(d=>d.client_id===b));
 assert(!JSON.stringify(r).includes('PRIVATE'));assert(!JSON.stringify(r).includes('FOREIGN'));
 r=await call(base+'&client='+a);assert.equal(r.rows.length,1);assert.equal(r.deadlines.length,5);assert(r.deadlines.some(d=>d.id===generated&&d.source==='declaration'));assert(r.deadlines.some(d=>d.id==='obligation-open'&&d.source==='obligation'));
 await call(base+'&client='+c,'GET',null,404);await call(base,'GET',null,403,'b');await call(base,'GET',null,403,'c');await call(base,'GET',null,401,'');await call(base+'&period='+period,'GET',null,400);await call(base+'&client=invalid','GET',null,400);await call(base,'POST',{},405);
 const foreign=await call(base,'GET',null,200,'d');assert.equal(foreign.rows.length,1);assert.equal(foreign.rows[0].id,c);assert.equal(foreign.rows[0].anaf_check_state,'verified');
 await db.prepare("WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<500) INSERT INTO clients(id,workspace_id,name,cui) SELECT 'cap-'||x,'w','Synthetic cap '||x,'cap-'||x FROM n").run();
 r=await call(base);assert.equal(r.over_limit,true);assert.equal(r.limit,CONTROL_CENTRE_LIMIT);assert.deepEqual(r.rows,[]);assert.deepEqual(r.deadlines,[]);assert.equal(r.deadline_summary,null);
 assert.equal((await call(base+'&client='+a)).rows[0].docs_total,333);
 // Source drilldown uses the same work-month expression, including archive pages
 // beyond the legacy 300-document home list. Unknown records are separate.
 let archivePath='/archive?'+new URLSearchParams({client:a,period,period_scope:'work'}),seen=[],cursor=null;
 do{const page=await call(archivePath+(cursor?'&'+new URLSearchParams(cursor):''));seen.push(...page.documents);cursor=page.next;}while(cursor);
 assert.equal(seen.length,333);assert.equal(new Set(seen.map(x=>x.id)).size,333);assert(seen.every(d=>d.work_period===period));assert(seen.some(d=>d.id==='fallback'));assert(seen.some(d=>d.id==='fallback-bad-intake'));assert(!seen.some(d=>d.id==='out-of-month'));
 const unknown=await call('/archive?'+new URLSearchParams({client:a,period_scope:'unknown'}));assert.deepEqual(unknown.documents.map(d=>d.id).sort(),['unknown','unknown-invalid']);assert(unknown.documents.every(d=>d.work_period===null));
 const intake=await call('/archive?'+new URLSearchParams({client:a,period,period_scope:'intake'}));assert(intake.documents.every(d=>d.intake_period===period));
 await call('/archive?'+new URLSearchParams({client:c,period,period_scope:'work'}),'GET',null,404);await call('/archive?'+new URLSearchParams({client:a,period_scope:'unknown',period}),'GET',null,400);await call('/archive?'+new URLSearchParams({client:a,period_scope:'bad'}),'GET',null,400);

 }finally{await mf.dispose()}
});
