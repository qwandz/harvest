// Private practice metadata only, never a signature, mandate, renewal or access workflow.
// Product research: https://docs.brivio.ro/ro/modules/contracts
// https://accounting.zafirok.com/functionalitati (company working steps and history).
// BookStack MIT documentation concepts only: https://www.bookstackapp.com/about/project-faq/
// No external code copied; no remote sources fetched by this handler.
import {readBoundedJSON} from './request-limits.js';
import {accountingDay,validDueDate} from './workflow.js';
const BASE='/api/practice-lifecycle-evidence';
export const PRACTICE_LIFECYCLE_EVIDENCE_LIMITS=Object.freeze({page:25,records_per_mode:200,revisions:50,reference:100,note:300});
export const PRACTICE_LIFECYCLE_EVIDENCE_MODES=Object.freeze(['engagements','runbooks']);
export const RUNBOOK_CADENCES=Object.freeze(['ad_hoc','daily','weekly','monthly','quarterly','yearly']);
const L=PRACTICE_LIFECYCLE_EVIDENCE_LIMITS;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const segment=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const controls=/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
// Safety screening is deliberately conservative, not a promise of PII detection.
// User must use opaque local aliases and synthetic/anonymized notes.
const sensitive=/@|https?:|www\.|\b\d{13}\b|\b07\d{8}\b|(?:\+40)\s*\d|\b(?:bearer\s+|sk_live_|sk_test_|ghp_|github_pat_|eyJ[a-zA-Z0-9_-]+\.)|\b(?:password|parola|parolă|token|secret|pin|cnp)\s*[:=]/iu;
function opaque(value){
 if(typeof value!=='string'||!value.trim()||value.trim().length>L.reference||controls.test(value)||sensitive.test(value)||!/^[\p{L}\p{N}][\p{L}\p{N} ._:/-]*$/u.test(value.trim()))throw Error('Folosește o referință opacă, fără date personale, URL sau credențiale.');
 return value.trim().normalize('NFC');
}
function noteText(value){
 if(typeof value!=='string'||value.trim().length>L.note||controls.test(value)||sensitive.test(value))throw Error('Observație nevalidă; nu include date personale, credențiale sau URL-uri.');
 return value.trim();
}
const text=(value,max)=>{if(typeof value!=='string'||!value.trim()||value.trim().length>max||controls.test(value)||sensitive.test(value))throw Error('Text nevalid; folosește numai informații anonimizate, fără URL-uri ori credențiale.');return value.trim().normalize('NFC');};
const distinct=items=>new Set(items.map(x=>x.toLocaleLowerCase('ro'))).size===items.length;
const list=(values,min,max,parse)=>{if(!Array.isArray(values)||values.length<min||values.length>max)throw Error('Listă nevalidă.');return values.map(parse);};
const shared=['reference','title','source_document_id','source_hash','note'];
export function practiceLifecycleInput(mode,data,today=accountingDay()){
 if(!PRACTICE_LIFECYCLE_EVIDENCE_MODES.includes(mode))throw Error('Mod nevalid.');
 const engagement=mode==='engagements';
 const fields=engagement?[...shared,'service_scope','signed_date','review_date','expiry_date']:[...shared,'instructions','source_references','cadence','checklist'];
 if(!exact(data,fields))throw Error('Completează numai câmpurile fișei alese.');
 const reference=opaque(data.reference),title=text(data.title,120),note=noteText(data.note);
 const {source_document_id,source_hash}=data;
 if(!(uuid(source_document_id)&&hash(source_hash)||!engagement&&source_document_id===null&&source_hash===null))throw Error('Selectează un document local revizuit; pentru proceduri este permisă și lipsa explicită a asocierii.');
 const sharedData={reference,title,source_document_id,source_hash,note};
 if(engagement){
  const {signed_date,review_date,expiry_date}=data;
  if(!validDueDate(signed_date)||signed_date>today||[review_date,expiry_date].some(x=>x!==null&&(!validDueDate(x)||x<signed_date)))throw Error('Verifică datele declarate; data semnării nu poate fi în viitor.');
  return {...sharedData,service_scope:text(data.service_scope,500),signed_date,review_date,expiry_date};
 }
 const instructions=list(data.instructions,1,12,x=>text(x,300)),source_references=list(data.source_references,1,8,opaque);
 if(!distinct(source_references)||!RUNBOOK_CADENCES.includes(data.cadence))throw Error('Alege periodicitatea și referințe distincte.');
 const checklist=list(data.checklist,1,15,c=>{
  if(!exact(c,['phase','item','status','evidence_reference'])||!['onboarding','handoff','offboarding'].includes(c.phase)||!['pending','recorded','not_applicable'].includes(c.status))throw Error('Alege etapa și starea internă.');
  if(c.status!=='recorded'&&c.evidence_reference!==null)throw Error('Asocierea dovezii este permisă numai pentru o consemnare internă.');
  return {phase:c.phase,item:text(c.item,180),status:c.status,evidence_reference:c.status==='recorded'?opaque(c.evidence_reference):null};
 });
 if(!distinct(checklist.map(c=>c.phase+' '+c.item)))throw Error('Pozițiile din aceeași etapă trebuie să fie distincte.');
 return {...sharedData,instructions,source_references,cadence:data.cadence,checklist};
}
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
// Stored original *metadata* only. We do not read R2 or disclose names,
// raw_text, data, object keys or any actual signature/access details.
const eligibleDoc="d.status IN ('approved','exported') AND d.object_key=d.workspace_id||'/'||d.client_id||'/'||d.id AND length(d.sha256)=64 AND d.sha256 NOT GLOB '*[^a-f0-9]*'";
const docStamp="json_array(d.id,d.kind,d.status,d.sha256,d.object_key,d.updated_at,d.bank_revision)";
const newest="NOT EXISTS(SELECT 1 FROM practice_lifecycle_evidence newer WHERE newer.id=e.id AND newer.revision>e.revision)";
const sourceStale="CASE WHEN e.source_document_id IS NULL THEN 0 WHEN EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=e.workspace_id AND d.client_id=e.client_id AND d.id=e.source_document_id AND d.sha256=e.source_hash AND "+eligibleDoc+" AND "+docStamp+"=e.source_stamp) THEN 0 ELSE 1 END";
const cols='e.id,e.mode,e.revision,e.data_json,e.created_at,'+sourceStale+' AS source_stale';
const publicRecord=r=>r?{id:r.id,mode:r.mode,revision:r.revision,data:JSON.parse(r.data_json),source_stale:!!r.source_stale,created_at:r.created_at}:null;
const offset=(q,h)=>{const x=q.get('offset')??'0';h.ok(/^\d{1,5}$/.test(x)&&Number(x)<=10000,'Pagină nevalidă.');return Number(x);};
const strict=(q,h,ks)=>h.ok([...q.keys()].every(k=>ks.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
async function current(env,h,scope,id){
 const r=await h.first(env,'SELECT '+cols+' FROM practice_lifecycle_evidence e WHERE e.workspace_id=? AND e.client_id=? AND e.id=? AND '+newest,...scope,id);
 if(!r)throw h.err(404,'Fișă inexistentă.');return publicRecord(r);
}
async function documentStamp(env,h,scope,id,sourceHash){
 if(id===null)return null;
 const r=await h.first(env,'SELECT '+docStamp+' AS stamp FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.sha256=? AND '+eligibleDoc,...scope,id,sourceHash);
 if(!r)throw h.err(409,'Dovada nu mai este un document revizuit disponibil în firma selectată.');
 return r.stamp;
}
export async function handlePracticeLifecycleEvidence(req,env,u,h){
 const url=new URL(req.url),q=url.searchParams,p=url.pathname,m=req.method;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const token=h.tokenFrom(req),sessionHash=await h.sha(token),sessionArgs=()=>[sessionHash,u.id,h.now(),u.workspace_id];
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS active WHERE '+ownerGuard,...sessionArgs()))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');};
 const reply=async(value,status=200)=>{await live();return h.json(value,status)};
 async function scoped(client){h.ok(segment(client),'Alege firma.');await h.checkClient(env,u,client);return [u.workspace_id,client];}
 await live();
 if(m==='GET'){
  strict(q,h,p===BASE?['client','mode','offset']:['client','offset']);
  const scope=await scoped(q.get('client')),off=offset(q,h);
  if(p===BASE){
   const mode=q.get('mode');h.ok(PRACTICE_LIFECYCLE_EVIDENCE_MODES.includes(mode),'Alege tipul de fișă.');
   const rows=await h.all(env,'SELECT '+cols+' FROM practice_lifecycle_evidence e WHERE e.workspace_id=? AND e.client_id=? AND e.mode=? AND '+newest+' ORDER BY e.reference COLLATE NOCASE,e.id LIMIT ? OFFSET ?',...scope,mode,L.page+1,off);
   return reply({records:rows.slice(0,L.page).map(publicRecord),next:rows.length>L.page?off+L.page:null,limits:L});
  }
  if(p===BASE+'/documents'){
   const rows=await h.all(env,'SELECT d.id,d.kind,d.status,d.sha256 AS source_hash FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND '+eligibleDoc+' ORDER BY d.id LIMIT ? OFFSET ?',...scope,L.page+1,off);
   return reply({documents:rows.slice(0,L.page).map(d=>({...d,name:'Document '+d.id.slice(0,8)})),next:rows.length>L.page?off+L.page:null});
  }
  const [id,action,...rest]=p.slice(BASE.length+1).split('/');
  h.ok(uuid(id)&&!rest.length&&(!action||action==='history'),'Fișă nevalidă.');
  const record=await current(env,h,scope,id);
  if(!action)return reply({record});
  const rows=await h.all(env,'SELECT '+cols+' FROM practice_lifecycle_evidence e WHERE e.workspace_id=? AND e.client_id=? AND e.id=? ORDER BY e.revision DESC LIMIT ? OFFSET ?',...scope,id,L.page+1,off);
  return reply({history:rows.slice(0,L.page).map(publicRecord),next:rows.length>L.page?off+L.page:null});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');
 strict(q,h,[]);await h.limit(req,env,'practice-lifecycle-evidence-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,16384);
 const create=p===BASE,revisionMatch=p.match(/^\/api\/practice-lifecycle-evidence\/([a-f0-9-]{36})\/revision$/);
 h.ok((create||revisionMatch&&uuid(revisionMatch[1]))&&exact(b,create?['client','mode','data','confirm']:['client','revision','data','confirm'])&&b.confirm===true,'Confirmă explicit fișa și sursele declarate.');
 const scope=await scoped(b.client),id=create?h.uuid():revisionMatch[1],previous=create?null:await current(env,h,scope,id);
 const mode=create?b.mode:previous.mode,revision=create?0:b.revision;
 h.ok(PRACTICE_LIFECYCLE_EVIDENCE_MODES.includes(mode)&&Number.isSafeInteger(revision)&&revision>=0&&revision<L.revisions,'Tip ori revizie nevalidă.');
 if(previous&&previous.revision!==revision)throw h.err(409,'Revizia s-a modificat. Reîncarcă.');
 let data;try{data=practiceLifecycleInput(mode,b.data)}catch(e){throw h.err(400,e.message);}
 if(!create&&!data.note)throw h.err(400,'Consemnează motivul reviziei fără date personale.');
 const stamp=await documentStamp(env,h,scope,data.source_document_id,data.source_hash);
 const guard=stamp===null?'':" AND EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.sha256=? AND "+eligibleDoc+" AND "+docStamp+"=?)";
 const cap=create?" AND (SELECT COUNT(*) FROM practice_lifecycle_evidence e WHERE e.workspace_id=? AND e.client_id=? AND e.mode=? AND e.revision=1)<?":"";
 // A reference identifies a private record within a firm and mode.
 const duplicate=" AND NOT EXISTS(SELECT 1 FROM practice_lifecycle_evidence e WHERE e.workspace_id=? AND e.client_id=? AND e.mode=? AND e.id<>? AND e.reference=? COLLATE NOCASE AND "+newest+")";
 const query="INSERT INTO practice_lifecycle_evidence(id,revision,workspace_id,client_id,mode,reference,data_json,source_document_id,source_hash,source_stamp,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE "+ownerGuard+
  " AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?) AND COALESCE((SELECT MAX(r.revision) FROM practice_lifecycle_evidence r WHERE r.id=? AND r.workspace_id=? AND r.client_id=? AND r.mode=?),0)=?"+cap+duplicate+guard+" RETURNING id,revision";
 let result;
 try{
  result=await env.DB.batch([h.sql(env,query,id,revision+1,...scope,mode,data.reference,JSON.stringify(data),data.source_document_id,data.source_hash,stamp,u.id,...sessionArgs(),...scope,id,...scope,mode,revision,...(create?[...scope,mode,L.records_per_mode]:[]),...scope,mode,id,data.reference,...(stamp===null?[]:[...scope,data.source_document_id,data.source_hash,stamp])),
   h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,create?'practice_lifecycle_evidence.created':'practice_lifecycle_evidence.revised',id)]);
 }catch(e){if(/practice_lifecycle_evidence_guard|UNIQUE constraint failed/.test(String(e.message)))throw h.err(409,'Fișa, referința sau revizia s-a modificat.');throw e;}
 if(!result[0]?.results?.[0])throw h.err(409,'Referință duplicată, dovadă sau sesiune modificată ori limită atinsă.');
 const inserted=await h.first(env,'SELECT '+cols+' FROM practice_lifecycle_evidence e WHERE e.workspace_id=? AND e.client_id=? AND e.id=? AND e.revision=?',...scope,id,revision+1);
 if(!inserted)throw h.err(409,'Revizia nu mai este disponibilă.');
 return reply({record:publicRecord(inserted)},201);
}
