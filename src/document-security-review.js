// Private manually declared review evidence only, not malware detection,
// technical hold/quarantine, access control, certification, or safety assurance.
// Brivio advertises scans: https://brivio.ro/solutii/contabili
// Actual scanning is deferred: ClamAV GPLv2 daemon docs
// https://docs.clamav.net/manual/Usage/Scanning.html
// https://developers.cloudflare.com/workers/platform/limits/
// No external code or service, no original R2 read, execution or transfer.
import {readBoundedJSON} from './request-limits.js';
import {accountingDay,validDueDate} from './workflow.js';
const BASE='/api/document-security-review';
export const DOCUMENT_SECURITY_REVIEW_LIMITS=Object.freeze({page:25,records:500,revisions:50,reference:100,note:300});
export const DOCUMENT_SECURITY_OBSERVATIONS=Object.freeze(['not_observed','external_no_finding_reported','external_finding_reported','inconclusive']);
export const DOCUMENT_SECURITY_DISPOSITIONS=Object.freeze(['review_pending','retain_for_review','reviewed_note']);
const L=DOCUMENT_SECURITY_REVIEW_LIMITS;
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

export function documentSecurityInput(b,today=accountingDay(),revision=false){
 const fields=['document_id','source_hash','source_version','observation','observed_on','scanner_name','scanner_version','scanner_reference','disposition','note'];
 if(!exact(b,fields)||!uuid(b.document_id)||!hash(b.source_hash)||!hash(b.source_version)||!DOCUMENT_SECURITY_OBSERVATIONS.includes(b.observation)||!DOCUMENT_SECURITY_DISPOSITIONS.includes(b.disposition))throw Error('Alege documentul și stările declarate.');
 const {document_id,source_hash,source_version,observation,disposition}=b;
 const note=noteText(b.note);
 if((revision||disposition==='reviewed_note')&&!note)throw Error('Consemnează o notă anonimizată.');
 let observed_on=null,scanner_name=null,scanner_version=null,scanner_reference=null;
 if(observation==='not_observed'){
  if([b.observed_on,b.scanner_name,b.scanner_version,b.scanner_reference].some(x=>x!==null))throw Error('Fără observație externă: lasă data și referințele explicit nule.');
 }else{
  if(!validDueDate(b.observed_on)||b.observed_on>today)throw Error('Introdu data observată, nu viitoare.');
  observed_on=b.observed_on;scanner_name=opaque(b.scanner_name);scanner_version=opaque(b.scanner_version);scanner_reference=opaque(b.scanner_reference);
 }
 return {document_id,source_hash,source_version,observation,observed_on,scanner_name,scanner_version,scanner_reference,disposition,note};
}
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";

