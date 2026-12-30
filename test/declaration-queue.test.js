import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync,readFileSync} from 'node:fs';
import {handleDeclarationQueue,declarationQueueStart,DECLARATION_QUEUE_CAP} from '../src/declaration-queue.js';
import {declarationQueueHTML,declarationQueueCSV} from '../src/declaration-queue-ui.js';
import {accountingDay} from '../src/workflow.js';
const err=(status,message)=>Object.assign(new Error(message),{status});
const h={
 accountant:u=>{if(u.role!=='accountant')throw err(403,'Owner required')},
 ok:(valid,m)=>{if(!valid)throw err(400,m)},err,json:x=>Response.json(x),
 all:(db,sql,...a)=>db.prepare(sql).all(...a),
 checkClient:(db,u,id)=>{if(!db.prepare('SELECT 1 FROM clients WHERE workspace_id=? AND id=?').get(u.workspace_id,id))throw err(404,'Firm not found')}
};
const monthShift=(month,delta)=>{
 const n=Number(month.slice(0,4))*12+Number(month.slice(5))-1+delta;
 return String(Math.floor(n/12))+'-'+String((n%12+12)%12+1).padStart(2,'0');
};
test('declaration queue uses selected scope, only saved deadlines, live receipt evidence, and tenant access with an honest row cap',async()=>{
 const db=new DatabaseSync(':memory:');try{
  for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
  for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
  for(const w of ['w','other'])db.prepare('INSERT INTO users(id,workspace_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?)').run(w,w,w+'@example.invalid','Test','owner-'+w,'accountant','unused');
  for(const [id,w,cui,name] of [['c1','w','12345678','=Test Company'],['c2','w','23456789','<Test Company>'],['c3','other','12345678','Foreign']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,name,cui);
  const today=accountingDay(),month=today.slice(0,7),old=monthShift(month,-1),outside=monthShift(month,-12);
  const yesterday=accountingDay(new Date(Date.now()-86400000)),tomorrow=accountingDay(new Date(Date.now()+86400000));
  const make=(w,client,work,due,form='D100',variant=crypto.randomUUID())=>{
   const id=crypto.randomUUID();db.prepare(`INSERT INTO declaration_work(id,workspace_id,client_id,form_code,title,report_period,variant,work_month,due_date,state,note,revision,created_by) VALUES(?,?,?,?,?,?,?,?,?,'planned','Synthetic note',?,?)`).run(id,w,client,form,'Synthetic '+form,work,variant,work,due,id,w);return id;
  };
  const doc=(w,client)=>{const id=crypto.randomUUID();db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256) VALUES(?,?,?,?,'upload','other','Synthetic original','application/pdf',?,?)").run(id,w,client,w,id,id);return id};
  const state=(id,state,doc=null,receipt=null,index=null)=>db.prepare("UPDATE declaration_work SET state=?,declaration_doc=?,receipt_doc=?,index_ref=?,revision=? WHERE id=?").run(state,doc,receipt,index,crypto.randomUUID(),id);
  const past=make('w','c1',old,yesterday),due=make('w','c1',month,today),future=make('w','c2',month,tomorrow);
  const historic=make('w','c1',outside,yesterday);make('other','c3',month,yesterday);
  const prepared=make('w','c1',month,yesterday),sub=make('w','c2',month,yesterday),corr=make('w','c1',month,yesterday),acc=make('w','c2',month,yesterday),not=make('w','c2',month,yesterday);
  const doc1=doc('w','c1'),doc2=doc('w','c2'),receipt1=doc('w','c1'),receipt2=doc('w','c2');
  state(prepared,'prepared',doc1);
  state(sub,'prepared',doc2);state(sub,'submitted',doc2,null,'sub index');
  state(corr,'prepared',doc1);state(corr,'submitted',doc1,null,'corr index');state(corr,'rejected',doc1,receipt1,'corr index');
  state(acc,'prepared',doc2);state(acc,'submitted',doc2,null,'acc index');state(acc,'accepted',doc2,receipt2,'acc index');
  state(not,'not_required');
  db.prepare("UPDATE documents SET status='rejected' WHERE id=?").run(receipt2);
  const user={id:'w',workspace_id:'w',role:'accountant'};
  const call=async(params={},u=user,method='GET')=>{
   const query=typeof params==='string'?params:new URLSearchParams({month,...params}).toString();
   const r=await handleDeclarationQueue(new Request('https://example.invalid/api/declaration-queue?'+query,{method}),db,u,h);
   return r.json()
  };
  const ids=d=>new Set(d.rows.map(r=>r.id));
  const d=await call();assert.equal(d.summary.total,7);assert.deepEqual(ids(d),new Set([due,future,prepared,sub,corr,acc,not]));
  assert.equal(d.summary.overdue,1);assert.equal(d.summary.due_today,1);assert.equal(d.summary.awaiting_receipt,1);assert.equal(d.summary.correction,1);assert.equal(d.summary.evidence_issue,1);assert.equal(d.summary.completed,2);assert.equal(d.summary.open,5);
  assert.equal(d.rows[0].id,acc);assert.equal(d.rows[1].id,corr);assert.equal(d.rows.find(r=>r.id===sub).is_overdue,0);assert.equal(d.rows.find(r=>r.id===corr).is_overdue,0);
  assert.deepEqual(ids(await call({scope:'backlog',filter:'overdue'})),new Set([past,prepared]));
  assert.deepEqual(ids(await call({filter:'awaiting_receipt'})),new Set([sub]));assert.deepEqual(ids(await call({filter:'correction'})),new Set([corr]));
  assert.deepEqual(ids(await call({filter:'evidence_issue'})),new Set([acc]));assert.deepEqual(ids(await call({filter:'due_today'})),new Set([due]));
  assert.deepEqual(ids(await call({client:'c2'})),new Set([future,sub,acc,not]));
  const older=make('w','c2',monthShift(month,-13),yesterday);
  state(older,'prepared',doc2);state(older,'submitted',doc2,null,'older index');
  const olderReceipt=await call({scope:'unresolved',filter:'awaiting_receipt'});
  assert.equal(olderReceipt.counts.awaiting_receipt,2);
  assert.equal(olderReceipt.rows.find(x=>x.id===older).is_overdue,0);
  assert.match(declarationQueueHTML(olderReceipt),/zile de la consemnare/);
  assert(ids(await call({scope:'unresolved'})).has(historic));
  assert(!ids(await call({scope:'unresolved'})).has(not));
  await assert.rejects(()=>call({page:'-1'}),e=>e.status===400);
  assert.equal(declarationQueueStart('2000-03','backlog'),'2000-01');
  await assert.rejects(()=>call({client:'c3'}),e=>e.status===404);
  await assert.rejects(()=>call({filter:'1 OR 1=1'}),e=>e.status===400);await assert.rejects(()=>call('month='+month+'&month='+month),e=>e.status===400);await assert.rejects(()=>call({scope:'unbounded'}),e=>e.status===400);await assert.rejects(()=>call({month:'2026-13'}),e=>e.status===400);
  await assert.rejects(()=>call({}, {...user,role:'client'}),e=>e.status===403);await assert.rejects(()=>call({}, {...user,role:'collaborator'}),e=>e.status===403);
  await assert.rejects(()=>call({},user,'POST'),e=>e.status===405);
  const html=declarationQueueHTML(d,{clients:[{id:'c1',name:'<img onerror=evil()>'}]});assert.ok(html.includes('&lt;img onerror=evil()&gt;'));assert.ok(!html.includes('<img onerror'));assert.ok(html.includes('Termen salvat depășit'));assert.ok(html.includes('Lipsa unei fișe nu înseamnă lipsa obligației'));
  const csv=declarationQueueCSV(d);assert.ok(csv.includes("\"'=Test Company\""));assert.ok(csv.startsWith('\uFEFF'));assert.ok(!csv.includes('Synthetic note'));assert.ok(!csv.includes('sub index'));
  for(let i=0;i<6;i++){const id='cap'+i;db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,'w','Synthetic '+id,String(10000000+i));for(let j=0;j<45;j++)make('w',id,month,yesterday);}
  const capped=await call({filter:'overdue'});assert.equal(capped.rows.length,DECLARATION_QUEUE_CAP);assert.equal(capped.summary.total,DECLARATION_QUEUE_CAP);assert.equal(capped.truncated,true);assert.ok(declarationQueueHTML(capped).includes('Listă parțială'));assert.ok(declarationQueueCSV(capped).includes('Da — rezultate parțiale'));
  const rest=await call({filter:'overdue',page:1});
  assert.equal(rest.rows.length+capped.rows.length,capped.matches);
  assert.equal(capped.counts.overdue,capped.matches);
  assert.equal(capped.counts.all,277);
  assert.deepEqual(rest.counts,capped.counts);
  assert.match(declarationQueueHTML(rest),/data-queue-metric="overdue"/);
  const none=await call({client:'cap0',filter:'correction'});
  assert.equal(none.rows.length,0);assert.equal(none.counts.all,45);assert.equal(none.matches,0);
  assert.equal(rest.next,false);assert.equal(rest.truncated,true);
  assert(rest.rows.every(x=>!ids(capped).has(x.id)));
 }finally{db.close()}
});

