import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {requestEvidence,CLIENT_CHECKLIST_LIMITS} from '../src/client-checklist.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.run());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};}
test('client request state never equates receipt or accountant closure with verified documents',()=>{
 const empty={total:0,received:0,verified:0,correction:0,unavailable:0};
 assert.equal(requestEvidence('open',empty),'waiting');assert.equal(requestEvidence('submitted',empty),'waiting');assert.equal(requestEvidence('done',empty),'closed');
 assert.equal(requestEvidence('submitted',{...empty,total:1,received:1}),'received');assert.equal(requestEvidence('open',{...empty,total:1,verified:1}),'verified');
 assert.equal(requestEvidence('done',{...empty,total:1,correction:1}),'correction');assert.equal(requestEvidence('done',{...empty,total:1,unavailable:1}),'unavailable');
});
test('client checklist month and links are scoped, explicit corrections separate from internal notes, upload races safe and counts bounded',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const origin='https://example.invalid',files=new Map(),env={DB:adapter(db),FILES:{put:async(k,v)=>{files.set(k,v);if(new TextDecoder().decode(v).includes('close-race'))db.prepare("UPDATE workflow_tasks SET status='done' WHERE id='race'").run()},delete:async k=>files.delete(k),get:async k=>({body:files.get(k)})}};
 const period='2026-12';
 try{
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','w','23456789'],['c3','other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic '+id,cui);
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w','c1','client','b'],['staff','w',null,'client','c'],['foreign','other','c3','client','d'],['otherclient','w','c2','client','e']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 db.exec("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic'); INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c1')");
 const task=(id,kind,status='open',p=period,c='c1',w='w')=>db.prepare('INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,note,kind,due_date,status,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,w,c,p,'Request '+id,'INTERNAL-TASK-NOTE',kind,'2027-01-07',status,'owner');
 task('waiting','invoice');task('submitted','z','submitted');task('done','receipt','done');task('correction','bank','submitted');task('internal',null);task('cancelled','other','cancelled');task('old','other','open','2026-11');task('otherreq','bank','open',period,'c2');
 const doc=(id,kind,status,data='{}',p=period,c='c1',w='w',u='owner',message=null)=>db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period,note,raw_text,client_correction) VALUES(?,?,?,?,'upload',?,?,'application/pdf',?,?,?,?,?,?,?,?)").run(id,w,c,u,kind,id+'.pdf',w+'/'+c+'/'+id,id,status,data,p,'INTERNAL-DOC-NOTE','PRIVATE-OCR-VALUES',message);
 doc('aa1','z','review');doc('aa2','z','approved','{"total":12345}');doc('aa3','receipt','approved');doc('aa4','bank','rejected','{}',period,'c1','w','owner','Retake photo');doc('aa5','z','approved','{broken');
 doc('aa6','other','rejected');doc('aa7','z','review','{}','2026-11');doc('aa8','z','approved','{}',period,'c2');doc('aa9','z','approved','{}',period,'c3','other','foreign');doc('aa10','other','review','{}',null);doc('aa11','invoice','approved','{"date":"2026-12-02"}',null);
 const link=(t,d)=>db.prepare('INSERT INTO workflow_task_documents(task_id,document_id) VALUES(?,?)').run(t,d);
 link('submitted','aa1');link('submitted','aa2');link('submitted','aa5');link('submitted','aa7');link('submitted','aa8');link('submitted','aa9');link('submitted','aa3'); // corrupt or wrong month/kind links never count
 link('done','aa3');link('correction','aa4');
 const call=async(path,who='b',method='GET',data,status=200)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),...(data instanceof FormData?{}:{'Content-Type':'application/json'})},body:data instanceof FormData?data:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };
 const checklist=(p=period,who='b',status=200)=>call('/client/checklist?period='+p,who,'GET',null,status);
 const first=await checklist();assert.equal(first.request_count,4);assert.equal(first.closed_count,1);assert.deepEqual(first.request_states,{waiting:1,received:0,correction:1,verified:0,closed:1,unavailable:1});assert.equal(first.packet.total,7);assert.equal(first.packet.verified,3);assert.equal(first.packet.correction,2);assert.equal(first.packet.received,1);assert.equal(first.packet.unavailable,1);assert.equal(first.packet.unassigned,1);
 assert.equal(first.requests.find(t=>t.id==='waiting').state,'waiting');assert.equal(first.requests.find(t=>t.id==='done').state,'closed');
 const submitted=first.requests.find(t=>t.id==='submitted');assert.deepEqual(submitted.counts,{total:3,received:1,verified:1,correction:0,unavailable:1});assert.equal(submitted.state,'unavailable');
 assert.equal(first.requests.find(t=>t.id==='correction').state,'correction');assert.equal(first.documents.find(d=>d.id==='aa4').correction_message,'Retake photo');assert.equal(first.documents.find(d=>d.id==='aa6').correction_message,null);
 const serialized=JSON.stringify(first);for(const secret of ['INTERNAL-TASK-NOTE','INTERNAL-DOC-NOTE','PRIVATE-OCR-VALUES','12345','aa8','aa9','otherreq','template_key'])assert(!serialized.includes(secret),secret);
 assert.deepEqual((await checklist('2026-11')).requests.map(t=>t.id),['old']);
 // A new month never hides what is still owed from another one; other firms and finished work stay out.
 assert.deepEqual(first.other_months,[{period:'2026-11',count:1}]);assert.deepEqual((await checklist('2027-01')).other_months,[{period:'2026-12',count:2},{period:'2026-11',count:1}]);
 assert.deepEqual((await checklist('2027-01','e')).other_months,[{period:'2026-12',count:1}]);assert.deepEqual((await checklist('2027-01','d')).other_months,[]);
 await checklist(period,'a',403);await checklist(period,'c',403);await checklist(period,'',401);await checklist('2026-13','b',400);await call('/client/checklist?period='+period+'&client=c2','b','GET',null,400);
 assert.equal((await checklist(period,'e')).packet.total,1);assert.equal((await checklist(period,'d')).packet.total,1);
 const triage=(query='',who='a',status=200,method='GET')=>call('/request-triage?period='+period+query,who,method,null,status);
 const snapshot=await triage();assert.equal(snapshot.matched,5);assert.equal(snapshot.filtered,5);assert.equal(snapshot.counts.waiting,2);assert.equal(snapshot.counts.unavailable,1);assert.equal(snapshot.counts.closed,1);assert.equal(snapshot.counts.correction,1);
 const row=snapshot.rows.find(x=>x.id==='submitted');assert.equal(row.total,3);assert.equal(row.verified,1);assert.equal(row.state,'unavailable');assert.deepEqual(new Set(row.documents.map(x=>x.id)),new Set(['aa1','aa2','aa5']));
 assert.equal((await triage('&client=c2')).matched,1);assert.equal((await triage('&state=correction')).filtered,1);assert.equal((await triage('&state=correction')).matched,5);
 for(const forbidden of ['INTERNAL-TASK-NOTE','INTERNAL-DOC-NOTE','PRIVATE-OCR-VALUES','12345','aa8','aa9','Retake photo'])assert(!JSON.stringify(snapshot).includes(forbidden),forbidden);
 await triage('','b',403);await triage('','c',403);await triage('','d',403);await triage('','',401);await triage('&page=20','a',400);await triage('&state=bogus','a',400);await triage('','a',405,'POST');
 assert.equal((await call('/request-triage?period='+period+'&client=c3','a','GET',null,404)).error!==undefined,true);
 const old=await call('/tasks','b');assert(!('note' in old.tasks[0]));assert(!('template_key' in old.tasks[0]));
 const oldDoc=(await call('/documents/aa2')).document;assert(!('note' in oldDoc));assert(!('data' in oldDoc));assert(!('raw_text' in oldDoc));
 await call('/documents/aa6/reject','a','POST',{note:'Explicit client correction'});assert.equal(db.prepare("SELECT note FROM documents WHERE id='aa6'").get().note,'INTERNAL-DOC-NOTE');assert.equal((await checklist()).documents.find(x=>x.id==='aa6').correction_message,'Explicit client correction');
 await call('/documents/aa6','a','PATCH',{data:{},note:'Still internal'});assert.equal((await checklist()).documents.find(x=>x.id==='aa6').correction_message,null);
 task('bankreq','bank');task('race','bank');
 const upload=(kind,text,task_id)=>{const f=new FormData();f.append('kind',kind);f.append('period',period);if(task_id)f.append('task_id',task_id);f.append('file',new File(['%PDF-1.4 '+text],'demo.pdf',{type:'application/pdf'}));return f};
 const generic=await call('/documents','b','POST',upload('other','same-original'),201),mismatch=await call('/documents','b','POST',upload('bank','same-original','bankreq'),201);assert.equal(mismatch.id,generic.id);assert.equal(mismatch.request_linked,false);assert.equal(db.prepare("SELECT count(*) n FROM workflow_task_documents WHERE task_id='bankreq'").get().n,0);
 const received=await call('/documents','b','POST',upload('bank','linked-original','bankreq'),201);assert.equal(received.request_linked,true);
 const duplicate=await call('/documents','b','POST',upload('bank','linked-original','bankreq'),201);assert.equal(duplicate.duplicate,true);assert.equal(duplicate.request_linked,true);assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='task.documents_received' AND target='bankreq'").get().n,1);
 const race=await call('/documents','b','POST',upload('bank','close-race','race'),201);assert.equal(race.request_linked,false);assert.equal(db.prepare("SELECT status FROM workflow_tasks WHERE id='race'").get().status,'done');assert.equal(db.prepare("SELECT count(*) n FROM workflow_task_documents WHERE task_id='race'").get().n,0);
 for(let i=0;i<CLIENT_CHECKLIST_LIMITS.requests;i++)task('extra-'+i,'z');
 for(let i=0;i<CLIENT_CHECKLIST_LIMITS.documents;i++)doc('extra-doc-'+i,'z','review');
 const bounded=await checklist();assert.equal(bounded.requests.length,CLIENT_CHECKLIST_LIMITS.requests);assert.equal(bounded.documents.length,CLIENT_CHECKLIST_LIMITS.documents);assert(bounded.requests_truncated);assert(bounded.documents_truncated);assert(bounded.packet.total>bounded.documents.length);assert.equal(Object.values(bounded.request_states).reduce((a,b)=>a+b,0),bounded.request_count);assert(bounded.request_states.waiting>=CLIENT_CHECKLIST_LIMITS.requests);
 const page0=await triage(),page1=await triage('&page=1');assert.equal(page0.rows.length,25);assert.equal(page0.next,1);assert.equal(page1.page,1);assert(!page1.rows.some(x=>page0.rows.some(y=>y.id===x.id)));for(let i=0;i<400;i++)task('triage-cap-'+i,'z');const cap=await triage();assert(cap.over_limit);assert(cap.matched>500);assert(!('rows' in cap));assert(!('counts' in cap));
 }finally{db.close()}
});
