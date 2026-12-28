import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handlePracticeLifecycleEvidence,practiceLifecycleInput} from '../src/practice-lifecycle-evidence.js';

const engagement={reference:'AGREEMENT-01',title:'Synthetic agreement',service_scope:'Monthly accounting review',signed_date:'2020-02-02',review_date:null,expiry_date:'2021-02-02',source_document_id:'00000000-0000-0000-0000-000000000001',source_hash:'a'.repeat(64),note:''};
const runbook={reference:'RUNBOOK-01',title:'Synthetic runbook',instructions:['Review monthly input bundle','Record exceptions privately'],source_references:['REF-001'],cadence:'monthly',checklist:[{phase:'onboarding',item:'Record intake inventory',status:'pending',evidence_reference:null},{phase:'handoff',item:'Record source handoff',status:'recorded',evidence_reference:'RECEIPT-01'},{phase:'offboarding',item:'Check remaining records',status:'not_applicable',evidence_reference:null}],source_document_id:null,source_hash:null,note:''};
test('strict distinct engagement and permanent runbook modes; no signatures, URL, credentials, access actions or legal completion',()=>{
 assert.deepEqual(practiceLifecycleInput('engagements',engagement,'2020-03-01'),engagement);
 assert.deepEqual(practiceLifecycleInput('runbooks',runbook),runbook);
 for(const bad of [{signed_date:'2020-02-30'},{signed_date:'2020-03-02'},{review_date:'2020-01-01'},{source_document_id:null,source_hash:null},{source_hash:'X'.repeat(64)},{signature:'signed'},{note:'token: abc'},{title:'a@example.invalid'},{service_scope:'https://example.invalid'}])assert.throws(()=>practiceLifecycleInput('engagements',{...engagement,...bad},'2020-03-01'));
 for(const bad of [{source_document_id:engagement.source_document_id},{cadence:'automatic'},{instructions:[]},{instructions:['password: abc']},{source_references:['http://example.invalid']},{source_references:['REF-1','ref-1']},{checklist:[{...runbook.checklist[0],status:'recorded'}]},{checklist:[{...runbook.checklist[0],status:'pending',evidence_reference:'R-01'}]},{checklist:[{...runbook.checklist[0],status:'completed'}]},{checklist:[{...runbook.checklist[0],grant:true}]},{checklist:[runbook.checklist[0],runbook.checklist[0]]}])assert.throws(()=>practiceLifecycleInput('runbooks',{...runbook,...bad}));
 assert.throws(()=>practiceLifecycleInput('runbooks',engagement));
 assert.throws(()=>practiceLifecycleInput('mandate',engagement));
});
test('native D1: private lifecycle evidence, owner isolation, immutable revision CAS, stale metadata, no mutations of permissions or renewals',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'practice-lifecycle-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args),err=(status,message)=>Object.assign(Error(message),{status}),sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex');
  const now=()=>Math.floor(Date.now()/1000);
  const h={sql,err,sha,uuid:()=>crypto.randomUUID(),now,tokenFrom:r=>r.headers.get('X-Token'),accountant:u=>{if(u.role!=='accountant')throw err(403,'Role')},ok:(x,m)=>{if(!x)throw err(400,m)},first:(env,s,...a)=>sql(env,s,...a).first(),all:async(env,s,...a)=>(await sql(env,s,...a).all()).results,checkClient:async(env,u,c)=>{if(!await sql(env,'SELECT id FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id).first())throw err(404,'Firm')},limit:async()=>{},json:(v,s=200)=>Response.json(v,{status:s})};
  const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'other',role:'accountant'},client={id:'client',workspace_id:'w',role:'client'},staff={id:'staff',workspace_id:'w',role:'client'};
  const a=crypto.randomUUID(),b=crypto.randomUUID(),foreign=crypto.randomUUID(),doc=crypto.randomUUID(),otherDoc=crypto.randomUUID(),pendingDoc=crypto.randomUUID(),digest='a'.repeat(64),otherDigest='b'.repeat(64),pendingDigest='c'.repeat(64);
  for(const w of ['w','other'])await sql(env,'INSERT INTO workspaces(id,name) VALUES(?,?)',w,w).run();
  for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await sql(env,'INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic',cui).run();
  for(const u of [owner,peer,client,staff]){
   await sql(env,'INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===client?a:null,u.id+'@example.invalid',u.id,u.id,u.role,'unused').run();
   await sql(env,'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(u.id),u.id,now()+3600).run();
  }
  for(const [id,c,d,status] of [[doc,a,digest,'approved'],[otherDoc,b,otherDigest,'approved'],[pendingDoc,a,pendingDigest,'review']])await sql(env,"INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,raw_text) VALUES(?,'w',?,'owner','upload','other','PRIVATE FILENAME','application/pdf',?,?,?,'{}','PRIVATE RAW CONTENT')",id,c,'w/'+c+'/'+id,d,status).run();
  const base='/api/practice-lifecycle-evidence',query='?client='+a;
  const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
   let res;try{res=await handlePracticeLifecycleEvidence(new Request('https://example.invalid'+base+path,{method,headers:{'X-Token':u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}
   catch(e){res=Response.json({error:e.message},{status:e.status??500})}
   if(status!==null)assert.equal(res.status,status,path+' '+(res.status===status?'':await res.clone().text()));return {status:res.status,data:await res.json()};
  };
  const post=(p,body,status=201,u=owner)=>call(p,{method:'POST',body,status,u});
  const payload=(mode,data,firm=a)=>({client:firm,mode,data,confirm:true});
  const before=async()=>Object.fromEntries(await Promise.all(['documents','bank_statements','bank_links','bank_allocations','invoice_tracking','journal_drafts','declaration_work','anaf_connections','team_members','commercial_contracts'].map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
  await sql(env,'INSERT INTO team_members(user_id,workspace_id,active,revision) VALUES(?,?,?,?)',staff.id,staff.workspace_id,1,'synthetic').run();
  const counts=await before(),docs=(await call('/documents'+query)).data;
  assert.deepEqual(docs.documents.map(d=>d.id),[doc]);assert.equal(docs.documents[0].source_hash,digest);assert.ok(!JSON.stringify(docs).includes('PRIVATE'));
  await call(query+'&mode=engagements',{u:null,status:401});await call(query+'&mode=engagements',{u:peer,status:404});await call(query+'&mode=engagements',{u:client,status:403});await call(query+'&mode=engagements',{u:staff,status:403});
  await call(query+'&mode=runbooks&offset=-1',{status:400});
  await call(query+'&mode=runbooks&mode=engagements',{status:400});
  await post('',payload('engagements',{...engagement,source_document_id:otherDoc,source_hash:otherDigest}),409);
  await post('',payload('engagements',{...engagement,source_document_id:pendingDoc,source_hash:pendingDigest}),409);
  await post('',payload('engagements',{...engagement,source_document_id:doc,source_hash:'f'.repeat(64)}),409);
  const data={...engagement,source_document_id:doc,source_hash:digest};
  // Race after the source stamp has been read, immediately before atomic INSERT.
  env.DB={prepare:db.prepare.bind(db),batch:async stmts=>{
   await db.prepare("UPDATE documents SET data=? WHERE id=?").bind('{"description":"Synthetic concurrent change"}',doc).run();
   return db.batch(stmts);
  }};
  await post('',payload('engagements',data),409);env.DB=db;
  assert.equal((await call(query+'&mode=engagements')).data.records.length,0);
  const agreement=(await post('',payload('engagements',data))).data.record;
  assert.equal(agreement.revision,1);assert.equal(agreement.data.service_scope,data.service_scope);assert.equal(agreement.source_stale,false);assert.ok(!JSON.stringify(agreement).includes('PRIVATE'));
  await post('',payload('engagements',data),409);
  const manual=(await post('',payload('runbooks',runbook))).data.record;
  assert.equal(manual.data.checklist[1].status,'recorded');assert.equal(manual.source_stale,false);
  await post('',payload('runbooks',runbook),409);
  await call('/'+agreement.id+'?client='+b,{status:404});
  await call('/'+agreement.id+query,{u:peer,status:404});
  await post('/'+agreement.id+'/revision',{client:a,revision:1,data:{...data,note:''},confirm:true},400);
  const edit={client:a,revision:1,data:{...data,service_scope:'Annual review',note:'Synthetic correction'},confirm:true};
  const race=await Promise.all([post('/'+agreement.id+'/revision',edit,null),post('/'+agreement.id+'/revision',edit,null)]);assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  const versions=(await call('/'+agreement.id+'/history'+query)).data.history;assert.deepEqual(versions.map(r=>r.revision),[2,1]);assert.equal(versions[1].data.service_scope,data.service_scope);
  const latest=(await call(query+'&mode=engagements')).data.records;assert.equal(latest.length,1);assert.equal(latest[0].revision,2);assert.equal(latest[0].data.service_scope,'Annual review');
  const follow={client:a,revision:1,data:{...runbook,source_document_id:doc,source_hash:digest,note:'Synthetic internal revision'},confirm:true};
  await post('/'+manual.id+'/revision',follow);assert.equal((await call('/'+manual.id+query)).data.record.revision,2);
  await sql(env,'UPDATE documents SET data=? WHERE id=?','{"description":"Synthetic revised metadata"}',doc).run();
  assert.equal((await call('/'+agreement.id+query)).data.record.source_stale,true);
  assert.equal((await call('/'+manual.id+query)).data.record.source_stale,true);
  const fresh=(await post('/'+agreement.id+'/revision',{client:a,revision:2,data:{...data,note:'Reviewed new local metadata'},confirm:true})).data.record;assert.equal(fresh.source_stale,false);
  assert.equal((await call('/'+agreement.id+'/history'+query)).data.history[1].source_stale,true);
  await sql(env,'UPDATE documents SET status=? WHERE id=?','rejected',doc).run();
  assert.equal((await call('/'+agreement.id+query)).data.record.source_stale,true);
  await post('/'+agreement.id+'/revision',{client:a,revision:3,data:{...data,note:'Unavailable evidence'},confirm:true},409);
  await post('/'+agreement.id+'/revision',{client:a,revision:3,data:{...data,source_document_id:null,source_hash:null,note:'Unlinked signed document'},confirm:true},400);
  const unlinked=(await post('/'+manual.id+'/revision',{client:a,revision:2,data:{...runbook,note:'Removed unavailable link'},confirm:true})).data.record;assert.equal(unlinked.source_stale,false);
  for(let i=0;i<25;i++)await post('',payload('runbooks',{...runbook,reference:'RUNBOOK-PAGE-'+String(i).padStart(2,'0')}));
  const firstPage=(await call(query+'&mode=runbooks')).data;assert.equal(firstPage.records.length,25);assert.equal(firstPage.next,25);
  const secondPage=(await call(query+'&mode=runbooks&offset=25')).data;assert.equal(secondPage.records.length,1);assert.equal(secondPage.next,null);
  assert.deepEqual(await before(),counts);
  assert.ok((await db.prepare("SELECT detail FROM audit WHERE action LIKE 'practice_lifecycle_evidence.%'").all()).results.every(r=>r.detail===''));
  await assert.rejects(sql(env,'UPDATE practice_lifecycle_evidence SET reference=? WHERE id=?','Tamper',agreement.id).run(),/practice_lifecycle_evidence_immutable/);
  await assert.rejects(sql(env,'DELETE FROM practice_lifecycle_evidence WHERE id=?',agreement.id).run(),/practice_lifecycle_evidence_immutable/);
  // Race after live preflight but before insert. SQL clock and role guard reject writes.
  env.DB={prepare:db.prepare.bind(db),batch:async stmts=>{
   await db.prepare("UPDATE sessions SET expires=? WHERE user_id=?").bind(now()-1,owner.id).run();
   return db.batch(stmts);
  }};
  await post('',payload('runbooks',{...runbook,reference:'RACING-SESSION'}),409);env.DB=db;
  await sql(env,'UPDATE sessions SET expires=? WHERE user_id=?',now()+3600,owner.id).run();
  assert.equal((await call(query+'&mode=runbooks')).data.records.some(x=>x.data.reference==='RACING-SESSION'),false);
  await sql(env,'UPDATE sessions SET expires=? WHERE user_id=?',now()-1,owner.id).run();
  h.now=()=>now()-100;
  await post('',payload('runbooks',{...runbook,reference:'EXPIRED-SESSION'}),403);
 }finally{await mf.dispose()}
});
