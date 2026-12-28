import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handlePaymentInstrumentEvidence,normalizePaymentInstrument,paymentInstrumentMinor} from '../src/payment-instrument-evidence.js';

const input={type:'cheque',direction:'received',reference:'ref-a',partner_reference:'party-a',observed_date:'2020-02-03',maturity_date:null,currency:'RON',amount:'12.34',source_document_id:null,source_hash:null,outcome:'pending',outcome_date:null,reason_code:'initial'};
test('opaque identity, explicit currency, exact positive amount and manually observed dates',()=>{
 const d=normalizePaymentInstrument(input,'2020-03-01');assert.equal(d.amount_minor,1234);assert.equal(d.reference,'REF-A');assert.equal(d.maturity_date,null);
 assert.equal(normalizePaymentInstrument({...input,maturity_date:'2020-01-01'},'2020-03-01').maturity_date,'2020-01-01'); // no legal inference
 assert.equal(normalizePaymentInstrument({...input,outcome:'outcome_reported',outcome_date:'2020-02-04'},'2020-03-01').reported_result,'unknown');
 for(const v of [0,'0','-1','1e3','1.234','1,000','',undefined])assert.throws(()=>paymentInstrumentMinor(v));
 for(const b of [{reference:'RO49AAAA1B31007593840000'},{partner_reference:'1234567890123'},{reference:'a@example.invalid'},{currency:'XXX'},{observed_date:'2020-03-02'},{maturity_date:'2020-02-30'},{outcome:'presented_declared'},{outcome_date:'2020-02-04'},{reported_result:'reported_success'},{source_hash:'a'.repeat(64)},{extra:true}])assert.throws(()=>normalizePaymentInstrument({...input,...b},'2020-03-01'));
});
test('native D1 instrument evidence: tenant, unique identity, source stale, immutable outcomes and CAS',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'instrument-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const sql=(env,s,...a)=>env.DB.prepare(s).bind(...a),err=(status,message)=>Object.assign(Error(message),{status}),sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex'),now=()=>Math.floor(Date.now()/1000);
  let hook=null;
  const h={sql,err,sha,uuid:()=>crypto.randomUUID(),now,tokenFrom:r=>r.headers.get('X-Token'),accountant:u=>{if(u.role!=='accountant')throw err(403,'Role')},ok:(x,m)=>{if(!x)throw err(400,m)},first:async(env,s,...a)=>{const r=await sql(env,s,...a).first();if(hook)await hook(s);return r},all:async(env,s,...a)=>(await sql(env,s,...a).all()).results,checkClient:async(env,u,c)=>{const r=await sql(env,'SELECT * FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id).first();if(!r)throw err(404,'Firm');return r;},limit:async()=>{},json:(v,s=200)=>Response.json(v,{status:s})};
  const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'other',role:'accountant'},client={id:'client',workspace_id:'w',role:'client'};
  const a=crypto.randomUUID(),b=crypto.randomUUID(),foreign=crypto.randomUUID(),doc=crypto.randomUUID(),otherDoc=crypto.randomUUID(),pendingDoc=crypto.randomUUID(),digest='a'.repeat(64),otherDigest='b'.repeat(64),pendingDigest='c'.repeat(64);
  for(const w of ['w','other'])await sql(env,'INSERT INTO workspaces(id,name) VALUES(?,?)',w,w).run();
  for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await sql(env,'INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic',cui).run();
  for(const u of [owner,peer,client]){
   await sql(env,'INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===client?a:null,u.id+'@example.invalid',u.id,u.id,u.role,'unused').run();
   await sql(env,'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(u.id),u.id,now()+3600).run();
  }
  for(const [id,c,d,status] of [[doc,a,digest,'approved'],[otherDoc,b,otherDigest,'approved'],[pendingDoc,a,pendingDigest,'review']])await sql(env,"INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,raw_text) VALUES(?,'w',?,'owner','upload','other','PRIVATE FILENAME','application/pdf',?,?,?,'{}','PRIVATE RAW CONTENT')",id,c,'w/'+c+'/'+id,d,status).run();
  const base='/api/payment-instrument-evidence',cq='?client='+a;
  const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
   let res;try{res=await handlePaymentInstrumentEvidence(new Request('https://example.invalid'+base+path,{method,headers:{'X-Token':u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}
   catch(e){res=Response.json({error:e.message},{status:e.status??500})}
   if(status!==null)assert.equal(res.status,status,path+' '+(res.status===status?'':await res.clone().text()));return {status:res.status,data:await res.json()};
  };
  const post=(p,body,status=201,u=owner)=>call(p,{method:'POST',body,status,u});
  const payload=(data,firm=a)=>({client:firm,data,confirm:true});
  const official=async()=>Object.fromEntries(await Promise.all(['documents','invoice_tracking','invoice_tracking_payments','bank_statements','bank_links','bank_allocations','journal_drafts','hub_obligations','hub_reports','team_members'].map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
  const before=await official();
  await call(cq,{u:null,status:401});await call(cq,{u:peer,status:404});await call(cq,{u:client,status:403});
  const docs=(await call('/documents'+cq)).data.documents;assert.deepEqual(docs.map(x=>x.id),[doc]);assert.ok(!JSON.stringify(docs).includes('PRIVATE'));
  await post('',payload({...input,source_document_id:otherDoc,source_hash:otherDigest}),409);
  await post('',payload({...input,source_document_id:pendingDoc,source_hash:pendingDigest}),409);
  const data={...input,source_document_id:doc,source_hash:digest},race=await Promise.all([post('',payload(data),null),post('',payload(data),null)]);
  assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  const r=race.find(x=>x.status===201).data.record,path='/'+r.id;assert.equal(r.data.amount_minor,1234);assert.equal(r.source_stale,false);
  await post('',payload({...data,reference:'REF-A',currency:'EUR'}),409);
  await post('',payload({...input,type:'promissory_note',currency:'EUR'})); // type namespace separate
  await post('',payload({...input,direction:'issued',currency:'USD'})); // direction namespace separate
  await post('',payload(input,b)); // firm namespace separate
  await call(path+'?client='+b,{status:404});
  const presented={...data,outcome:'presented_declared',outcome_date:'2020-02-04',reason_code:'outcome_observed'};
  await post(path+'/revision',{client:a,revision:1,data:{...presented,reference:'OTHER'},confirm:true},400);
  const review={client:a,revision:1,data:presented,confirm:true};
  const changes=await Promise.all([post(path+'/revision',review,null),post(path+'/revision',review,null)]);assert.deepEqual(changes.map(x=>x.status).sort(),[201,409]);
  await sql(env,'UPDATE documents SET data=? WHERE id=?','{"description":"synthetic correction"}',doc).run();
  assert.equal((await call(path+cq)).data.record.source_stale,true);
  let fresh=(await post(path+'/revision',{client:a,revision:2,data:{...presented,reason_code:'source_refresh'},confirm:true})).data.record;
  assert.equal(fresh.source_stale,false);
  const reported={...presented,outcome:'outcome_reported',outcome_date:'2020-02-05',reported_result:'reported_refusal',reason_code:'outcome_observed'};
  // Revoke source after exact metadata selection; SQL guard refuses stale write.
  hook=async s=>{if(s.includes('AS stamp FROM documents')){hook=null;await sql(env,'UPDATE documents SET status=? WHERE id=?','rejected',doc).run();}};
  await post(path+'/revision',{client:a,revision:3,data:reported,confirm:true},409);
  assert.equal((await call(path+cq)).data.record.source_stale,true);
  const unlinked={...reported,source_document_id:null,source_hash:null};
  const result=(await post(path+'/revision',{client:a,revision:3,data:unlinked,confirm:true})).data.record;
  assert.equal(result.data.reported_result,'reported_refusal');
  const close={...unlinked,outcome:'closed_private',reported_result:null,reason_code:'private_close'};
  await post(path+'/revision',{client:a,revision:4,data:close,confirm:true});
  await post(path+'/revision',{client:a,revision:5,data:{...close,reason_code:'correction'},confirm:true},409);
  const history=(await call(path+'/history'+cq)).data.history;assert.deepEqual(history.map(x=>x.data.outcome),['closed_private','outcome_reported','presented_declared','presented_declared','pending']);assert.equal(history[3].source_stale,true);
  assert.deepEqual(await official(),before);
  await assert.rejects(sql(env,'UPDATE payment_instrument_evidence SET reference_key=? WHERE id=?','TAMPER',r.id).run(),/payment_instrument_immutable/);
  await assert.rejects(sql(env,'DELETE FROM payment_instrument_evidence WHERE id=?',r.id).run(),/payment_instrument_immutable/);
  assert.ok((await db.prepare("SELECT detail FROM audit WHERE action LIKE 'payment_instrument.%'").all()).results.every(r=>r.detail===''));
  await sql(env,'UPDATE sessions SET expires=? WHERE user_id=?',now()-1,owner.id).run();h.now=()=>now()-100;
  await call(cq,{status:403});
 }finally{await mf.dispose()}
});
