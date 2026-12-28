import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handleFiscalAccountEvidence,fiscalEvidenceMinor,fiscalEvidenceInput} from '../src/fiscal-account-evidence.js';

const comparison={reference:'SCOPE-01',observed_date:'2020-02-02',external_reference:'EXTERNAL-01',local_reference:'LOCAL-01',external_amount:'-10,01',local_amount:'+0.02',source_document_id:null,source_hash:null,note:''};
const notice={reference:'CASE-01',observed_date:'2020-02-02',follow_up_date:'2020-02-03',review_date:null,expiry_date:'2020-01-01',source_document_id:null,source_hash:null,outcome:'pending',note:''};
test('nullable exact signed arithmetic, independent scope labels and explicitly declared dates',()=>{
 assert.equal(fiscalEvidenceMinor('-0,01'),-1);assert.equal(fiscalEvidenceMinor(null),null);
 assert.equal(fiscalEvidenceMinor('9999999999999.99'),999999999999999);
 for(const v of [1,undefined,'','1.234','1e3','1,000',' 1','1.','--1','10000000000000'])assert.throws(()=>fiscalEvidenceMinor(v));
 const r=fiscalEvidenceInput('rol',comparison,'2020-03-01');
 assert.equal(r.external_cents,-1001);assert.equal(r.local_cents,2);assert.equal(r.difference_cents,-1003);assert.equal(r.external_amount,'-10.01');
 const t=fiscalEvidenceInput('treasury',{...comparison,external_amount:null},'2020-03-01');
 assert.equal(t.external_cents,null);assert.equal(t.difference_cents,null);
 assert.equal(fiscalEvidenceInput('notice',notice,'2020-03-01').expiry_date,'2020-01-01'); // recorded past expiry, not a computed deadline
 for(const bad of [{observed_date:'2020-02-30'},{observed_date:'2020-03-02'},{external_reference:'local-01'},{local_reference:'a@example.invalid'},{reference:'https://example.invalid'},{reference:'1234567890123'},{note:'token: abc'},{source_hash:'a'.repeat(64)},{extra:true}])assert.throws(()=>fiscalEvidenceInput('rol',{...comparison,...bad},'2020-03-01'));
 for(const bad of [{review_date:''},{expiry_date:'2020-02-30'},{follow_up_date:undefined},{outcome:'authorized'},{note:'bad\x00value'}])assert.throws(()=>fiscalEvidenceInput('mandate',{...notice,...bad},'2020-03-01'));
 assert.throws(()=>fiscalEvidenceInput('treasury',notice,'2020-03-01'));
});
test('native D1: private fiscal-source annotation, scope and immutable review CAS, stale metadata, no accounting effects',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'fiscal-account-synthetic'},host:'127.0.0.1',port:0}));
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
  const base='/api/fiscal-account-evidence',query='?client='+a;
  const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
   let res;try{res=await handleFiscalAccountEvidence(new Request('https://example.invalid'+base+path,{method,headers:{'X-Token':u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}
   catch(e){res=Response.json({error:e.message},{status:e.status??500})}
   if(status!==null)assert.equal(res.status,status,path+' '+(res.status===status?'':await res.clone().text()));return {status:res.status,data:await res.json()};
  };
  const post=(p,body,status=201,u=owner)=>call(p,{method:'POST',body,status,u});
  const payload=(mode,data,firm=a)=>({client:firm,mode,data,confirm:true});
  const before=async()=>Object.fromEntries(await Promise.all(['documents','bank_statements','bank_links','bank_allocations','invoice_tracking','journal_drafts','declaration_work','anaf_connections','team_members'].map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
  const counts=await before(),docs=(await call('/documents'+query)).data;
  assert.deepEqual(docs.documents.map(d=>d.id),[doc]);assert.equal(docs.documents[0].source_hash,digest);assert.ok(!JSON.stringify(docs).includes('PRIVATE'));
  await call(query+'&mode=rol',{u:null,status:401});await call(query+'&mode=rol',{u:peer,status:404});await call(query+'&mode=rol',{u:client,status:403});await call(query+'&mode=rol',{u:staff,status:403});
  await post('',payload('rol',{...comparison,source_document_id:otherDoc,source_hash:otherDigest}),409);
  await post('',payload('rol',{...comparison,source_document_id:pendingDoc,source_hash:pendingDigest}),409);
  await post('',payload('rol',{...comparison,source_document_id:doc,source_hash:'f'.repeat(64)}),409);
  const data={...comparison,source_document_id:doc,source_hash:digest};
  const rol=(await post('',payload('rol',data))).data.record;
  assert.equal(rol.revision,1);assert.equal(rol.data.difference_cents,-1003);assert.equal(rol.source_stale,false);assert.ok(!JSON.stringify(rol).includes('PRIVATE'));
  await post('',payload('rol',data),409);
  const treasury=(await post('',payload('treasury',{...data,external_amount:null}))).data.record;assert.equal(treasury.data.external_cents,null);assert.equal(treasury.data.difference_cents,null);
  const n=(await post('',payload('notice',notice))).data.record;
  await post('',payload('notice',{...notice,observed_date:'2020-02-03'}),409);
  const mandate=(await post('',payload('mandate',{...notice,source_document_id:doc,source_hash:digest}))).data.record;assert.equal(mandate.data.outcome,'pending');
  await call('/'+rol.id+'?client='+b,{status:404});
  await call('/'+rol.id+query,{u:peer,status:404});
  await post('/'+rol.id+'/revision',{client:a,revision:1,data:{...data,note:''},confirm:true},400);
  const edit={client:a,revision:1,data:{...data,external_amount:'-11.11',note:'Synthetic correction'},confirm:true};
  const race=await Promise.all([post('/'+rol.id+'/revision',edit,null),post('/'+rol.id+'/revision',edit,null)]);assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  const versions=(await call('/'+rol.id+'/history'+query)).data.history;assert.deepEqual(versions.map(r=>r.revision),[2,1]);assert.equal(versions[1].data.external_cents,-1001);
  const latest=(await call(query+'&mode=rol')).data.records;assert.equal(latest.length,1);assert.equal(latest[0].revision,2);assert.equal(latest[0].data.difference_cents,-1113);
  const follow={client:a,revision:1,data:{...notice,outcome:'reviewed',note:'Synthetic internal review'},confirm:true};
  await post('/'+n.id+'/revision',follow);assert.equal((await call('/'+n.id+query)).data.record.data.outcome,'reviewed');
  await sql(env,'UPDATE documents SET data=? WHERE id=?','{"description":"Synthetic revised metadata"}',doc).run(); // bank_revision guard detects same-second update
  assert.equal((await call('/'+rol.id+query)).data.record.source_stale,true);
  assert.equal((await call('/'+mandate.id+query)).data.record.source_stale,true);
  const fresh=(await post('/'+rol.id+'/revision',{client:a,revision:2,data:{...data,note:'Reviewed new local metadata'},confirm:true})).data.record;assert.equal(fresh.source_stale,false);
  assert.equal((await call('/'+rol.id+'/history'+query)).data.history[1].source_stale,true);
  await sql(env,'UPDATE documents SET status=? WHERE id=?','rejected',doc).run();
  assert.equal((await call('/'+rol.id+query)).data.record.source_stale,true);
  await post('/'+rol.id+'/revision',{client:a,revision:3,data:{...data,note:'Unavailable evidence'},confirm:true},409);
  const unlinked=(await post('/'+rol.id+'/revision',{client:a,revision:3,data:{...data,source_document_id:null,source_hash:null,note:'Removed unavailable link; amounts remain declared'},confirm:true})).data.record;assert.equal(unlinked.source_stale,false);
  assert.deepEqual(await before(),counts);
  assert.ok((await db.prepare("SELECT detail FROM audit WHERE action LIKE 'fiscal_account_evidence.%'").all()).results.every(r=>r.detail===''));
  await assert.rejects(sql(env,'UPDATE fiscal_account_evidence SET reference=? WHERE id=?','Tamper',rol.id).run(),/fiscal_account_evidence_immutable/);
  await assert.rejects(sql(env,'DELETE FROM fiscal_account_evidence WHERE id=?',rol.id).run(),/fiscal_account_evidence_immutable/);
  // Actual database clock blocks a stale session even if caller clock lags.
  await sql(env,'UPDATE sessions SET expires=? WHERE user_id=?',now()-1,owner.id).run();
  h.now=()=>now()-100;
  await post('',payload('rol',{...comparison,reference:'EXPIRED-SESSION'}),403);
 }finally{await mf.dispose()}
});
