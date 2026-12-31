import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';
import {readinessRows} from '../src/monthly-readiness.js';
import {readinessHTML,readinessCSV,filterReadiness} from '../src/monthly-readiness-ui.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('monthly readiness reports observed cabinet work; safe CSV and HTML',()=>{
 const base={id:'1',name:'=<img src=x>',cui:'1234',packet_status:'submitted',tasks_total:1,decl_total:1,task_done:1};
 const rows=readinessRows([base,{...base,id:'2',name:'B',decl_evidence_issue:1},{...base,id:'3',name:'C',task_overdue:1,task_next:'2020-01-01',decl_next:'2020-02-01'},{...base,id:'4',name:'D',decl_total:0}]);
 assert.deepEqual(rows.map(r=>r.priority),['correction','overdue','unplanned','reviewed']);
 assert.equal(rows[1].next_date,'2020-01-01');assert.equal(filterReadiness(rows,'all','1234').length,4);
 const html=readinessHTML({period:'2026-12',today:'2026-12-27',rows},{period:'2026-12'});assert.match(html,/poate avea totuși obligații neînregistrate/);assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<img src=x>/);assert.match(readinessCSV(rows,'2026-12'),/"'=<img src=x>"/);
});
test('readiness SQL combines selected month facts, scopes cabinet and detects corrupt data',async()=>{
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
  const call=async(query='',status=200,who='a')=>{const r=await worker.fetch(new Request(origin+'/api/monthly-readiness'+query,{headers:who?{Cookie:'harvest_session='+who.repeat(64)}:{}}),env);assert.equal(r.status,status,(await r.clone().text()));return r.json();};
  db.exec("INSERT INTO monthly_packets(workspace_id,client_id,period,status,submitted_at) VALUES('w','c1','2026-12','submitted','2026-12-24');");
  const task=db.prepare("INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,kind,due_date,status,created_by) VALUES(?,?,?,?,?,?,?,?,'owner')");
  for(const x of [['1','w','c1','2026-12','a','invoice','2020-01-01','open'],['2','w','c1','2026-12','b',null,null,'done'],['3','w','c1','2026-11','c',null,'2020-01-01','open'],['4','w','c1','2026-12','d',null,'2020-01-01','cancelled']])task.run(...x);
  const doc=db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period) VALUES(?,?,?,'owner','manual','other','synthetic','application/pdf',?,?,?, ?,?)");
  for(const x of [['d1','w','c1','k1','s1','review','{}','2026-12'],['d2','w','c1','k2','s2','approved','{','2026-12'],['d3','w','c1','k3','s3','rejected','{}','2026-12'],['d4','w','c1','k4','s4','approved','{"date":"2026-12-01"}',null],['d5','w','c1','k5','s5','review','{}','2026-11']])doc.run(...x);
  db.exec("INSERT INTO declaration_work(id,workspace_id,client_id,form_code,title,report_period,variant,work_month,due_date,state,note,revision,created_by) VALUES('r1','w','c1','D100','Demo','2026-11','initiala','2026-12','2020-01-01','planned','test','r1','owner');");
  await call('?period=2026-12',401,'');await call('?period=2026-12',403,'b');await call('?period=2026-12',403,'c');await call('?period=2026-12&client=c3',404);await call('?period=2026-13',400);await call('?period=2026-12&period=2026-11',400);
  const data=await call('?period=2026-12');assert.equal(data.rows.length,2);const a=data.rows[0];
  assert.equal(a.id,'c1');assert.equal(a.priority,'correction');assert.equal(a.docs_total,4);assert.equal(a.review,1);assert.equal(a.invalid,1);assert.equal(a.verified,1);assert.equal(a.corrections,1);assert.equal(a.tasks_total,2);assert.equal(a.task_done,1);assert.equal(a.task_overdue,1);assert.equal(a.decl_overdue,1);assert.equal(a.decl_total,1);assert.equal(a.packet_status,'submitted');
  assert.equal((await call('?period=2026-12&client=c2')).rows.length,1);assert.equal((await call('?period=2026-12',200,'d')).rows[0].id,'c3');assert.equal((await call('?period=2026-11')).rows.find(x=>x.id==='c1').docs_total,1);
 }finally{db.close()}
});
