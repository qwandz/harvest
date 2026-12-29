// Synthetic D1 and R2 only. Exercises the standalone handler with production
// helper semantics; the Worker route integration belongs to the release branch.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handleSaftSource} from '../src/saft-source.js';
import {SAFT_SOURCE_LIMITS,SAFT_SOURCE_NAMESPACE} from '../src/saft-source-model.js';

test('native D1/R2 D406 source inspection: exact scope/revision/hash, bounded original, safe diagnostics, no writes',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'saft-source-synthetic'},r2Buckets:{FILES:'saft-source-synthetic-files'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),files=await mf.getR2Bucket('FILES');
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const run=(sql,...args)=>db.prepare(sql).bind(...args).run(),all=async sql=>(await db.prepare(sql).all()).results;
  const sha=x=>createHash('sha256').update(x).digest('hex'),now=()=>Math.floor(Date.now()/1000);
  const err=(status,message)=>Object.assign(new Error(message),{status});
  const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'peerw',role:'accountant'},client={id:'portal',workspace_id:'w',role:'client'},staff={id:'staff',workspace_id:'w',role:'collaborator'};
  const tokens=new Map([[owner,'a'.repeat(64)],[peer,'b'.repeat(64)],[client,'c'.repeat(64)],[staff,'d'.repeat(64)]]);
  for(const w of ['w','peerw'])await run('INSERT INTO workspaces(id,name) VALUES(?,?)',w,'Synthetic '+w);
  for(const [id,w,cui] of [['firm','w','12345678'],['second','w','23456789'],['foreign','peerw','12345678']])await run('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic '+id,cui);
  for(const u of [owner,peer,client,staff]){
   await run('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===client?'firm':null,u.id+'@example.invalid',u.id,u.id+'-synthetic',u===staff?'client':u.role,'unused');
   await run('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',sha(tokens.get(u)),u.id,now()+3600);
  }
  await run("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')");
  await run("INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','firm')");
  const h={sha,now,err,tokenFrom:req=>req.headers.get('Cookie')?.match(/harvest_session=([a-f0-9]{64})/)?.[1],
   accountant:u=>{if(u.role!=='accountant')throw err(403,'Owner only')},
   first:(env,sql,...args)=>env.DB.prepare(sql).bind(...args).first(),
   ok:(v,m)=>{if(!v)throw err(400,m);return v},
   json:(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})};
  const xml=Buffer.from('<?xml version="1.0" encoding="UTF-8"?><AuditFile xmlns="'+SAFT_SOURCE_NAMESPACE+'"><Header><AuditFileVersion>2.0</AuditFileVersion><AuditFileCountry>RO</AuditFileCountry><AuditFileDateCreated>2026-02-03</AuditFileDateCreated><Company><RegistrationNumber>RO12345678</RegistrationNumber><Name>SYNTHETIC PRIVATE NAME</Name></Company><DefaultCurrencyCode>RON</DefaultCurrencyCode><SelectionCriteria><SelectionStartDate>2026-01-01</SelectionStartDate><SelectionEndDate>2026-01-31</SelectionEndDate></SelectionCriteria><SegmentIndex>1</SegmentIndex><TotalSegmentsInsequence>1</TotalSegmentsInsequence></Header><MasterFiles/><GeneralLedgerEntries/><SourceDocuments/></AuditFile>');
  const put=(key,bytes,mime='application/xml')=>files.put(key,bytes,{httpMetadata:{contentType:mime}});
  const doc=async({bytes=xml,firm='firm',w='w',mime='application/xml',r2mime=mime,storage=true}={})=>{
   const id=crypto.randomUUID(),key=w+'/'+firm+'/'+id,digest=sha(bytes);
   await run("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256) VALUES(?,?,?,?,'upload','other','SYNTHETIC PRIVATE NAME',?,?,?)",id,w,firm,w==='w'?'owner':'peer',mime,key,digest);
   if(storage)await put(key,bytes,r2mime);
   return {id,key,digest,bytes};
  };
  const declaration=async(d,{firm='firm',w='w',form='D406',period='2026-01',prepared=true}={})=>{
   const record=crypto.randomUUID(),initial=crypto.randomUUID(),revision=prepared?crypto.randomUUID():initial;
   await run("INSERT INTO declaration_work(id,workspace_id,client_id,form_code,title,report_period,variant,work_month,due_date,state,note,revision,created_by) VALUES(?,?,?,?,?,?,?,?,?,'planned','Synthetic',?,?)",record,w,firm,form,'Synthetic',period,record,'2026-01','2026-02-25',initial,w==='w'?'owner':'peer');
   if(prepared)await run("UPDATE declaration_work SET state='prepared',declaration_doc=?,revision=? WHERE id=?",d.id,revision,record);
   return {client:firm,record,revision,document:d?.id||crypto.randomUUID(),confirm:true};
  };
  const d=await doc(),body=await declaration(d);
  // Unique original hashes within each firm are required by production schema.
  const alt=Buffer.concat([xml,Buffer.from('\n')]),other=await doc({bytes:alt,firm:'second'}),foreign=await doc({firm:'foreign',w:'peerw'});
  const cross=await declaration(other,{firm:'second'}),peerBody=await declaration(foreign,{firm:'foreign',w:'peerw'});
  const receipt=await doc({bytes:Buffer.from('SYNTHETIC RECEIPT'),mime:'application/pdf'});
  const planned=await declaration(null,{prepared:false}),nonD406=await declaration(d,{form:'D300'});
  let heads=0,gets=0,hook=null;
  const bucket={head:async key=>{heads++;return files.head(key)},get:async (...args)=>{gets++;const o=await files.get(...args);if(hook)await hook();return o}};
  const call=async(input=body,{who=owner,token=tokens.get(who),code=200,method='POST',path='/api/saft-source/inspect',raw,storage=bucket}={})=>{
   const headers={'Content-Type':'application/json'};if(token)headers.Cookie='harvest_session='+token;
   const req=new Request('http://127.0.0.1'+path,{method,headers,body:method==='POST'?(raw??JSON.stringify(input)):undefined});
   let res;try{res=await handleSaftSource(req,{DB:db,FILES:storage},who,h)}catch(e){res=h.json({error:e.message},e.status||500)}
   assert.equal(res.status,code,await res.clone().text());return res.json();
  };
  const snapshot=async()=>({
   documents:await all('SELECT * FROM documents ORDER BY id'),
   declarations:await all('SELECT * FROM declaration_work ORDER BY id'),
   history:await all('SELECT * FROM declaration_history ORDER BY id'),
   audit:await all('SELECT * FROM audit ORDER BY id'),
   sessions:await all('SELECT * FROM sessions ORDER BY hash'),
   objects:(await files.list()).objects.map(o=>[o.key,o.etag,o.version]).sort()
  });
  const before=await snapshot(),result=await call();
  assert.equal(result.client,body.client);assert.equal(result.document,body.document);assert.equal(result.revision,body.revision);assert.equal(result.sha256,d.digest);assert.equal(result.byte_length,xml.length);
  assert.equal(result.official_validation,'not_run');assert.equal(result.company_match,true);assert.equal(result.period_match,true);
  assert.equal(result.metadata.sections.Header,1);assert.equal(result.metadata.sections.MasterFiles,1);
  assert.equal(result.ledger_control.status,'not_calculated');
  assert.doesNotMatch(JSON.stringify(result),/SYNTHETIC PRIVATE NAME|12345678/);
  assert.deepEqual(await snapshot(),before);
  // Reuse the production handler and exact D1/R2 original with real field
  // paths. Fixtures are synthetic; no authority or external user data.
  const ledgerXml=Buffer.from(xml.toString().replace('<MasterFiles/>','<MasterFiles><GeneralLedgerAccounts><Account><AccountID>private-ledger-test1</AccountID><OpeningDebitBalance>0</OpeningDebitBalance><ClosingDebitBalance>10.01</ClosingDebitBalance></Account><Account><AccountID>private-ledger-test2</AccountID><OpeningCreditBalance>0</OpeningCreditBalance><ClosingCreditBalance>10.01</ClosingCreditBalance></Account></GeneralLedgerAccounts></MasterFiles>').replace('<GeneralLedgerEntries/>','<GeneralLedgerEntries><NumberOfEntries>1</NumberOfEntries><TotalDebit>10.01</TotalDebit><TotalCredit>10.01</TotalCredit><Journal><Transaction><GLPostingDate>2026-01-22</GLPostingDate><TransactionLine><AccountID>private-ledger-test1</AccountID><DebitAmount><Amount>10.01</Amount></DebitAmount></TransactionLine><TransactionLine><AccountID>private-ledger-test2</AccountID><CreditAmount><Amount>10.01</Amount></CreditAmount></TransactionLine></Transaction></Journal></GeneralLedgerEntries>'));
  const ledgerDoc=await doc({bytes:ledgerXml}),ledgerBody=await declaration(ledgerDoc);
  const ledgerBefore=await snapshot(),ledgerResult=await call(ledgerBody);
  assert.equal(ledgerResult.ledger_control.status,'calculated');assert.equal(ledgerResult.ledger_control.total_debit.calculated,'10.01');assert.equal(ledgerResult.ledger_control.account_differences,0);assert.equal(ledgerResult.sha256,ledgerDoc.digest);assert.doesNotMatch(JSON.stringify(ledgerResult),/private-ledger-test/);assert.deepEqual(await snapshot(),ledgerBefore);
  // Rebaseline for existing no-mutation assertions.
  Object.assign(before,ledgerBefore);

  const initialGets=gets,initialHeads=heads;
  await call(body,{who:null,code:401});await call(body,{who:client,code:403});await call(body,{who:staff,code:403});await call(body,{who:{...staff,role:'accountant'},token:tokens.get(staff),code:403});
  await call(body,{who:peer,code:404});await call(peerBody,{code:404});await call({...body,client:'second'},{code:404});
  await call({...body,document:other.id},{code:409});await call({...body,document:receipt.id},{code:409});
  await call({...body,revision:crypto.randomUUID()},{code:409});await call(planned,{code:409});await call(nonD406,{code:409});
  await call({...body,confirm:false},{code:400});await call({...body,filename:'fake.xml'},{code:400});
  await call(body,{method:'GET',code:405});await call(body,{path:'/api/saft-source/inspect?x=1',code:405});
  await call(body,{raw:' '.repeat(1025),code:413});
  assert.equal(heads,initialHeads);assert.equal(gets,initialGets);assert.deepEqual(await snapshot(),before);
  assert.equal((await call(cross)).company_match,false);
  // Ordinary source failures are fixed errors, never raw XML or R2 exception.
  const malformed=await doc({bytes:Buffer.from('<!DOCTYPE x [<!ENTITY steal SYSTEM "https://example.invalid/secret">]><x>&steal;</x>')});
  const malformedBody=await declaration(malformed),bad=await call(malformedBody);
  assert.equal(bad.metadata,null);assert.equal(bad.official_validation,'not_run');assert.deepEqual(bad.issues,['xml']);assert.doesNotMatch(JSON.stringify(bad),/secret|example.invalid|steal/);
  const missing=await doc({bytes:Buffer.from('<missing/>'),storage:false});await call(await declaration(missing),{code:404});
  const wrongMime=await doc({bytes:Buffer.from('<wrong/>'),mime:'application/pdf'});await call(await declaration(wrongMime),{code:415});
  const wrongR2Mime=await doc({bytes:Buffer.from('<wrongR2/>'),r2mime:'text/xml'});await call(await declaration(wrongR2Mime),{code:415});
  const huge=await doc({bytes:Buffer.alloc(SAFT_SOURCE_LIMITS.bytes+1,65)}),hugeBody=await declaration(huge);
  const getsBeforeHuge=gets;await call(hugeBody,{code:413});assert.equal(gets,getsBeforeHuge);
  await put(d.key,Buffer.alloc(xml.length,65));await call(body,{code:409});await put(d.key,xml);
  await run("UPDATE documents SET object_key=? WHERE id=?",foreign.key,d.id);
  const headsBeforeKey=heads;await call(body,{code:409});assert.equal(heads,headsBeforeKey);
  await run("UPDATE documents SET object_key=? WHERE id=?",d.key,d.id);
  await run("UPDATE documents SET status='rejected' WHERE id=?",d.id);await call(body,{code:409});await run("UPDATE documents SET status='review' WHERE id=?",d.id);
  // Simulate concurrent valid declaration revision change after a real GET.
  const newRevision=crypto.randomUUID();
  hook=()=>run('UPDATE declaration_work SET revision=? WHERE id=?',newRevision,body.record);
  await call(body,{code:409});hook=null;
  const current={...body,revision:newRevision},afterRace=await snapshot();
  assert.equal((await call(current)).official_validation,'not_run');assert.deepEqual(await snapshot(),afterRace);
  // Revocation during read fails closed, even if the upstream worker had
  // already authenticated the original owner before dispatch.
  hook=()=>run('DELETE FROM sessions WHERE hash=?',sha(tokens.get(owner)));
  await call(current,{code:409});hook=null;
  await call(current,{code:403});
 }finally{await mf.dispose()}
});