// Only the stored metadata stamp is read, never document content (R2, raw_text,
// or data). bank_revision records data/status changes including same-second edits.
// The stamp may contain private metadata and is used ephemerally for SHA/CAS only.
const eligibleDoc="d.status IN ('review','approved','exported','rejected') AND d.kind IN ('invoice','receipt','z','bank','other') AND d.object_key=d.workspace_id||'/'||d.client_id||'/'||d.id AND length(d.sha256)=64 AND d.sha256 NOT GLOB '*[^a-f0-9]*'";
const stamp="json_array(d.id,d.workspace_id,d.client_id,d.uploader,d.source,d.kind,d.name,d.mime,d.object_key,d.sha256,d.status,d.note,d.duplicate_key,d.anaf_id,d.created_at,d.updated_at,d.bank_revision,d.intake_period,d.client_correction)";
const sourceCols="d.id,d.kind,d.status,d.sha256 AS source_hash,"+stamp+" AS source_stamp";
const latest="NOT EXISTS(SELECT 1 FROM document_security_review n WHERE n.id=r.id AND n.revision>r.revision)";
const recordCols="r.id,r.revision,r.data_json,r.source_json,r.source_version,r.created_at,CASE WHEN d.id IS NULL THEN NULL ELSE "+stamp+" END AS live_stamp";
const joined=" FROM document_security_review r LEFT JOIN documents d ON d.id=r.document_id AND d.workspace_id=r.workspace_id AND d.client_id=r.client_id AND "+eligibleDoc;
const offset=(q,h)=>{const x=q.get('offset')??'0';h.ok(/^\d{1,6}$/.test(x)&&Number(x)<=100000,'Pagină nevalidă.');return Number(x)};
const strict=(q,h,ks)=>h.ok([...q.keys()].every(k=>ks.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
const sourcePublic=async(h,row)=>({id:row.id,name:'Document '+row.id.slice(0,8),kind:row.kind,status:row.status,source_hash:row.source_hash,source_version:await h.sha(row.source_stamp)});
const record=async(h,r)=>({id:r.id,revision:r.revision,data:JSON.parse(r.data_json),source:JSON.parse(r.source_json),source_stale:r.live_stamp===null||await h.sha(r.live_stamp)!==r.source_version,created_at:r.created_at});
export async function handleDocumentSecurityReview(req,env,u,h){
 const {pathname:p,searchParams:q}=new URL(req.url),m=req.method;if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const sessionHash=await h.sha(h.tokenFrom(req)),sa=()=>[sessionHash,u.id,h.now(),u.workspace_id];
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS active WHERE '+ownerGuard,...sa()))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');};
 const reply=async(value,status=200)=>{await live();return h.json(value,status)};
 async function scoped(client){h.ok(segment(client),'Alege firma.');await h.checkClient(env,u,client);return [u.workspace_id,client]}
 async function current(scope,id){
  const r=await h.first(env,'SELECT '+recordCols+joined+' WHERE r.workspace_id=? AND r.client_id=? AND r.id=? AND '+latest,...scope,id);
  if(!r)throw h.err(404,'Fișă inexistentă.');return r;
 }
 await live();
 if(m==='GET'){
  strict(q,h,p===BASE?['client','offset','disposition']:['client','offset']);const scope=await scoped(q.get('client')),off=offset(q,h);
  if(p===BASE){
   const disposition=q.get('disposition');h.ok(disposition===null||DOCUMENT_SECURITY_DISPOSITIONS.includes(disposition),'Stare internă nevalidă.');
   const rows=await h.all(env,'SELECT '+recordCols+joined+' WHERE r.workspace_id=? AND r.client_id=? AND '+latest+(disposition!==null?' AND r.disposition=?':'')+" ORDER BY CASE r.disposition WHEN 'review_pending' THEN 0 WHEN 'retain_for_review' THEN 1 ELSE 2 END,r.id LIMIT ? OFFSET ?",...scope,...(disposition!==null?[disposition]:[]),L.page+1,off);
   return reply({records:await Promise.all(rows.slice(0,L.page).map(r=>record(h,r))),next:rows.length>L.page?off+L.page:null,limits:L});
  }
  if(p===BASE+'/documents'){
   const rows=await h.all(env,'SELECT '+sourceCols+' FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND '+eligibleDoc+' ORDER BY d.id LIMIT ? OFFSET ?',...scope,L.page+1,off);
   return reply({documents:await Promise.all(rows.slice(0,L.page).map(r=>sourcePublic(h,r))),next:rows.length>L.page?off+L.page:null});
  }
  const [id,action,...rest]=p.slice(BASE.length+1).split('/');h.ok(uuid(id)&&!rest.length&&(!action||action==='history'),'Fișă nevalidă.');
  const r=await current(scope,id);if(!action)return reply({record:await record(h,r)});
  const rows=await h.all(env,'SELECT '+recordCols+joined+' WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY r.revision DESC LIMIT ? OFFSET ?',...scope,id,L.page+1,off);
  return reply({history:await Promise.all(rows.slice(0,L.page).map(r=>record(h,r))),next:rows.length>L.page?off+L.page:null});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');strict(q,h,[]);await h.limit(req,env,'document-security-review-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,8192),create=p===BASE,match=p.match(/^\/api\/document-security-review\/([a-f0-9-]{36})\/revision$/);
 h.ok((create||match&&uuid(match[1]))&&exact(b,create?['client','data','confirm']:['client','revision','data','confirm'])&&b.confirm===true,'Confirmă consemnarea privată.');
 const scope=await scoped(b.client),id=create?h.uuid():match[1],prior=create?null:await current(scope,id),revision=create?0:b.revision;
 h.ok(Number.isSafeInteger(revision)&&revision>=0&&revision<L.revisions,'Revizie nevalidă.');
 if(prior&&prior.revision!==revision)throw h.err(409,'Revizia s-a modificat.');
 let data;try{data=documentSecurityInput(b.data,accountingDay(),!create)}catch(e){throw h.err(400,e.message)}
 if(prior&&JSON.parse(prior.data_json).document_id!==data.document_id)throw h.err(400,'Documentul sursă al fișei este fix.');
 const row=await h.first(env,'SELECT '+sourceCols+' FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.sha256=? AND '+eligibleDoc,...scope,data.document_id,data.source_hash);
 if(!row)throw h.err(409,'Metadatele documentului nu mai sunt disponibile.');
 const source=await sourcePublic(h,row);if(source.source_version!==data.source_version)throw h.err(409,'Metadatele documentului s-au modificat. Alege din nou.');
 const cap=create?" AND (SELECT COUNT(*) FROM document_security_review r WHERE r.workspace_id=? AND r.client_id=? AND r.revision=1)<?":"";
 const query="INSERT INTO document_security_review(id,revision,workspace_id,client_id,document_id,source_hash,source_version,disposition,data_json,source_json,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE "+ownerGuard+" AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?) AND COALESCE((SELECT MAX(r.revision) FROM document_security_review r WHERE r.id=? AND r.workspace_id=? AND r.client_id=?),0)=?"+cap+" AND EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.sha256=? AND "+eligibleDoc+" AND "+stamp+"=?) RETURNING id,revision";
 let result;try{result=await env.DB.batch([h.sql(env,query,id,revision+1,...scope,data.document_id,data.source_hash,data.source_version,data.disposition,JSON.stringify(data),JSON.stringify(source),u.id,...sa(),...scope,id,...scope,revision,...(create?[...scope,L.records]:[]),...scope,data.document_id,data.source_hash,row.source_stamp),
 h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,create?'document_security_review.created':'document_security_review.revised',id)]);
 }catch(e){if(/document_security_review_guard|UNIQUE constraint failed/.test(String(e.message)))throw h.err(409,'Fișă existentă, sursă ori revizie modificată.');throw e}
 if(!result[0]?.results?.[0])throw h.err(409,'Sursa, sesiunea, revizia ori limita s-a modificat.');
 const inserted=await h.first(env,'SELECT '+recordCols+joined+' WHERE r.workspace_id=? AND r.client_id=? AND r.id=? AND r.revision=?',...scope,id,revision+1);
 if(!inserted)throw h.err(409,'Revizia nu mai este disponibilă.');
 return reply({record:await record(h,inserted)},201);
}
