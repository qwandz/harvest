import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {accountingDay} from '../src/workflow.js';
import {financeMinor,financeRate,financeConvert,financeReviewCandidates,financeReviewPopulationGuard} from '../src/finance-review-work.js';

test('FX comparison exact signed half-up cents and explicit rate',()=>{
 assert.equal(financeMinor('-0012,34'),-1234);assert.equal(financeRate('4.975001'),4975001);
 assert.equal(financeConvert(1,1500000),2);assert.equal(financeConvert(-1,1500000),-2);assert.equal(financeConvert(-1,1499999),-1);assert.equal(financeConvert(0,1000000),0);
 for(const v of ['1.001','1e3','1\n',null,1])assert.throws(()=>financeMinor(v));
 for(const v of ['0','-1','1.0000001','1e3',1])assert.throws(()=>financeRate(v));
 assert.throws(()=>financeConvert(999999999999,999999999999));
});
test('native D1 finance comparison: exact signed FX, selected manual invoice snapshot and stale checks',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'finance-review-synthetic'},host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),env={DB:db},origin='https://example.invalid';
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
 const a=crypto.randomUUID(),b=crypto.randomUUID(),foreign=crypto.randomUUID(),today=accountingDay(),past=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10),future=new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10);
 for(const w of ['w','other'])await db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(w,w).run();
 for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(id,w,'Synthetic '+id,cui).run();
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w',a,'client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  await db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').bind(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused').run();
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');await db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(hash,id,Math.floor(Date.now()/1000)+3600).run();
 }
 await db.batch([db.prepare("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')"),db.prepare("INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w',?)").bind(a)]);
 let n=0;const call=async(path,method='GET',data=null,status=200,who='a')=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++n),...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  if(status!==null)assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {status:r.status,...await r.json()};
 };
 const base='/finance-review',fxQuery=base+'?client='+a+'&kind=fx',balQuery=base+'?client='+a+'&kind=balance';
 const fx={client:a,reference:'FX 01',currency:'EUR',foreign_amount:'-0.01',carrying_ron:'-0.01',rate:'1.500000',rate_date:today,source:'PRIVATE rate declaration',confirm:true};
 for(const bad of [{currency:'RON'},{foreign_amount:1},{rate:'0'},{rate_date:future},{source:'\n'},{confirm:false}])await call(base+'/fx','POST',{...fx,...bad},400);
 await call(base+'/fx','POST',fx,403,'b');await call(base+'/fx','POST',fx,403,'c');await call(fxQuery,'GET',null,401,'');await call(fxQuery,'GET',null,404,'d');
 const f=(await call(base+'/fx','POST',fx,201)).row;assert.equal(f.snapshot.converted_ron_minor,-2);assert.equal(f.snapshot.difference_ron_minor,-1);assert.equal(f.state,'pending');
 await call(base+'/fx','POST',{...fx,reference:' fx 01 '},409);
 const review=(id,revision,state,status=200)=>call(base+'/'+id+'/review','POST',{revision,state,reason:'PRIVATE reason',confirm:true},status);
 const race=await Promise.all([review(f.id,f.revision,'reviewed',null),review(f.id,f.revision,'reviewed',null)]);
 assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);const reviewed=race.find(x=>x.status===200).row;
 const reopened=(await review(f.id,reviewed.revision,'pending')).row;
 await review(f.id,reviewed.revision,'reviewed',409);await review(f.id,reopened.revision,'cancelled');
 const versions=(await call(base+'/'+f.id+'/history')).versions;assert.deepEqual(versions.map(x=>x.state),['cancelled','pending','reviewed','pending']);
 const invoice=async(client,number,party='87654321',currency='RON',direction='incoming')=>{
  const id=crypto.randomUUID(),own=client===a?'12345678':'23456789',buyer={name:'Synthetic buyer',cui:party,country:'RO'},seller={name:'Synthetic owner',cui:own,country:'RO'};
  const data=JSON.stringify({number,date:past,due:today,seller:direction==='incoming'?seller:buyer,buyer:direction==='incoming'?buyer:seller,total:'100.00',payable:'100.00',currency,reverse:'no',cashVAT:'no'});
  await db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period) VALUES(?,'w',?,'owner','upload','invoice','Synthetic original','application/pdf',?,?,'approved',?,?)").bind(id,client,id,id,data,today.slice(0,7)).run();
  await call('/invoice-tracker','POST',{client_id:client,document_id:id,direction,basis:'total',amount_cents:10000,currency,due_date:today,confirm:true},201);return id;
 };
 const d1=await invoice(a,'A1'),d2=await invoice(a,'A2'),d3=await invoice(a,'B1','98765432'),d4=await invoice(a,'A3','87654321','EUR'),d5=await invoice(a,'A4','87654321','RON','outgoing'),dOther=await invoice(b,'C1');
 const payment=async(doc,amount)=>call('/invoice-tracker/payments','POST',{client_id:a,document_id:doc,amount_cents:amount,paid_on:today,currency:'RON',payment_id:crypto.randomUUID(),confirm:true},201);
 await payment(d1,2500);
 const eligible=await call(base+'/candidates?client='+a);
 const group=eligible.groups.find(g=>g.documents.some(x=>x.id===d1));
 assert.equal(group.direction,'incoming');assert.equal(group.currency,'RON');assert.deepEqual(group.documents.map(x=>x.id).sort(),[d1,d2].sort());assert.equal(group.documents.find(x=>x.id===d1).remaining_minor,7500);assert(!Object.hasOwn(group.documents[0],'raw_data'));
 // A second same-scope invoice introduced after the population snapshot must
 // invalidate the atomic guard, even when the selected invoice itself is unchanged.
 const u={workspace_id:'w'},helpers={checkClient:async()=>({id:a,cui:'12345678'}),all:async(env,sql,...args)=>(await env.DB.prepare(sql).bind(...args).all()).results,err:(code,message)=>Object.assign(Error(message),{status:code})};
 const frozen=await financeReviewCandidates(env,u,helpers,a,today),population=financeReviewPopulationGuard(frozen,u,a);
 assert.equal((await db.prepare('SELECT 1 AS ok WHERE 1=1'+population.sql).bind(...population.args).first()).ok,1);
 const duplicate=crypto.randomUUID(),duplicateData=(await db.prepare('SELECT data FROM documents WHERE id=?').bind(d1).first()).data;
 await db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period) VALUES(?,'w',?,'owner','upload','invoice','Synthetic duplicate','application/pdf',?,?,'approved',?,?)").bind(duplicate,a,duplicate,duplicate,duplicateData,today.slice(0,7)).run();
 assert.equal(await db.prepare('SELECT 1 AS ok WHERE 1=1'+population.sql).bind(...population.args).first(),null);
 await db.prepare("UPDATE documents SET status='review' WHERE id=?").bind(duplicate).run();
 const balance={client:a,reference:'BAL 01',document_ids:[d1,d2],confirmed_amount:'174.99',confirmed_on:today,document_id:d1,confirm:true};
 for(const bad of [{document_ids:[d1,d1]},{document_ids:[]},{confirmed_amount:1},{confirmed_on:future},{confirm:false}])await call(base+'/balance','POST',{...balance,...bad},400);
 for(const ids of [[d1,d3],[d1,d4],[d1,d5],[d1,dOther]])await call(base+'/balance','POST',{...balance,document_ids:ids},409);
 await call(base+'/balance','POST',{...balance,document_id:dOther},404);
 const protectedTables=['documents','invoice_tracking','invoice_tracking_payments','bank_allocations','journal_drafts','exports','stock_moves'];
 const snapshot=async()=>Object.fromEntries(await Promise.all(protectedTables.map(async t=>[t,JSON.stringify((await db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()).results)])));
 const before=await snapshot();
 const saved=(await call(base+'/balance','POST',balance,201)).row;assert.equal(saved.snapshot.selected_minor,17500);assert.equal(saved.snapshot.difference_minor,-1);assert.equal(saved.snapshot.basis,'manual');assert.equal(saved.snapshot.documents.length,2);
 const good=(await review(saved.id,saved.revision,'reviewed')).row;assert.deepEqual(await snapshot(),before);
 await call(base+'/'+saved.id+'/history','GET',null,404,'d');
 await payment(d2,1000);
 let list=await call(balQuery);assert.equal(list.rows[0].stale,true);assert.equal(list.rows[0].snapshot.selected_minor,17500);
 const pending=(await review(saved.id,good.revision,'pending')).row;await review(saved.id,pending.revision,'reviewed',409);
 const beforeRevisit=await snapshot();await review(saved.id,pending.revision,'cancelled');assert.deepEqual(await snapshot(),beforeRevisit);
 await assert.rejects(db.prepare("UPDATE finance_review_work SET snapshot='{}' WHERE id=?").bind(saved.id).run(),/finance_review_guard/);
 await assert.rejects(db.prepare("DELETE FROM finance_review_versions WHERE review_id=?").bind(saved.id).run(),/finance_review_immutable/);
 const audit=(await db.prepare("SELECT action,detail FROM audit WHERE action LIKE 'finance_review.%'").all()).results;assert.equal(audit.length,8);assert(audit.every(x=>x.detail===''));
 }finally{await mf.dispose()}
});
