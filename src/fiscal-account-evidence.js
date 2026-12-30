// Private evidence only; neither SPV authorization nor tax/accounting validation.
// Sources: ANAF SPV services guide OPANAF 1090/2022 pp.14,22 and ANAF
// Galati 2020 SPV guide p.2 (payer sheet and Treasury extracts are distinct).
import {readBoundedJSON} from './request-limits.js';
import {accountingDay,validDueDate} from './workflow.js';

const BASE='/api/fiscal-account-evidence';
export const FISCAL_ACCOUNT_EVIDENCE_LIMITS=Object.freeze({page:25,records_per_mode:200,revisions:50,reference:100,note:300});
export const FISCAL_ACCOUNT_EVIDENCE_MODES=Object.freeze(['rol','treasury','notice','mandate']);
export const FISCAL_ACCOUNT_EVIDENCE_OUTCOMES=Object.freeze(['pending','investigate','reviewed','closed']);
const L=FISCAL_ACCOUNT_EVIDENCE_LIMITS,MAX_MINOR=999999999999999n;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const segment=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const isComparison=mode=>mode==='rol'||mode==='treasury';
const controls=/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
// Safety screening is deliberately conservative, not a promise of PII detection.
// User must use opaque local aliases and synthetic/anonymized notes.
const sensitive=/@|https?:|www\.|\b\d{13}\b|\b07\d{8}\b|(?:\+40)\s*\d|\b(?:password|parola|parolă|token|secret|pin|cnp)\s*[:=]/iu;
function opaque(value){
 if(typeof value!=='string'||!value.trim()||value.trim().length>L.reference||controls.test(value)||sensitive.test(value)||!/^[\p{L}\p{N}][\p{L}\p{N} ._:/-]*$/u.test(value.trim()))throw Error('Folosește o referință opacă, fără date personale, URL sau credențiale.');
 return value.trim().normalize('NFC');
}
function noteText(value){
 if(typeof value!=='string'||value.trim().length>L.note||controls.test(value)||sensitive.test(value))throw Error('Observație nevalidă; nu include date personale, credențiale sau URL-uri.');
 return value.trim();
}
export function fiscalEvidenceMinor(value){
 if(value===null)return null;
 if(typeof value!=='string'||!/^[-+]?\d{1,13}(?:[.,]\d{1,2})?$/.test(value))throw Error('Introdu o sumă RON exactă sau necunoscut explicit.');
 const [whole,part='']=value.replace(/^[-+]/,'').split(/[.,]/);
 const minor=(BigInt(whole)*100n+BigInt(part.padEnd(2,'0')))*(value.startsWith('-')?-1n:1n);
 if(minor>MAX_MINOR||minor< -MAX_MINOR)throw Error('Sumă prea mare.');
 return Number(minor);
}
const decimal=cents=>{
 if(cents===null)return null;
 const n=BigInt(cents),a=n<0n?-n:n;
 return (n<0n?'-':'')+String(a/100n)+'.'+String(a%100n).padStart(2,'0');
};
function noticeCase(x,today,outcome){
 if(!exact(x,['owner','communicated','communication_proof','deadline','response','receipt']))throw Error('Date SPV incomplete.');
 const owner=opaque(x.owner),communication_proof=x.communication_proof===null?null:opaque(x.communication_proof);
 const {communicated,deadline}=x;
 if(communicated!==null&&(!validDueDate(communicated)||communicated>today)||!!communicated!==!!communication_proof)throw Error('Data comunicării necesită o dovadă și nu poate fi în viitor.');
 if(deadline!==null&&(!validDueDate(deadline)||!communicated||deadline<communicated))throw Error('Verifică termenul și data comunicării.');
 const response=x.response===null?null:opaque(x.response),receipt=x.receipt===null?null:opaque(x.receipt);
 if(receipt&&!response)throw Error('Identifică răspunsul înainte de a consemna recipisa.');
 if(!deadline&&!['pending','investigate'].includes(outcome))throw Error('Termen neclar. Păstrează cazul în verificare.');
 if(outcome==='closed'&&(!response||!receipt))throw Error('Închiderea necesită răspunsul și dovada.');
 return {owner,communicated,communication_proof,deadline,response,receipt};
}

