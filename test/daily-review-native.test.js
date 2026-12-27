// Synthetic native D1: exercise the actual authenticated Worker route.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {accountingDay} from '../src/workflow.js';
import {DAILY_REVIEW_LIMITS} from '../src/daily-review.js';

test('daily inbox: exact evidence, priority, confidentiality, tenant isolation and pagination on native D1',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'daily-review-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db,BOOTSTRAP_SECRET:'daily-synthetic-secret-12345678'},origin='http://127.0.0.1:8139',password='Synthetic-daily-password-42';
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const api=async(path,{method='GET',body,cookie,code=200}={})=>{
   const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.72'};if(cookie)headers.Cookie=cookie;
   if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);
   assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r;
  };
  const post=(path,body,cookie,code=200)=>api(path,{method:'POST',body,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0];
  const owner=session(await post('/setup',{workspace:'Synthetic daily',name:'Test Owner',username:'dailyowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password}));
  const peer=session(await post('/register',{workspace:'Other synthetic',name:'Other Owner',username:'dailypeer',password,password_confirmation:password,pilot_ack:true}));
  const ownerUser=(await(await api('/me',{cookie:owner})).json()).user,peerUser=(await(await api('/me',{cookie:peer})).json()).user;
  const add=async(cookie,name,cui)=>(await(await post('/clients',{name,cui},cookie,201)).json()).client;
  const a=await add(owner,'Synthetic A','12345678'),b=await add(owner,'Synthetic B','23456789'),foreign=await add(peer,'Other tenant','12345678');
  const invite=await(await post('/invite',{client_id:a.id,email:'client@example.invalid'},owner)).json();
  const client=session(await post('/invite/redeem',{code:new URL(invite.link).hash.split('=')[1],username:'dailyclient',name:'Synthetic client',password}));
  const cu=(await(await api('/me',{cookie:client})).json()).user;
  const period='2025-01',today=accountingDay(),shift=n=>new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const insertDoc=async(cl,user,name,status='review',data='{}',kind='invoice',month=period)=>{
   const id=crypto.randomUUID();await db.prepare('INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period,raw_text,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,user.workspace_id,cl.id,user.id,'upload',kind,name,'application/pdf',id,id,status,data,month,'SECRET OCR','SECRET NOTE').run();return id;
  };
  const insertTask=async(cl,user,title,status='open',due=null,kind='invoice',month=period)=>{
   const id=crypto.randomUUID();await db.prepare('INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,status,due_date,kind,note,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,user.workspace_id,cl.id,month,title,status,due,kind,'SECRET TASK NOTE',user.id).run();return id;
  };
  const link=async(t,d)=>db.prepare('INSERT INTO workflow_task_documents(task_id,document_id) VALUES(?,?)').bind(t,d).run();
  const review=await insertDoc(a,ownerUser,'Review today'),tReview=await insertTask(a,ownerUser,'Review request','submitted',today);await link(tReview,review);
  const rejected=await insertDoc(a,ownerUser,'Correction source','rejected'),tRejected=await insertTask(a,ownerUser,'Correction request','submitted');await link(tRejected,rejected);
  const broken=await insertDoc(a,ownerUser,'Damaged source','approved','broken'),tBroken=await insertTask(a,ownerUser,'Unavailable request','submitted');await link(tBroken,broken);
  const unlinkedBroken=await insertDoc(b,ownerUser,'Damaged unlinked','exported','[]');
  const unlinkedRejected=await insertDoc(b,ownerUser,'Rejected unlinked','rejected');
  const overdue=await insertTask(a,ownerUser,'Missing overdue','open',shift(-1));
  const dueToday=await insertTask(a,ownerUser,'Missing today','open',today);
  const future=await insertTask(b,ownerUser,'Missing future','open',shift(1));
  const approved=await insertDoc(a,ownerUser,'Already approved','approved'),tApproved=await insertTask(a,ownerUser,'Already covered');await link(tApproved,approved);
  const missingInvalidDate=await insertTask(b,ownerUser,'Bad stored date','open','2025-02-30');
  const wrongKind=await insertDoc(a,ownerUser,'Wrong kind','approved','{}','other'),tWrongKind=await insertTask(a,ownerUser,'Wrong-kind evidence');await link(tWrongKind,wrongKind);
  const wrongPeriod=await insertDoc(a,ownerUser,'Wrong month','approved','{}','invoice','2025-02'),tWrongPeriod=await insertTask(a,ownerUser,'Wrong-period evidence');await link(tWrongPeriod,wrongPeriod);
  const foreignDoc=await insertDoc(foreign,peerUser,'SECRET OTHER TENANT'),tForeign=await insertTask(a,ownerUser,'Cross-tenant evidence');await link(tForeign,foreignDoc);
  await insertTask(a,ownerUser,'Completed','done');await insertTask(a,ownerUser,'Cancelled','cancelled');await insertTask(a,ownerUser,'Internal task','open',today,null);
  await post('/hub/messages',{client_id:a.id,text:'SECRET OLD MESSAGE'},client,201);
  const firstMsg=(await(await api('/hub/messages?client='+a.id,{cookie:owner})).json()).last;
  await post('/hub/messages/read',{client_id:a.id,message_id:firstMsg},owner);
  await post('/hub/messages',{client_id:a.id,text:'SECRET NEW ONE'},client,201);
  await post('/hub/messages',{client_id:a.id,text:'SECRET NEW TWO'},client,201);
  await post('/hub/messages',{client_id:a.id,text:'SECRET OWNER MESSAGE'},owner,201);
  const foreignMessage=await db.prepare("INSERT INTO client_messages(id,workspace_id,client_id,author_id,author_role,body) VALUES(?,?,?,?,'client',?)").bind(crypto.randomUUID(),peerUser.workspace_id,foreign.id,peerUser.id,'SECRET FOREIGN MESSAGE').run();
  const get=async(query='',cookie=owner)=>(await(await api('/daily-review'+query,{cookie})).json());
  const baseline=await db.prepare('SELECT count(*) AS n,max(last_seen_seq) AS seq FROM client_message_reads').first();
  let r=await get();assert.equal(r.today,today);assert.deepEqual(r.counts,{document:3,request:9,message:1});
  assert.equal(r.matched,13);assert.equal(r.filtered,13);assert.equal(r.unread_messages,2);
  assert.deepEqual(r.priority_counts,{urgent:5,today:3,normal:5});
  const item=id=>r.rows.find(x=>x.id===id);
  assert.equal(item(review).reason,'review');assert.equal(item(review).priority,'today');assert.equal(item(review).due_date,today);
  assert.equal(item(tRejected).reason,'correction');assert.equal(item(tBroken).reason,'unavailable');assert.equal(item(unlinkedBroken).priority,'urgent');assert.equal(item(unlinkedRejected).reason,'correction');
  assert.equal(item(overdue).priority,'urgent');assert.equal(item(dueToday).priority,'today');assert.equal(item(future).priority,'normal');assert.equal(item(missingInvalidDate).due_date,null);assert.equal(item(tWrongKind).reason,'waiting');assert.equal(item(tWrongPeriod).reason,'waiting');assert.equal(item(tForeign).reason,'waiting');
  for(const absent of [tReview,rejected,broken,approved,tApproved,wrongKind,wrongPeriod,foreignDoc])assert.equal(item(absent),undefined);
  const m=r.rows.find(x=>x.type==='message');assert.equal(m.id,a.id);assert.equal(m.key,'message:'+a.id);assert.equal(m.unread_count,2);assert.equal(m.due_date,null);assert.equal(m.period,null);
  assert.doesNotMatch(JSON.stringify(r),/SECRET/);assert.deepEqual(await db.prepare('SELECT count(*) AS n,max(last_seen_seq) AS seq FROM client_message_reads').first(),baseline);
  assert.deepEqual((await get('?client='+b.id)).counts,{document:2,request:2,message:0});assert.equal((await get('?type=message')).rows.length,1);assert.equal((await get('?priority=urgent')).rows.length,5);
  for(const query of ['?type=other','?priority=overdue','?page=-1','?page=400','?page=0&page=1','?unknown=1'])await api('/daily-review'+query,{cookie:owner,code:400});
  await api('/daily-review?client='+a.id,{cookie:peer,code:404});await api('/daily-review',{code:401});await api('/daily-review',{cookie:client,code:403});await api('/daily-review',{method:'POST',cookie:owner,body:{},code:405});
  const external=await get('',peer);assert.equal(external.counts.document,1);assert.equal(external.counts.request,0);assert.equal(external.counts.message,1);
  for(let i=0;i<DAILY_REVIEW_LIMITS.page+2;i++)await insertDoc(b,ownerUser,'Synthetic page '+i);
  r=await get('?client='+b.id+'&type=document');assert.equal(r.rows.length,DAILY_REVIEW_LIMITS.page);assert.equal(r.next,1);
  const next=await get('?client='+b.id+'&type=document&page=1');assert.equal(next.rows.length,4);assert.equal(next.next,null);
  assert.equal(new Set([...r.rows,...next.rows].map(x=>x.key)).size,r.filtered);
  const newest=(await(await api('/hub/messages?client='+a.id,{cookie:owner})).json()).last;await post('/hub/messages/read',{client_id:a.id,message_id:newest},owner);
  assert.equal((await get('?type=message')).rows.length,0);
 }finally{await mf.dispose()}
});