test('queue worker endpoint rejects unauthenticated, collaborator, client and cross-cabinet selection',async()=>{
 const {default:worker}=await import('../src/worker.js'),db=new DatabaseSync(':memory:');
 const adapter={prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}}};
 try{
 for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,id,cui);
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w','c1','client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 db.exec("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic'); INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c1')");
 const month=accountingDay().slice(0,7),base='https://example.invalid/api/declaration-queue?month='+month;
 const call=(who,extra='')=>worker.fetch(new Request(base+extra,{headers:who?{Cookie:'harvest_session='+who.repeat(64)}:{}}),{DB:adapter});
 for(const [who,status,extra] of [['',401,''],['a',200,''],['b',403,''],['c',403,''],['d',200,''],['a',404,'&client=c2'],['d',404,'&client=c1'],['a',400,'&scope=invalid']]){
  assert.equal((await call(who,extra)).status,status);
 }
 }finally{db.close()}
});

test('receipt age counts Romanian calendar days from saved submission, not its filing deadline',async()=>{
 const {receiptWaitingDays}=await import('../src/declaration-queue.js');
 assert.equal(receiptWaitingDays('2025-11-30 22:00:00','2026-12-30'),394);
 assert.equal(receiptWaitingDays('2026-03-28 22:30:00','2026-03-30'),1);
 assert.equal(receiptWaitingDays(null,'2026-12-30'),null);
});