function settlement(x){
 if(!exact(x,['obligation','paid','allocated','allocation_proof']))throw Error('Completează fișa plății.');
 const [obligation,paid,allocated]=[x.obligation,x.paid,x.allocated].map(fiscalEvidenceMinor);
 const proof=x.allocation_proof===null?null:opaque(x.allocation_proof);
 if(obligation===null||[obligation,paid,allocated].some(n=>n!==null&&n<0))throw Error('Introdu obligația și valori pozitive sau zero.');
 if((allocated!==null)!==!!proof||allocated!==null&&(paid===null||allocated>paid||allocated>obligation))throw Error('Alocarea necesită dovadă și nu poate depăși plata sau obligația.');
 return {obligation,paid,allocated,allocation_proof:proof,balance:allocated===null?null:obligation-allocated,unallocated:allocated===null?null:paid-allocated};
}
const shared=['reference','observed_date','source_document_id','source_hash','note'];
export function fiscalEvidenceInput(mode,data,today=accountingDay()){
 if(!FISCAL_ACCOUNT_EVIDENCE_MODES.includes(mode))throw Error('Mod nevalid.');
 const comparison=isComparison(mode),fields=comparison?[...shared,'external_reference','local_reference','external_amount','local_amount']:[...shared,'follow_up_date','review_date','expiry_date','outcome'];
 const extended=Object.hasOwn(data||{},'tracking')&&mode!=='mandate';
 if(extended)fields.push('tracking');
 if(!exact(data,fields)||!validDueDate(data.observed_date)||data.observed_date>today)throw Error('Completează câmpurile declarate și o dată observată neviitoare.');
 const reference=opaque(data.reference),observed_date=data.observed_date,note=noteText(data.note);
 const source_document_id=data.source_document_id,source_hash=data.source_hash;
 if(!(source_document_id===null&&source_hash===null||uuid(source_document_id)&&hash(source_hash)))throw Error('Selectează o dovadă verificată sau lasă ambele câmpuri explicit nule.');
 const common={reference,observed_date,source_document_id,source_hash,note};
 if(extended)common.tracking=comparison?settlement(data.tracking):noticeCase(data.tracking,today,data.outcome);
 if(comparison){
  const external_reference=opaque(data.external_reference),local_reference=opaque(data.local_reference);
  if(external_reference.toLowerCase()===local_reference.toLowerCase())throw Error('Referințele externe și locale trebuie să fie distincte și independente.');
  const external_cents=fiscalEvidenceMinor(data.external_amount),local_cents=fiscalEvidenceMinor(data.local_amount);
  const difference_cents=external_cents===null||local_cents===null?null:Number(BigInt(external_cents)-BigInt(local_cents));
  return {...common,external_reference,local_reference,external_amount:decimal(external_cents),local_amount:decimal(local_cents),external_cents,local_cents,difference_cents};
 }
 const dates=['follow_up_date','review_date','expiry_date'];
 if(dates.some(k=>data[k]!==null&&!validDueDate(data[k]))||!FISCAL_ACCOUNT_EVIDENCE_OUTCOMES.includes(data.outcome))throw Error('Datele sunt manuale și trebuie declarate explicit; selectează starea internă.');
 return {...common,...Object.fromEntries(dates.map(k=>[k,data[k]])),outcome:data.outcome};
}
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
// Stored original *metadata* only. We do not read R2 or disclose names,
// raw_text, data, keys, certificate documents or actual SPV access details.
const eligibleDoc="d.status IN ('approved','exported') AND d.object_key=d.workspace_id||'/'||d.client_id||'/'||d.id AND length(d.sha256)=64 AND d.sha256 NOT GLOB '*[^a-f0-9]*'";
const docStamp="json_array(d.id,d.kind,d.status,d.sha256,d.object_key,d.updated_at,d.bank_revision)";
const newest="NOT EXISTS(SELECT 1 FROM fiscal_account_evidence newer WHERE newer.id=e.id AND newer.revision>e.revision)";
const sourceStale="CASE WHEN e.source_document_id IS NULL THEN 0 WHEN EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=e.workspace_id AND d.client_id=e.client_id AND d.id=e.source_document_id AND d.sha256=e.source_hash AND "+eligibleDoc+" AND "+docStamp+"=e.source_stamp) THEN 0 ELSE 1 END";
const cols='e.id,e.mode,e.revision,e.data_json,e.created_at,'+sourceStale+' AS source_stale';
const publicRecord=r=>r?{id:r.id,mode:r.mode,revision:r.revision,data:JSON.parse(r.data_json),source_stale:!!r.source_stale,created_at:r.created_at}:null;
const offset=(q,h)=>{const x=q.get('offset')??'0';h.ok(/^\d{1,5}$/.test(x)&&Number(x)<=10000,'Pagină nevalidă.');return Number(x);};
const strict=(q,h,ks)=>h.ok([...q.keys()].every(k=>ks.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
async function current(env,h,scope,id){
 const r=await h.first(env,'SELECT '+cols+' FROM fiscal_account_evidence e WHERE e.workspace_id=? AND e.client_id=? AND e.id=? AND '+newest,...scope,id);
 if(!r)throw h.err(404,'Fișă inexistentă.');return publicRecord(r);
}
async function documentStamp(env,h,scope,id,sourceHash){
 if(id===null)return null;
 const r=await h.first(env,'SELECT '+docStamp+' AS stamp FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.sha256=? AND '+eligibleDoc,...scope,id,sourceHash);
 if(!r)throw h.err(409,'Dovada nu mai este un document revizuit disponibil în firma selectată.');
 return r.stamp;
}
export async function handleFiscalAccountEvidence(req,env,u,h){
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
   const mode=q.get('mode');h.ok(FISCAL_ACCOUNT_EVIDENCE_MODES.includes(mode),'Alege tipul de fișă.');
   const rows=await h.all(env,'SELECT '+cols+' FROM fiscal_account_evidence e WHERE e.workspace_id=? AND e.client_id=? AND e.mode=? AND '+newest+' ORDER BY e.observed_date DESC,e.id LIMIT ? OFFSET ?',...scope,mode,L.page+1,off);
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
  const rows=await h.all(env,'SELECT '+cols+' FROM fiscal_account_evidence e WHERE e.workspace_id=? AND e.client_id=? AND e.id=? ORDER BY e.revision DESC LIMIT ? OFFSET ?',...scope,id,L.page+1,off);
  return reply({history:rows.slice(0,L.page).map(publicRecord),next:rows.length>L.page?off+L.page:null});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');
 strict(q,h,[]);await h.limit(req,env,'fiscal-account-evidence-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,8192);
 const create=p===BASE,revisionMatch=p.match(/^\/api\/fiscal-account-evidence\/([a-f0-9-]{36})\/revision$/);
 h.ok((create||revisionMatch&&uuid(revisionMatch[1]))&&exact(b,create?['client','mode','data','confirm']:['client','revision','data','confirm'])&&b.confirm===true,'Confirmă explicit fișa și sursele declarate.');
 const scope=await scoped(b.client),id=create?h.uuid():revisionMatch[1],previous=create?null:await current(env,h,scope,id);
 const mode=create?b.mode:previous.mode,revision=create?0:b.revision;
 h.ok(FISCAL_ACCOUNT_EVIDENCE_MODES.includes(mode)&&Number.isSafeInteger(revision)&&revision>=0&&revision<L.revisions,'Tip ori revizie nevalidă.');
 if(previous&&previous.revision!==revision)throw h.err(409,'Revizia s-a modificat. Reîncarcă.');
 let data;try{data=fiscalEvidenceInput(mode,b.data)}catch(e){throw h.err(400,e.message);}
 if(previous?.data?.tracking&&!data.tracking)throw h.err(400,'Păstrează detaliile fișei la revizuire.');
 if(!create&&!data.note)throw h.err(400,'Consemnează motivul reviziei fără date personale.');
 const stamp=await documentStamp(env,h,scope,data.source_document_id,data.source_hash);
 const guard=stamp===null?'':" AND EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.sha256=? AND "+eligibleDoc+" AND "+docStamp+"=?)";
 const cap=create?" AND (SELECT COUNT(*) FROM fiscal_account_evidence e WHERE e.workspace_id=? AND e.client_id=? AND e.mode=? AND e.revision=1)<?":"";
 // A notice/mandate reference identifies one private case. A comparison
 // reference can recur on another observed date, but not duplicate the same
 // mode/scope/date. Corrections append versions and check the latest identity.
 const duplicate=" AND NOT EXISTS(SELECT 1 FROM fiscal_account_evidence e WHERE e.workspace_id=? AND e.client_id=? AND e.mode=? AND e.id<>? AND e.reference=? COLLATE NOCASE AND (e.mode IN ('notice','mandate') OR e.observed_date=?) AND "+newest+")";
 const query="INSERT INTO fiscal_account_evidence(id,revision,workspace_id,client_id,mode,reference,observed_date,data_json,source_document_id,source_hash,source_stamp,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE "+ownerGuard+
  " AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?) AND COALESCE((SELECT MAX(r.revision) FROM fiscal_account_evidence r WHERE r.id=? AND r.workspace_id=? AND r.client_id=? AND r.mode=?),0)=?"+cap+duplicate+guard+" RETURNING id,revision";
 let result;
 try{
  result=await env.DB.batch([h.sql(env,query,id,revision+1,...scope,mode,data.reference,data.observed_date,JSON.stringify(data),data.source_document_id,data.source_hash,stamp,u.id,...sessionArgs(),...scope,id,...scope,mode,revision,...(create?[...scope,mode,L.records_per_mode]:[]),...scope,mode,id,data.reference,data.observed_date,...(stamp===null?[]:[...scope,data.source_document_id,data.source_hash,stamp])),
   h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,create?'fiscal_account_evidence.created':'fiscal_account_evidence.revised',id)]);
 }catch(e){if(/fiscal_account_evidence_guard|UNIQUE constraint failed/.test(String(e.message)))throw h.err(409,'Fișa, referința sau revizia s-a modificat.');throw e;}
 if(!result[0]?.results?.[0])throw h.err(409,'Referință duplicată, dovadă sau sesiune modificată ori limită atinsă.');
 return reply({record:await current(env,h,scope,id)},201);
}
