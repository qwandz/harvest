// Owner-private source observations and scoped readiness projections. No filings,
// statutory tax calculations, authority access or formal accounting entries.
import {readBoundedBytes,readBoundedJSON} from './request-limits.js';
import {accountingDay,validPeriod,validDueDate} from './workflow.js';
import {inspectSaftSource,SAFT_SOURCE_LIMITS} from './saft-source-model.js';
import {preflightAnafDeclaration,inspectD390Arithmetic} from './anaf-form-preflight.js';
import {projectFiscalDossier,fiscalDossierRange} from './fiscal-dossier-model.js';
import {FISCAL_DOSSIER_CATALOG,fiscalCatalogFresh,ANAF_DECLARATION_INDEX,ANAF_FORM_GUIDE,ANAF_DUK} from './fiscal-dossier-catalog.js';
import {scopedInvoiceEvidence} from './invoice-evidence.js';
import {d394Candidates,d394Review,D394_RATE_SOURCE} from './d394-reviewed-evidence.js';
import {handlePayrollEvidence} from './payroll-evidence.js';
const BASE='/api/fiscal-dossier',MAX_RECORDS=50,MAX_SAFT=12,MAX_INVOICES=500,MAX_BYTES=2*1024*1024;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const segment=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const exact=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===keys.length&&keys.every(k=>Object.hasOwn(b,k));
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(v);
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
const docStamp="json_array(d.id,d.workspace_id,d.client_id,d.name,d.mime,d.kind,d.status,d.sha256,d.object_key,d.source,d.uploader,d.intake_period,d.updated_at,d.bank_revision)";
const docCols="d.id,d.name,d.mime,d.kind,d.status,d.sha256,d.object_key,d.source,d.uploader,d.intake_period,"+docStamp+" AS db_stamp";
const validDoc="d.kind='other' AND d.status<>'rejected' AND d.mime IN ('application/xml','application/pdf','text/xml')";
const docGuard="EXISTS(SELECT 1 FROM documents d WHERE d.id=? AND d.workspace_id=? AND d.client_id=? AND "+validDoc+" AND "+docStamp+"=?)";
const recordGuard="EXISTS(SELECT 1 FROM declaration_work r JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id WHERE r.id=? AND r.workspace_id=? AND r.client_id=? AND r.revision=? AND c.cui=? AND CASE ? WHEN 'receipt' THEN r.receipt_doc ELSE r.declaration_doc END=?)";
const headStamp=o=>o?JSON.stringify([o.etag??null,o.version??null,o.size??null,o.httpMetadata?.contentType??null,o.httpMetadata?.contentEncoding??null]):null;
const headValid=(o,row,max)=>o&&Number.isSafeInteger(o.size)&&o.size>0&&o.size<=max&&typeof o.etag==='string'&&o.etag&&typeof o.version==='string'&&o.version&&o.httpMetadata?.contentType===row.mime&&!o.httpMetadata.contentEncoding;
const jsonParse=s=>{try{return JSON.parse(s)}catch{return null}};
const kindForm={d406_segments:['D406'],invoice_cutoff:['D300','D394'],invoice_counterparties:['D394'],d112_handoffs:['D112'],d406_sections:['D406']};
const cancel=async(o)=>{try{await o?.body?.cancel()}catch{}};
export async function handleFiscalDossier(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const sessionHash=await h.sha(h.tokenFrom(req)),sa=()=>[sessionHash,u.id,h.now(),u.workspace_id],ws=u.workspace_id;
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS allowed WHERE '+owner,...sa()))throw h.err(403,'Doar proprietarul cabinetului are acces.');};
 const reply=async(value,status=200)=>{await live();return h.json(value,status)};
 const strict=keys=>h.ok([...q.keys()].every(k=>keys.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
 const checkClient=async(client)=>{h.ok(segment(client),'Alege firma.');return h.checkClient(env,u,client)};
 const record=async(client,id)=>{const r=await h.first(env,'SELECT r.*,c.cui AS client_cui FROM declaration_work r JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id WHERE r.workspace_id=? AND r.client_id=? AND r.id=?',ws,client,id);if(!r)throw h.err(404,'Fișă inexistentă.');return r};
 const getDoc=(client,id)=>h.first(env,'SELECT '+docCols+' FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND '+validDoc,ws,client,id);
 const latest=(client,id,role)=>h.first(env,'SELECT * FROM fiscal_dossier_inspections WHERE workspace_id=? AND client_id=? AND record_id=? AND role=? ORDER BY created_at DESC,rowid DESC LIMIT 1',ws,client,id,role);
 const latestVal=(client,id)=>h.first(env,'SELECT * FROM fiscal_dossier_validations WHERE workspace_id=? AND client_id=? AND record_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1',ws,client,id);
 const sameRecord=(a,b)=>a.id===b.id&&a.revision===b.revision&&a.client_cui===b.client_cui&&a.declaration_doc===b.declaration_doc&&a.receipt_doc===b.receipt_doc;
 async function observedOriginal(client,row,{read=true,max=MAX_BYTES}={}){
  if(!row||row.object_key!==ws+'/'+client+'/'+row.id||!hash(row.sha256))throw h.err(409,'Identitatea originalului nu poate fi verificată.');
  let head;try{head=await env.FILES.head(row.object_key)}catch{}
  if(!head)throw h.err(409,'Original indisponibil în stocarea privată.');
  if(!headValid(head,row,max))throw h.err(413,'Metadatele sau dimensiunea originalului nu permit inspecția locală.');
  const hs=headStamp(head),source_version=await h.sha(JSON.stringify([row.db_stamp,hs])),result={document_id:row.id,mime:row.mime,sha256:row.sha256,source_version,size:head.size,head_stamp:hs,db_stamp:row.db_stamp};
  if(!read)return result;
  let obj;try{obj=await env.FILES.get(row.object_key,{onlyIf:{etagMatches:head.etag},range:{offset:0,length:head.size}})}catch{}
  if(!obj?.body||headStamp(obj)!==hs){await cancel(obj);throw h.err(409,'Originalul s-a modificat.');}
  let bytes;try{bytes=await readBoundedBytes({headers:new Headers({'Content-Length':String(head.size)}),body:obj.body},max,h.err)}catch(e){if(e.status===413)throw e;throw h.err(409,'Original incomplet.');}
  if(bytes.byteLength!==head.size||await h.sha(bytes)!==row.sha256)throw h.err(409,'SHA-256 al originalului nu corespunde documentului.');
  if(headStamp(await env.FILES.head(row.object_key))!==hs||(await getDoc(client,row.id))?.db_stamp!==row.db_stamp)throw h.err(409,'Metadatele originalului s-au modificat.');
  return {...result,bytes};
 }
 const publicOriginal=({document_id,mime,sha256,source_version,size})=>({document_id,mime,sha256,source_version,size});
 function publicInspection(i,row,r,cuiHash){return i?{id:i.id,record_revision:i.record_revision,document_id:i.document_id,source_version:i.source_version,source_sha256:i.source_sha256,created_at:i.created_at,result:jsonParse(i.result),metadata_current:!!row&&row.id===i.document_id&&row.db_stamp===i.db_stamp&&r.revision===i.record_revision&&i.company_cui_hash===cuiHash,original_current:'not_rechecked'}:null}
 function publicDoc(row){return row?{id:row.id,name:row.name,mime:row.mime,status:row.status,intake_period:row.intake_period}:null}
 const audit=(event,id)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),ws,u.id,event,id);
 async function saveInspection(r,row,role,o,result){
  const prior=await latest(r.client_id,r.id,role),cuiHash=await h.sha(String(r.client_cui));
  if(prior?.record_revision===r.revision&&prior.company_cui_hash===cuiHash&&prior.source_version===o.source_version&&prior.result===JSON.stringify(result))return prior.id;
  const id=h.uuid(),guard=[r.id,ws,r.client_id,r.revision,r.client_cui,role,row.id,row.id,ws,r.client_id,row.db_stamp];
  const stmt=h.sql(env,'INSERT INTO fiscal_dossier_inspections(id,workspace_id,client_id,record_id,record_revision,role,document_id,source_sha256,source_version,company_cui_hash,db_stamp,head_stamp,result,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+recordGuard+' AND '+docGuard,id,ws,r.client_id,r.id,r.revision,role,row.id,row.sha256,o.source_version,cuiHash,row.db_stamp,o.head_stamp,JSON.stringify(result),u.id,...sa(),...guard);
  try{await env.DB.batch([stmt,audit('fiscal.dossier_inspected',id)])}catch(e){if(/fiscal_dossier_guard/.test(String(e.message)))throw h.err(409,'Limită sau surse modificate.');throw e}
  if(!await h.first(env,'SELECT id FROM fiscal_dossier_inspections WHERE id=? AND workspace_id=?',id,ws))throw h.err(409,'Fișa sau sesiunea s-au modificat.');
  return id;
 }
 async function inspectResult(r,row,role,o){
  const isXml=row.mime==='application/xml'||row.mime==='text/xml';
  if(!isXml){const pdf=String.fromCharCode(...o.bytes.slice(0,5))==='%PDF-';return {status:pdf?'container_only':'rejected',scope:'container-only',form:null,profile:null,period:null,cui:null,official_validation:'not_run',issues:[{code:pdf?'pdf_container':'pdf_header',message:pdf?'Antet PDF prezent; nu s-a inspectat formularul, XML-ul încorporat, semnătura sau recipisa.':'Antetul PDF lipsește.'}]};}
  if(role==='receipt')return {status:'container_only',scope:'container-only',form:null,profile:null,period:null,cui:null,official_validation:'not_run',issues:[{code:'receipt_not_interpreted',message:'Original XML verificat ca octeți; starea recipisei, semnătura și conținutul nu sunt interpretate.'}]};
  if(r.form_code==='D406'){
   try{const saft=await inspectSaftSource(o.bytes,{clientCui:r.client_cui,reportPeriod:r.report_period});return {status:'recognized',scope:'structural-only',form:'D406',profile:{namespace:saft.namespace},period:null,cui:null,official_validation:'not_run',saft,issues:saft.issues.map(code=>({code,message:code}))};}
   catch(e){return {status:'rejected',scope:'structural-only',form:'D406',profile:null,period:null,cui:null,official_validation:'not_run',issues:[{code:'saft_source',message:'Structura sursei SAF-T nu a putut fi inspectată local.'}]};}
  }
  if(!['D100','D112','D300','D390','D394'].includes(r.form_code))return {status:'unsupported',scope:'structural-only',form:null,profile:null,period:null,cui:null,official_validation:'not_run',issues:[{code:'profile_not_supported',message:'Formularul are referință oficială, dar nu are profil structural local verificat.'}]};
  let xml;try{xml=new TextDecoder('utf-8',{fatal:true}).decode(o.bytes)}catch{return {status:'rejected',scope:'structural-only',form:null,profile:null,period:null,cui:null,official_validation:'not_run',issues:[{code:'encoding',message:'Sursa XML nu este UTF-8 valid.'}]};}
  const monthly=validPeriod(r.report_period),result=preflightAnafDeclaration(xml,{expectedForm:r.form_code,expectedCui:r.client_cui,...(monthly?{expectedPeriod:r.report_period}:{})});
  if(!monthly)result.issues.push({code:'period_not_comparable',message:'Perioada din fișă nu este o lună calendaristică; nu deducem echivalența cu lunile XML.'});
  return {...result,official_validation:'not_run',...(r.form_code==='D390'&&monthly&&result.status==='recognized'?{d390_arithmetic:inspectD390Arithmetic(xml,{expectedCui:r.client_cui,expectedPeriod:r.report_period})}:{})};
 }
 await live();
 if(m==='GET'&&p===BASE){
  strict(['client','month']);const client=q.get('client'),month=q.get('month'),firm=await checkClient(client);h.ok(validPeriod(month),'Alege luna de lucru.');
  const list=await h.all(env,'SELECT id,revision,form_code,title,report_period,work_month,variant,due_date,state,index_ref,declaration_doc,receipt_doc FROM declaration_work WHERE workspace_id=? AND client_id=? AND work_month=? ORDER BY due_date,form_code,variant,id LIMIT ?',ws,client,month,MAX_RECORDS+1);
  if(list.length>MAX_RECORDS)throw h.err(409,'Limita de fișe a lunii este depășită; nu afișăm dosarul parțial.');
  // Load linked originals and latest observations with bounded sets, no R2 reads on list.
  const ids=JSON.stringify(list.map(x=>x.id)),docs=await h.all(env,'SELECT '+docCols+' FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND '+validDoc+' AND d.id IN (SELECT declaration_doc FROM declaration_work WHERE id IN (SELECT value FROM json_each(?)) UNION SELECT receipt_doc FROM declaration_work WHERE id IN (SELECT value FROM json_each(?)))',ws,client,ids,ids);
  const ins=await h.all(env,'SELECT i.* FROM fiscal_dossier_inspections i WHERE workspace_id=? AND client_id=? AND record_id IN (SELECT value FROM json_each(?)) AND rowid=(SELECT j.rowid FROM fiscal_dossier_inspections j WHERE j.record_id=i.record_id AND j.role=i.role ORDER BY j.created_at DESC,j.rowid DESC LIMIT 1)',ws,client,ids);
  const vals=await h.all(env,'SELECT v.* FROM fiscal_dossier_validations v WHERE workspace_id=? AND client_id=? AND record_id IN (SELECT value FROM json_each(?)) AND rowid=(SELECT j.rowid FROM fiscal_dossier_validations j WHERE j.record_id=v.record_id ORDER BY j.created_at DESC,j.rowid DESC LIMIT 1)',ws,client,ids);
  const reportIds=JSON.stringify(vals.map(v=>v.report_doc)),reports=await h.all(env,'SELECT '+docCols+' FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND '+validDoc+' AND d.id IN (SELECT value FROM json_each(?))',ws,client,reportIds),cuiHash=await h.sha(String(firm.cui));
  const documents=await h.all(env,"SELECT id,name,mime,status,intake_period,CASE WHEN source='upload' AND uploader=? THEN 1 ELSE 0 END AS eligible_validator FROM documents d WHERE workspace_id=? AND client_id=? AND "+validDoc+' ORDER BY created_at DESC,id LIMIT 101',u.id,ws,client);
  const records=list.map(r=>{const decl=docs.find(d=>d.id===r.declaration_doc),receipt=docs.find(d=>d.id===r.receipt_doc),di=ins.find(i=>i.record_id===r.id&&i.role==='declaration'),ri=ins.find(i=>i.record_id===r.id&&i.role==='receipt'),v=vals.find(x=>x.record_id===r.id);
   return {...r,declaration:publicDoc(decl),receipt:publicDoc(receipt),inspection:publicInspection(di,decl,r,cuiHash),receipt_inspection:publicInspection(ri,receipt,r,cuiHash),validation:v?{id:v.id,result:v.result,tool:v.tool,tool_version:v.tool_version,checked_on:v.checked_on,reference:v.reference,evidence_document:v.report_doc,created_at:v.created_at,record_revision:v.record_revision,metadata_current:v.record_revision===r.revision&&di?.id===v.inspection_id&&di?.company_cui_hash===cuiHash&&di?.db_stamp===decl?.db_stamp&&reports.find(x=>x.id===v.report_doc)?.db_stamp===v.report_db_stamp,original_current:'not_rechecked',official_validation:'not_run'}:null};
  });
  const dup=(key)=>{const values=new Map();for(const r of records){const x=r[key];if(x)values.set(x,(values.get(x)||0)+1)}return records.filter(r=>r[key]&&values.get(r[key])>1).map(r=>r.id)};
  const check=(id,label,record_ids,detail)=>({id,label,status:record_ids.length?'attention':'observed',detail,record_ids});
  const checks=[
   check('missing_original','Original asociat lipsă',records.filter(r=>['prepared','submitted','accepted','rejected'].includes(r.state)&&!r.declaration).map(r=>r.id),'Doar fișe salvate; nu stabilește obligația fiscală.'),
   check('missing_receipt','Recipisă asociată lipsă',records.filter(r=>['accepted','rejected'].includes(r.state)&&!r.receipt).map(r=>r.id),'Nu confirmă acceptarea de către autoritate.'),
   check('reused_index','Index declarat reutilizat',dup('index_ref'),'Aceeași referință declarată în fișe distincte din luna de lucru; verifică manual.'),
   check('reused_declaration','Original reutilizat',dup('declaration_doc'),'Posibilă asociere repetată, nu deducere fiscală.'),
   check('reused_receipt','Recipisă reutilizată',dup('receipt_doc'),'Posibilă asociere repetată, nu interpretarea recipisei.')
  ];
  const today=accountingDay();
  return reply({client:{id:firm.id,name:firm.name,cui:firm.cui},month,today,records,catalog:FISCAL_DOSSIER_CATALOG,catalog_fresh:fiscalCatalogFresh(today),official_links:{index:ANAF_DECLARATION_INDEX,guide:ANAF_FORM_GUIDE,duk:ANAF_DUK},checks,documents:documents.slice(0,100).map(d=>({...d,eligible_validator:!!d.eligible_validator})),documents_truncated:documents.length>100});
 }
 if(m!=='POST'||!['/inspect','/validation','/check','/d394-preview','/d394-review'].some(s=>p===BASE+s)||url.search)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'fiscal-dossier-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,p===BASE+'/d394-review'?128*1024:48000);
 h.ok(b?.confirm===true&&segment(b.client)&&uuid(b.record)&&uuid(b.revision),'Confirmă firma, fișa și revizia.');
 const firm=await checkClient(b.client),r=await record(b.client,b.record);
 if(r.revision!==b.revision)throw h.err(409,'Fișa s-a modificat.');
 if(p===BASE+'/d394-preview'||p===BASE+'/d394-review'){
  const review=p.endsWith('/d394-review');
  h.ok(exact(b,review?['client','record','revision','confirm','source_hash','selected','normal_vat_confirmed','control']:['client','record','revision','confirm'])&&r.form_code==='D394'&&r.state!=='not_required','Alege fișa D394 aplicabilă.');
  const range=fiscalDossierRange(r.report_period);
  h.ok(range.from>='2025-08-01','Profilul sursă D394 v5 nu acoperă integral intervalul selectat.');
  const load=()=>scopedInvoiceEvidence(env,u,h,firm,range.from,range.to,r.report_period,{rateEvidence:true});
  const src=await load(),sourceHash=await h.sha(JSON.stringify([r.id,r.revision,r.client_cui,D394_RATE_SOURCE.revision,src]));
  let preview,output;
  try{preview=d394Candidates(src)}catch(e){throw h.err(409,e.message)}
  if(review){
   if(b.source_hash!==sourceHash)throw h.err(409,'Facturile sau versiunea sursă s-au modificat. Reîncarcă lotul.');
   h.ok(b.normal_vat_confirmed===true,'Confirmă regimul normal, categoria partenerului și perioada pentru facturile selectate.');
   try{output=d394Review(preview,b.selected,b.control)}catch(e){throw h.err(400,e.message)}
  }
  const current=await load();
  if(await h.sha(JSON.stringify([r.id,r.revision,r.client_cui,D394_RATE_SOURCE.revision,current]))!==sourceHash||!sameRecord(r,await record(b.client,b.record)))throw h.err(409,'Fișa sau sursele s-au modificat.');
  return reply({client:{id:firm.id,cui:firm.cui},record:r.id,revision:r.revision,report_period:r.report_period,range,source_hash:sourceHash,source:D394_RATE_SOURCE,official_validation:'not_run',...(review?{review:output}:{preview})});
 }
 if(p===BASE+'/inspect'){
  h.ok(exact(b,['client','record','revision','document','role','confirm'])&&uuid(b.document)&&['declaration','receipt'].includes(b.role),'Confirmă originalul asociat.');
  if((b.role==='declaration'?r.declaration_doc:r.receipt_doc)!==b.document)throw h.err(409,'Documentul nu este originalul asociat în fișă.');
  const row=await getDoc(b.client,b.document);
  if(!row)throw h.err(404,'Original indisponibil.');
  const o=await observedOriginal(b.client,row,{max:r.form_code==='D406'&&b.role==='declaration'?Math.min(MAX_BYTES,SAFT_SOURCE_LIMITS.bytes):MAX_BYTES});
  const result=await inspectResult(r,row,b.role,o);
  if(!sameRecord(r,await record(b.client,b.record))||(await getDoc(b.client,row.id))?.db_stamp!==row.db_stamp||headStamp(await env.FILES.head(row.object_key))!==o.head_stamp)throw h.err(409,'Fișa sau originalul s-au modificat.');
  const id=await saveInspection(r,row,b.role,o,result);
  return reply({id,record:r.id,revision:r.revision,role:b.role,original:publicOriginal(o),result},201);
 }
 if(p===BASE+'/validation'){
  h.ok(exact(b,['client','record','revision','document','source_version','result','tool','tool_version','checked_on','reference','evidence_document','confirm'])&&uuid(b.document)&&uuid(b.evidence_document)&&hash(b.source_version)&&['reported_pass','reported_fail'].includes(b.result)&&clean(b.tool,120)&&clean(b.tool_version,80)&&validDueDate(b.checked_on)&&b.checked_on<=accountingDay()&&clean(b.reference,400),'Confirmă rezultatul extern, versiunea, data, referința și dovada distinctă.');
  if(r.form_code==='D406')throw h.err(409,'Pentru D406 folosește fluxul dedicat de dovezi SAF-T.');
  if(r.declaration_doc!==b.document||r.receipt_doc===b.evidence_document||b.document===b.evidence_document)throw h.err(409,'Dovada validatorului trebuie să fie un document distinct de declarație și recipisă.');
  const row=await getDoc(b.client,b.document),report=await getDoc(b.client,b.evidence_document),i=await latest(b.client,b.record,'declaration');
  if(!row||!report||report.source!=='upload'||report.uploader!==u.id||row.sha256===report.sha256||!i||i.record_revision!==r.revision||i.document_id!==row.id||i.source_version!==b.source_version||i.company_cui_hash!==await h.sha(String(r.client_cui)))throw h.err(409,'Reinspectează declarația și alege dovada externă originală încărcată de proprietar.');
  const localStatus=jsonParse(i.result)?.status;
  if(!['recognized','unsupported','rejected','container_only'].includes(localStatus))throw h.err(409,'Observație locală nevalidă.');
  if(b.result==='reported_pass'&&localStatus==='rejected')throw h.err(409,'Sursa respinsă local nu poate fi marcată cu rezultat extern favorabil aici; corectează originalul sau consemnează erorile.');
  const o=await observedOriginal(b.client,row),v=await observedOriginal(b.client,report);
  if(report.mime==='application/pdf'&&String.fromCharCode(...v.bytes.slice(0,5))!=='%PDF-')throw h.err(409,'Dovada externă nu are antet PDF.');
  if(report.mime!=='application/pdf'){try{if(!new TextDecoder('utf-8',{fatal:true}).decode(v.bytes).trimStart().startsWith('<'))throw Error('container')}catch{throw h.err(409,'Dovada externă nu este un container XML UTF-8 observabil.')}}
  if(o.source_version!==i.source_version||!sameRecord(r,await record(b.client,b.record))||headStamp(await env.FILES.head(row.object_key))!==o.head_stamp||headStamp(await env.FILES.head(report.object_key))!==v.head_stamp)throw h.err(409,'Sursele sau fișa s-au modificat.');
  const id=h.uuid(),guard=[r.id,ws,b.client,r.revision,r.client_cui,'declaration',row.id,row.id,ws,b.client,row.db_stamp,report.id,ws,b.client,report.db_stamp];
  const stmt=h.sql(env,'INSERT INTO fiscal_dossier_validations(id,workspace_id,client_id,record_id,record_revision,inspection_id,report_doc,report_sha256,report_version,report_db_stamp,report_head_stamp,result,tool,tool_version,checked_on,reference,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+recordGuard+' AND '+docGuard+' AND '+docGuard,id,ws,b.client,r.id,r.revision,i.id,report.id,report.sha256,v.source_version,report.db_stamp,v.head_stamp,b.result,b.tool.trim(),b.tool_version.trim(),b.checked_on,b.reference.trim(),u.id,...sa(),...guard);
  try{await env.DB.batch([stmt,audit('fiscal.dossier_validator_reported',id)])}catch(e){if(/fiscal_dossier_guard|UNIQUE constraint failed/.test(String(e.message)))throw h.err(409,'Dovadă deja asociată, limită sau surse modificate.');throw e}
  if(!await h.first(env,'SELECT id FROM fiscal_dossier_validations WHERE id=? AND workspace_id=?',id,ws))throw h.err(409,'Sursele sau sesiunea s-au modificat.');
  return reply({id,result:b.result,official_validation:'not_run'},201);
 }
 // Explicit read-only cross-check of the exact recorded report period.
 h.ok(exact(b,['client','record','revision','kind','control','confirm'])&&Object.hasOwn(kindForm,b.kind)&&kindForm[b.kind].includes(r.form_code),'Controlul nu corespunde formularului selectat.');
 const range=fiscalDossierRange(r.report_period);if(!range)throw h.err(400,'Perioada de raportare nu poate fi comparată.');
 let source=[],truncated=false;
 if(b.kind==='invoice_cutoff'){
  const from=range.from,to=range.to,months=range.months;
  const sql=`WITH scoped AS (SELECT id,status,intake_period,CASE WHEN json_valid(data) THEN json_extract(data,'$.date') END AS issue_date FROM documents WHERE workspace_id=? AND client_id=? AND kind='invoice' AND status IN ('approved','exported'))
  SELECT id,status,intake_period,CASE WHEN typeof(issue_date)='text' AND date(issue_date,'+0 days')=issue_date THEN issue_date END AS issue_date FROM scoped WHERE (typeof(issue_date)='text' AND issue_date BETWEEN ? AND ?) OR intake_period BETWEEN ? AND ? OR coalesce(typeof(issue_date)='text' AND date(issue_date,'+0 days')=issue_date,0)=0 ORDER BY id LIMIT ?`;
  source=await h.all(env,sql,ws,b.client,from,to,months[0],months.at(-1),MAX_INVOICES+1);truncated=source.length>MAX_INVOICES;
 }else if(b.kind==='invoice_counterparties'){
  source=await scopedInvoiceEvidence(env,u,h,firm,range.from,range.to,r.report_period);truncated=source.over_limit===true;
 }else if(b.kind==='d112_handoffs'){
  if(range.months.length>3)throw h.err(400,'Controlul privat D112 acceptă maximum trei luni selectate, nu stabilește periodicitatea fiscală.');
  for(const month of range.months){
   const uurl=new URL(req.url);uurl.pathname='/api/payroll-evidence';uurl.search=new URLSearchParams({client:b.client,month}).toString();
   try{const response=await handlePayrollEvidence(new Request(uurl,{headers:req.headers}),env,u,h),d=await response.json();if(d.history_next!=null){truncated=true;break}source.push({month,total:d.total,exception_count:d.exception_count,snapshots:d.snapshots});}
   catch(e){if(e.status===409||e.status===400){truncated=true;break}throw e}
  }
 }else{
  // Bulk SQL and bounded R2 heads, never a per-record query waterfall. Recheck
  // the selected population and currently observed object identity before replying.
  const loadRows=()=>h.all(env,`SELECT r.id,r.revision,r.declaration_doc,i.id AS inspection_id,i.record_revision,i.document_id,i.db_stamp AS inspected_stamp,i.company_cui_hash,i.source_version,i.result,
   d.id AS doc_id,d.sha256,d.mime,d.object_key,${docStamp} AS db_stamp
   FROM declaration_work r
   LEFT JOIN fiscal_dossier_inspections i ON i.rowid=(SELECT j.rowid FROM fiscal_dossier_inspections j WHERE j.workspace_id=r.workspace_id AND j.client_id=r.client_id AND j.record_id=r.id AND j.role='declaration' ORDER BY j.created_at DESC,j.rowid DESC LIMIT 1)
   LEFT JOIN documents d ON d.id=r.declaration_doc AND d.workspace_id=r.workspace_id AND d.client_id=r.client_id AND ${validDoc}
   WHERE r.workspace_id=? AND r.client_id=? AND r.form_code='D406' AND r.report_period=? AND r.state<>'not_required' ORDER BY r.id LIMIT ?`,ws,b.client,r.report_period,MAX_SAFT+1);
  const records=await loadRows(),cuiHash=await h.sha(String(firm.cui)),observed=[];
  truncated=records.length>MAX_SAFT;
  if(!truncated){
   for(const rr of records){
    let current=false;
    if(rr.inspection_id&&rr.doc_id&&rr.record_revision===rr.revision&&rr.document_id===rr.doc_id&&rr.inspected_stamp===rr.db_stamp&&rr.company_cui_hash===cuiHash){
     try{const row={id:rr.doc_id,sha256:rr.sha256,mime:rr.mime,object_key:rr.object_key,db_stamp:rr.db_stamp};const v=await observedOriginal(b.client,row,{read:false,max:Math.min(MAX_BYTES,SAFT_SOURCE_LIMITS.bytes)});current=v.source_version===rr.source_version;if(current)observed.push({key:row.object_key,stamp:v.head_stamp});}catch{}
    }
    source.push({id:rr.id,current,inspection:rr.inspection_id?jsonParse(rr.result)?.saft??null:null});
   }
   if(JSON.stringify(await loadRows())!==JSON.stringify(records))throw h.err(409,'Populația surselor SAF-T s-a modificat.');
   for(const x of observed)if(headStamp(await env.FILES.head(x.key))!==x.stamp)throw h.err(409,'Un original SAF-T s-a modificat în timpul controlului.');
  }
 }
 let result;try{result=projectFiscalDossier({kind:b.kind,report_period:r.report_period,source,control:b.control,truncated})}catch(e){throw h.err(400,e.message)}
 if(!sameRecord(r,await record(b.client,b.record)))throw h.err(409,'Fișa a fost modificată.');
 return reply(result);
}
