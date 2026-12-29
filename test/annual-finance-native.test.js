import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {accountingDay} from '../src/workflow.js';

test('Native D1 annual finance work: scoped exact previews, immutable corrections, stale documents/project, no posting',{timeout:90000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'annual-finance-synthetic'},host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),env={DB:db},origin='https://example.invalid';
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
 const a=crypto.randomUUID(),b=crypto.randomUUID(),foreign=crypto.randomUUID(),centre=crypto.randomUUID(),project=crypto.randomUUID(),doc=crypto.randomUUID(),otherDoc=crypto.randomUUID(),today=accountingDay(),month=today.slice(0,7),first=today.slice(0,4)+'-01';
 for(const w of ['w','other'])await db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(w,w).run();
 for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(id,w,'Synthetic '+id,cui).run();
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w',a,'client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  await db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').bind(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused').run();
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');await db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(hash,id,Math.floor(Date.now()/1000)+3600).run();
 }
 await db.batch([db.prepare("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')"),db.prepare("INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w',?)").bind(a)]);
 await db.prepare('INSERT INTO cost_centres(id,workspace_id,client_id,name,name_key) VALUES(?,?,?,?,?)').bind(centre,'w',a,'Synthetic centre','synthetic centre').run();
 await db.prepare('INSERT INTO practice_projects_work(id,workspace_id,client_id,reference,reference_key,title,state,start_date,end_date,revision,created_by,changed_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(project,'w',a,'P1','p1','Synthetic project','active',first+'-01',null,crypto.randomUUID(),'owner','owner').run();
 for(const [id,client] of [[doc,a],[otherDoc,b]])await db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period) VALUES(?,'w',?,'owner','upload','receipt','Synthetic original','application/pdf',?,?,'approved','{}',?)").bind(id,client,id,id,month).run();
 let n=0;const call=async(path,method='GET',data=null,status=200,who='a')=>{
  const r=await worker.fetch(new Request(origin+'/api/annual-finance-work'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++n),...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  if(status!==null)assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {status:r.status,...await r.json()};
 };
 const tables=['documents','invoice_tracking','invoice_tracking_payments','bank_allocations','journal_drafts','cost_entries','cash_work_entries','historical_staging'];
 const protectedState=async()=>Object.fromEntries(await Promise.all(tables.map(async t=>[t,JSON.stringify((await db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()).results)])));
 const before=await protectedState();
 const opening={client:a,reference:'Initial open',data:{cutover:today,invoice_source:'Synthetic invoices',control_source:'Synthetic control',items:[{party:'P1',side:'receivable',currency:'RON',invoice:'A1',invoice_date:today,due:null,outstanding:'1.01'}],controls:[{party:'P1',side:'receivable',currency:'RON',balance:'1.02'}]}};
 const query=kind=>'?client='+a+'&kind='+kind;const preview=(kind,data)=>call('/'+kind+'/preview','POST',data);const create=async(kind,data)=>{const p=await preview(kind,data);return (await call('/'+kind,'POST',{...data,preview_digest:p.preview_digest,confirm:true},201)).row};
 await call(query('opening'),'GET',null,401,'');await call(query('opening'),'GET',null,403,'b');await call(query('opening'),'GET',null,403,'c');await call(query('opening'),'GET',null,404,'d');
 const pr=await preview('opening',opening);assert.equal(pr.snapshot.comparison[0].difference_minor,-1);
 await call('/opening','POST',{...opening,confirm:true},409);await call('/opening','POST',{...opening,reference:'Unpreviewed ref',preview_digest:pr.preview_digest,confirm:true},409);assert.equal((await call(query('opening'))).rows.length,0);
 const o=(await call('/opening','POST',{...opening,preview_digest:pr.preview_digest,confirm:true},201)).row;
 await call('/opening','POST',{...opening,reference:'duplicate',preview_digest:pr.preview_digest,confirm:true},409);
 const review=(row,state,expected=200)=>call('/'+row.id+'/review','POST',{revision:row.revision,state,reason:'Synthetic review',confirm:true},expected);
 const race=await Promise.all([review(o,'reviewed',null),review(o,'reviewed',null)]);assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);const reviewed=race.find(x=>x.status===200).row;
 const reopened=(await review(reviewed,'pending')).row;
 const corrected={...opening,data:{...opening.data,controls:[{...opening.data.controls[0],balance:'1.01'}]}},prev2=await preview('opening',corrected);
 const ed=(await call('/'+o.id+'/edit','POST',{revision:reopened.revision,reason:'Correction',data:corrected.data,confirm:true,preview_digest:prev2.preview_digest})).row;assert.equal(ed.snapshot.matched,1);assert.equal((await call('/'+o.id+'/history')).versions.length,4);
 await call('/'+o.id+'/history','GET',null,404,'d');
 const second=first.slice(0,5)+'02',budget={client:a,reference:'Budget plan',data:{target_type:'project',target_id:project,start:first,currency:'EUR',plan_source:'Synthetic plan',months:[{month:first,plan_revenue:'20.00',plan_expense:'5.00',actual_revenue:null,actual_expense:null,actual_source:null,actual_on:null},{month:second,plan_revenue:'30.00',plan_expense:'10.00',actual_revenue:null,actual_expense:null,actual_source:null,actual_on:null}]}};
 const bgt=await create('budget',budget);assert.equal(bgt.snapshot.totals.plan_net,3500);assert.equal(bgt.snapshot.totals.actual_net,null);
 await db.prepare("UPDATE practice_projects_work SET title='New project title',revision=?,reason='Synthetic correction' WHERE id=?").bind(crypto.randomUUID(),project).run();
 assert.equal((await call(query('budget'))).rows[0].stale,true);await review(bgt,'reviewed',409);
 const pfa={client:a,reference:'PFA evidence',data:{period:month,source:'Synthetic evidence',lines:[{date:today,direction:'receipt',channel:'bank',category:'activity',currency:'RON',amount:'1.00',reference:'P1',description:'Synthetic',document_id:doc}]}};
 await call('/pfa/preview','POST',{...pfa,data:{...pfa.data,lines:[{...pfa.data.lines[0],document_id:otherDoc}]}},404);
 const pfaRow=await create('pfa',pfa);assert.equal(pfaRow.snapshot.summary[0].receipts_minor,100);assert.equal(pfaRow.snapshot.documents.length,1);
 assert.deepEqual(await protectedState(),before);
 await db.prepare("UPDATE documents SET status='rejected' WHERE id=?").bind(doc).run();assert.equal((await call(query('pfa'))).rows[0].stale,true);await review(pfaRow,'reviewed',409);
 await assert.rejects(db.prepare("DELETE FROM annual_finance_versions WHERE record_id=?").bind(o.id).run(),/annual_finance_immutable/);
 const audits=(await db.prepare("SELECT action,detail FROM audit WHERE action LIKE 'annual_finance.%'").all()).results;assert.equal(audits.length,6);assert(audits.every(x=>x.detail===''));
 }finally{await mf.dispose()}
});
