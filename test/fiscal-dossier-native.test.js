import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {SAFT_SOURCE_NAMESPACE} from '../src/saft-source-model.js';
import {fiscalCatalogFresh,FISCAL_DOSSIER_CATALOG} from '../src/fiscal-dossier-catalog.js';
test('catalogue is source-dated, not legal applicability or current schema certification',()=>{
 assert.equal(fiscalCatalogFresh('2026-12-28'),true);assert.equal(fiscalCatalogFresh('2027-01-27'),true);assert.equal(fiscalCatalogFresh('2027-01-28'),false);assert.equal(fiscalCatalogFresh('2026-12-27'),false);
 assert.ok(FISCAL_DOSSIER_CATALOG.some(x=>x.form==='D394'&&x.profile_status==='structural'&&x.source_note.includes('d394_20250917.xml')&&x.source_note.includes('inspecție antet')));assert.ok(FISCAL_DOSSIER_CATALOG.every(x=>x.source_url.startsWith('https://static.anaf.ro/')));
});
test('Native fiscal dossier: actual owner registration, original and validator seals, all five scoped checks, role and tenant isolation',{timeout:90000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'dossier-native-db'},r2Buckets:{FILES:'dossier-native-files'},host:'127.0.0.1',port:0}));
 try{
  const DB=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),secret='synthetic-dossier-bootstrap-42',origin='http://127.0.0.1:8127',env={DB,FILES,BOOTSTRAP_SECRET:secret,TOKEN_ENCRYPTION_KEY:'synthetic_'.repeat(5)};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>DB.prepare(s)));
  let ip=0;const call=async(path,{body,cookie,code=200}={})=>{const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++ip%250+1)};if(cookie)headers.Cookie=cookie;if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}const r=await worker.fetch(new Request(origin+'/api'+path,{method:body?'POST':'GET',headers,body}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r;};
  const j=async(path,opts)=> (await call(path,opts)).json(),password='Synthetic-dossier-42',session=r=>r.headers.get('set-cookie').split(';')[0];
  await call('/setup',{body:{workspace:'Synthetic bootstrap',name:'Bootstrap',username:'dossier-bootstrap',email:'bootstrap@example.invalid',secret,password}});
  const signup=async username=>session(await call('/register',{body:{username,workspace:'Cabinet '+username,name:'Synthetic owner',password,password_confirmation:password,pilot_ack:true}}));
  const owner=await signup('dossier-owner'),foreign=await signup('dossier-peer');
  const add=async(cui,cookie)=>(await j('/clients',{cookie,body:{name:'Synthetic firm',cui},code:201})).client;
  const firm=await add('87654321',owner),other=await add('87654322',owner);await add('87654323',foreign);
  const month='2026-12',base='/fiscal-dossier',query='?client='+firm.id+'&month='+month;
  const list=()=>j('/declaration-work?'+new URLSearchParams({client:firm.id,month}),{cookie:owner});
  const upload=async(client,name,mime,content,kind='other',intake=month)=>{const f=new FormData();f.set('client_id',client);f.set('kind',kind);f.set('period',intake);f.set('file',new File([content],name,{type:mime}));return j('/documents',{cookie:owner,body:f,code:201});};
  const create=async(form,variant='initiala',period=month)=>{const x=await j('/declaration-work/create',{cookie:owner,code:201,body:{client:firm.id,form_code:form,title:form,report_period:period,variant,work_month:month,due_date:'2027-01-25',note:'Synthetic reference',confirm:true}});return (await list()).records.find(r=>r.id===x.id);};
  const prepare=async(r,doc)=>{await j('/declaration-work/update',{cookie:owner,code:201,body:{client:firm.id,record:r.id,revision:r.revision,state:'prepared',due_date:r.due_date,declaration_doc:doc.id,receipt_doc:'',index_ref:'',note:'Synthetic manual',confirm:true}});return (await list()).records.find(x=>x.id===r.id);};
  const inspect=(r,doc,role='declaration',code=201,cookie=owner)=>j(base+'/inspect',{cookie,code,body:{client:firm.id,record:r.id,revision:r.revision,document:doc.id,role,confirm:true}});
  const check=(r,kind,control=null,code=200)=>j(base+'/check',{cookie:owner,code,body:{client:firm.id,record:r.id,revision:r.revision,kind,control,confirm:true}});
  const xml=(cui,periodMonth='12')=>'<declaratie100 xmlns="mfp:anaf:dgti:d100:declaratie:v2" an="2026" luna="'+periodMonth+'" cui="'+cui+'"/>';
  const d=await upload(firm.id,'d100.xml','application/xml',xml(firm.cui)),wrong=await upload(firm.id,'d100-wrong.xml','application/xml',xml('12345678','11')),cross=await upload(other.id,'other.xml','application/xml',xml(other.cui)),report=await upload(firm.id,'validator.pdf','application/pdf','%PDF-1.4\nSynthetic report\n%%EOF');
  let r=await prepare(await create('D100'),d);
  await call(base+query,{code:401});await call(base+query,{cookie:foreign,code:404});
  const invite=(await j('/invite',{cookie:owner,body:{client_id:firm.id}})).link,portal=session(await call('/invite/redeem',{body:{code:new URL(invite).hash.split('=')[1],username:'dossier-client',name:'Synthetic client',password}}));
  await call(base+query,{cookie:portal,code:403});
  await inspect(r,cross,'declaration',409);await inspect({...r,revision:crypto.randomUUID()},d,'declaration',409);
  const a=await inspect(r,d);assert.equal(a.result.status,'recognized');assert.equal(a.result.period,month);assert.equal(a.result.cui,firm.cui);assert.equal(a.result.official_validation,'not_run');
  const again=await inspect(r,d);assert.equal(again.id,a.id);
  const vd={client:firm.id,record:r.id,revision:r.revision,document:d.id,source_version:a.original.source_version,result:'reported_pass',tool:'DUKIntegrator (declared)',tool_version:'synthetic',checked_on:'2026-12-01',reference:'Manual external report',evidence_document:report.id,confirm:true};
  await call(base+'/validation',{cookie:owner,code:409,body:{...vd,evidence_document:cross.id}});
  await j(base+'/validation',{cookie:owner,code:201,body:vd});
  assert.equal((await list()).records.find(x=>x.id===r.id).state,'prepared');
  const second=await prepare(await create('D100','rectificativa'),wrong),bad=await inspect(second,wrong);assert.equal(bad.result.status,'rejected');assert.ok(bad.result.issues.some(x=>x.code==='expected-cui-mismatch'));assert.ok(bad.result.issues.some(x=>x.code==='expected-period-mismatch'));
  await call(base+'/validation',{cookie:owner,code:409,body:{...vd,record:second.id,revision:second.revision,document:wrong.id,source_version:bad.original.source_version}});
  const receiptSource=await upload(firm.id,'d100-receipt-case.xml','application/xml',xml(firm.cui)+'\n'),receiptDoc=await upload(firm.id,'receipt.pdf','application/pdf','%PDF-1.4\nSynthetic distinct receipt\n%%EOF');
  let receiptRecord=await prepare(await create('D100','receipt-case'),receiptSource);
  await j('/declaration-work/update',{cookie:owner,code:201,body:{client:firm.id,record:receiptRecord.id,revision:receiptRecord.revision,state:'submitted',due_date:receiptRecord.due_date,declaration_doc:receiptSource.id,receipt_doc:'',index_ref:'Synthetic index',note:'External submission declared in fixture',confirm:true}});
  receiptRecord=(await list()).records.find(x=>x.id===receiptRecord.id);
  await j('/declaration-work/update',{cookie:owner,code:201,body:{client:firm.id,record:receiptRecord.id,revision:receiptRecord.revision,state:'accepted',due_date:receiptRecord.due_date,declaration_doc:receiptSource.id,receipt_doc:receiptDoc.id,index_ref:'Synthetic index',note:'Manual receipt fixture',confirm:true}});
  receiptRecord=(await list()).records.find(x=>x.id===receiptRecord.id);
  const receiptObserved=await inspect(receiptRecord,receiptDoc,'receipt');assert.equal(receiptObserved.result.scope,'container-only');assert.equal(receiptObserved.result.status,'container_only');assert.equal(receiptObserved.result.official_validation,'not_run');
  await inspect(receiptRecord,receiptSource,'receipt',409);
  assert.equal((await list()).records.find(x=>x.id===receiptRecord.id).state,'accepted');
  const initial=await j(base+query,{cookie:owner});assert.equal(initial.records.find(x=>x.id===r.id).validation.result,'reported_pass');assert.equal(initial.records.find(x=>x.id===r.id).inspection.original_current,'not_rechecked');
  const storage=(await FILES.list()).objects.find(x=>x.key.endsWith('/'+d.id));const obj=await FILES.get(storage.key),bytes=await obj.arrayBuffer();await FILES.put(storage.key,new Uint8Array(bytes.byteLength).fill(65),{httpMetadata:{contentType:'application/xml'}});await inspect(r,d,'declaration',409);await FILES.put(storage.key,bytes,{httpMetadata:{contentType:'application/xml'}});
  // D406: two independently linked, explicitly inspected segments: one gap then coverage.
  const saftXml=(n,total)=>'<AuditFile xmlns="'+SAFT_SOURCE_NAMESPACE+'"><Header><AuditFileVersion>2.4.9</AuditFileVersion><AuditFileCountry>RO</AuditFileCountry><AuditFileDateCreated>2026-12-28</AuditFileDateCreated><Company><RegistrationNumber>RO'+firm.cui+'</RegistrationNumber></Company><DefaultCurrencyCode>RON</DefaultCurrencyCode><SelectionCriteria><SelectionStartDate>2026-12-01</SelectionStartDate><SelectionEndDate>2026-12-31</SelectionEndDate></SelectionCriteria><SegmentIndex>'+n+'</SegmentIndex><TotalSegmentsInsequence>'+total+'</TotalSegmentsInsequence></Header><MasterFiles/><SourceDocuments/></AuditFile>';
  const s1=await upload(firm.id,'saft-1.xml','application/xml',saftXml(1,2)),s2=await upload(firm.id,'saft-2.xml','application/xml',saftXml(2,2));
  const sr1=await prepare(await create('D406','segment-1'),s1),sr2=await prepare(await create('D406','segment-2'),s2);
  await inspect(sr1,s1);const gap=await check(sr1,'d406_segments');assert.deepEqual(gap.summary.missing_indices,[2]);
  await inspect(sr2,s2);const complete=await check(sr1,'d406_segments');assert.deepEqual(complete.summary.missing_indices,[]);assert.equal(complete.summary.comparable_count,2);
  const sections=await check(sr1,'d406_sections',{expected_sections:['MasterFiles','GeneralLedgerEntries']});assert.ok(sections.findings.some(x=>x.code==='expected_section_not_observed'));
  const s2key=(await FILES.list()).objects.find(x=>x.key.endsWith('/'+s2.id)).key;await FILES.delete(s2key);assert.ok((await check(sr1,'d406_segments')).findings.some(x=>x.code==='source_not_currently_confirmed'));
  // VAT invoice cutoff and independent counterparty control use approved local data, never taxes.
  const inv=await upload(firm.id,'invoice.xml','application/xml',readFileSync(new URL('./sample-invoice.xml',import.meta.url)),'invoice','2026-11');
  const invData=(await j('/documents/'+inv.id,{cookie:owner})).document.data;invData.lines[0].account='628';invData.reverse='no';invData.cashVAT='no';
  await j('/documents/'+inv.id+'/approve',{cookie:owner,body:{data:invData,confirm:true}});
  const d300=await create('D300'),d394=await create('D394');
  const cutoff=await check(d300,'invoice_cutoff');assert.ok(cutoff.rows.some(x=>x.id===inv.id));assert.ok(cutoff.findings.length);
  const counter=await check(d394,'invoice_counterparties',[{direction:'purchase',party_id:'RO:12345678',currency:'RON',count:1,net_cents:10000,vat_cents:2100,gross_cents:12100}]);assert.equal(counter.summary.included_count,1);assert.equal(counter.summary.comparable_group_count,1);
  // Actual payroll source/hand-off controls via existing evidence, pseudonymous only.
  const d112=await create('D112'),employee=await j('/payroll-inputs/employees',{cookie:owner,code:201,body:{client:firm.id,confirm:true,data:{contract_start:'2026-12-01',contract_end:null,daily_minutes:480}}});
  await j('/payroll-inputs/monthly-time',{cookie:owner,code:201,body:{client:firm.id,employee_id:employee.id,employee_version:employee.version,confirm:true,data:{month,worked_minutes:1000,absence_minutes:0}}});
  let py=await j('/payroll-evidence?'+new URLSearchParams({client:firm.id,month}),{cookie:owner});
  await j('/payroll-evidence/absence',{cookie:owner,body:{client:firm.id,month,employee_id:employee.id,source_hash:py.source_hash,version:0,leave_minutes:0,other_minutes:0,confirm:true}});
  py=await j('/payroll-evidence?'+new URLSearchParams({client:firm.id,month}),{cookie:owner});
  const hand=await j('/payroll-evidence/handoff',{cookie:owner,code:201,body:{client:firm.id,month,source_hash:py.source_hash,confirm:true}});
  await j('/payroll-evidence/handoff/'+hand.id+'/sign',{cookie:owner,body:{source_hash:py.source_hash,confirm:true}});
  const payroll=await check(d112,'d112_handoffs');assert.equal(payroll.summary.months_with_current_signed_handoff,1);assert.equal(payroll.official_validation,'not_run');
  assert.equal(JSON.stringify(payroll).includes(employee.id),false);
  await check(d112,'d406_segments',null,400);
  // No filing states or stored invoice totals mutated by the fiscal checks.
  assert.equal((await list()).records.find(x=>x.id===r.id).state,'prepared');
  assert.deepEqual((await DB.prepare('PRAGMA foreign_key_check').all()).results,[]);
 }finally{await mf.dispose()}
});
