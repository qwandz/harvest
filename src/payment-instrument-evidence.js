// Private observations about existing instruments only; not issue,
// endorsement, presentation, payment, bank linkage or statutory register.
// Conceptual references: SAGA C manual topic-61 and glosar-46-kw-16-letter-B.
import {readBoundedJSON} from './request-limits.js';
import {accountingDay,validDueDate} from './workflow.js';

const BASE='/api/payment-instrument-evidence';
export const PAYMENT_INSTRUMENT_LIMITS=Object.freeze({page:25,records:500,revisions:50});
export const PAYMENT_INSTRUMENT_CURRENCIES=Object.freeze(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK']);
export const PAYMENT_INSTRUMENT_OUTCOMES=Object.freeze(['pending','presented_declared','outcome_reported','disputed','closed_private']);
const L=PAYMENT_INSTRUMENT_LIMITS;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const fields=['type','direction','reference','partner_reference','observed_date','maturity_date','currency','amount','source_document_id','source_hash','outcome','outcome_date','reason_code'];
const reported=['reported_success','reported_refusal','reported_return','reported_other','unknown'];
function alias(value){
 // Only opaque local references; no names/IBAN/real instrument details.
 // This conservative syntax does not itself guarantee anonymization.
 if(typeof value!=='string'||!/^[A-Za-z][A-Za-z0-9._-]{0,79}$/.test(value)||/\d{10,}/.test(value)||/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/i.test(value)||/^(?:CNP|IBAN|PIN|TOKEN|PASSWORD|PAROLA|SECRET)[._-]?\d/i.test(value))throw Error('Utilizează doar un identificator opac local, fără conturi bancare, date personale sau credențiale.');
 return value.toUpperCase();
}
export function paymentInstrumentMinor(value){
 if(typeof value!=='string'||!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(value))throw Error('Sumă pozitivă exactă, cu maximum două zecimale.');
 const [a,b='']=value.split(/[.,]/),n=BigInt(a)*100n+BigInt(b.padEnd(2,'0'));
 if(n<=0n||n>999999999999n)throw Error('Sumă pozitivă în limita acceptată.');
 return Number(n);
}
const amountText=n=>String(Math.floor(n/100))+'.'+String(n%100).padStart(2,'0');
export function normalizePaymentInstrument(data,today=accountingDay()){
 if(!(exact(data,fields)||exact(data,[...fields,'reported_result']))||!['cheque','promissory_note'].includes(data.type)||!['received','issued'].includes(data.direction)||!PAYMENT_INSTRUMENT_CURRENCIES.includes(data.currency)||!PAYMENT_INSTRUMENT_OUTCOMES.includes(data.outcome)||!['initial','correction','source_refresh','outcome_observed','private_close'].includes(data.reason_code))throw Error('Alege tipul, sensul, moneda și observația declarată.');
 const reference=alias(data.reference),partner_reference=alias(data.partner_reference),amount_minor=paymentInstrumentMinor(data.amount);
 if(!validDueDate(data.observed_date)||data.observed_date>today||(data.maturity_date!==null&&!validDueDate(data.maturity_date)))throw Error('Datele sunt declarate manual; data observată nu poate fi în viitor.');
 if(data.outcome==='pending'?data.outcome_date!==null:!validDueDate(data.outcome_date)||data.outcome_date<data.observed_date||data.outcome_date>today)throw Error('Consemnează data rezultatului observat, fără dată viitoare.');
 const result=Object.hasOwn(data,'reported_result')?data.reported_result:data.outcome==='outcome_reported'?'unknown':null;
 if(data.outcome==='outcome_reported'?!reported.includes(result):result!==null)throw Error('Rezultatul declarat se alege numai pentru o observație externă.');
 if(!(data.source_document_id===null&&data.source_hash===null||uuid(data.source_document_id)&&hash(data.source_hash)))throw Error('Selectează o dovadă revizuită sau lasă explicit ambele câmpuri nule.');
 return {type:data.type,direction:data.direction,reference,partner_reference,observed_date:data.observed_date,maturity_date:data.maturity_date,currency:data.currency,amount:amountText(amount_minor),amount_minor,source_document_id:data.source_document_id,source_hash:data.source_hash,outcome:data.outcome,outcome_date:data.outcome_date,reported_result:result,reason_code:data.reason_code};
}
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
const eligibleDoc="d.status IN ('approved','exported') AND d.object_key=d.workspace_id||'/'||d.client_id||'/'||d.id AND length(d.sha256)=64 AND d.sha256 NOT GLOB '*[^a-f0-9]*'";
const docStamp="json_array(d.id,d.kind,d.status,d.sha256,d.object_key,d.updated_at,d.bank_revision)";
const newest="NOT EXISTS(SELECT 1 FROM payment_instrument_evidence newer WHERE newer.id=r.id AND newer.revision>r.revision)";
const sourceStale="CASE WHEN r.source_document_id IS NULL THEN 0 WHEN EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=r.workspace_id AND d.client_id=r.client_id AND d.id=r.source_document_id AND d.sha256=r.source_hash AND "+eligibleDoc+" AND "+docStamp+"=r.source_stamp) THEN 0 ELSE 1 END";
const cols="r.id,r.revision,r.data_json,(SELECT v.created_at FROM payment_instrument_evidence v WHERE v.id=r.id AND v.revision=1) AS created_at,r.created_at AS updated_at,"+sourceStale+" AS source_stale";
const project=r=>({id:r.id,revision:r.revision,data:JSON.parse(r.data_json),source_stale:!!r.source_stale,created_at:r.created_at,updated_at:r.updated_at});
const offset=(q,h)=>{const x=q.get('offset')??'0';h.ok(/^\d{1,5}$/.test(x)&&Number(x)<=10000,'Pagină nevalidă.');return Number(x)};
const strict=(q,h,ks)=>h.ok([...q.keys()].every(k=>ks.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
async function current(env,h,scope,id){
 const r=await h.first(env,'SELECT '+cols+' FROM payment_instrument_evidence r WHERE r.workspace_id=? AND r.client_id=? AND r.id=? AND '+newest,...scope,id);
 if(!r)throw h.err(404,'Fișă inexistentă.');return project(r);
}
async function stampAt(env,h,scope,data){
 if(data.source_document_id===null)return null;
 const r=await h.first(env,'SELECT '+docStamp+' AS stamp FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.sha256=? AND '+eligibleDoc,...scope,data.source_document_id,data.source_hash);
 if(!r)throw h.err(409,'Dovada revizuită nu mai este disponibilă în firma selectată.');
 return r.stamp;
}
export async function handlePaymentInstrumentEvidence(req,env,u,h){
 const url=new URL(req.url),q=url.searchParams,p=url.pathname,m=req.method;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const ws=u.workspace_id,tokenHash=await h.sha(h.tokenFrom(req)),sessionArgs=()=>[tokenHash,u.id,h.now(),ws];
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS active WHERE '+ownerGuard,...sessionArgs()))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');};
 const reply=async(v,status=200)=>{await live();return h.json(v,status)};
 async function scoped(client){h.ok(uuid(client),'Alege firma.');await h.checkClient(env,u,client);return [ws,client];}
 await live();
 if(m==='GET'){
  strict(q,h,['client','offset']);const scope=await scoped(q.get('client')),off=offset(q,h);
  if(p===BASE){
   const rows=await h.all(env,'SELECT '+cols+' FROM payment_instrument_evidence r WHERE r.workspace_id=? AND r.client_id=? AND '+newest+' ORDER BY r.created_at DESC,r.id LIMIT ? OFFSET ?',...scope,L.page+1,off);
   return reply({records:rows.slice(0,L.page).map(project),next:rows.length>L.page?off+L.page:null,limits:L});
  }
  if(p===BASE+'/documents'){
   const rows=await h.all(env,'SELECT d.id,d.kind,d.status,d.sha256 AS source_hash FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND '+eligibleDoc+' ORDER BY d.id LIMIT ? OFFSET ?',...scope,L.page+1,off);
   return reply({documents:rows.slice(0,L.page).map(d=>({...d,name:'Document '+d.id.slice(0,8)})),next:rows.length>L.page?off+L.page:null});
  }
  const [id,action,...rest]=p.slice(BASE.length+1).split('/');h.ok(uuid(id)&&!rest.length&&(!action||action==='history'),'Fișă nevalidă.');
  const record=await current(env,h,scope,id);
  if(!action)return reply({record});
  const rows=await h.all(env,'SELECT '+cols+' FROM payment_instrument_evidence r WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY r.revision DESC LIMIT ? OFFSET ?',...scope,id,L.page+1,off);
  return reply({history:rows.slice(0,L.page).map(project),next:rows.length>L.page?off+L.page:null});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');
 strict(q,h,[]);await h.limit(req,env,'payment-instrument-'+ws);
 const b=await readBoundedJSON(req,h.err,8192),create=p===BASE,match=p.match(/^\/api\/payment-instrument-evidence\/([a-f0-9-]{36})\/revision$/);
 h.ok((create||match&&uuid(match[1]))&&exact(b,create?['client','data','confirm']:['client','revision','data','confirm'])&&b.confirm===true,'Confirmă observația internă.');
 const scope=await scoped(b.client),id=create?h.uuid():match[1],old=create?null:await current(env,h,scope,id);
 const revision=create?0:b.revision;
 h.ok(Number.isSafeInteger(revision)&&revision>=0&&revision<L.revisions,'Revizie nevalidă.');
 if(old&&(old.revision!==revision||old.data.outcome==='closed_private'))throw h.err(409,'Fișa s-a modificat ori este închisă privat.');
 let data;try{data=normalizePaymentInstrument(b.data)}catch(e){throw h.err(400,e.message)}
 if(create)h.ok(data.reason_code==='initial'&&data.outcome!=='closed_private','Fișa nouă consemnează o observație, nu o închidere.');
 else{
  h.ok(['type','direction','reference'].every(k=>data[k]===old.data[k]),'Tipul, sensul și referința rămân fixe.');
  h.ok(data.outcome==='closed_private'?data.reason_code==='private_close':['correction','source_refresh','outcome_observed'].includes(data.reason_code),'Alege motivul standard al reviziei.');
 }
 const stamp=await stampAt(env,h,scope,data);
 const guard=stamp===null?'':" AND EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.sha256=? AND "+eligibleDoc+" AND "+docStamp+"=?)";
 const cap=create?" AND (SELECT COUNT(*) FROM payment_instrument_evidence r WHERE r.workspace_id=? AND r.client_id=? AND r.revision=1)<?":"";
 const query="INSERT INTO payment_instrument_evidence(id,revision,workspace_id,client_id,type,direction,reference_key,data_json,source_document_id,source_hash,source_stamp,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE "+ownerGuard+" AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?) AND COALESCE((SELECT MAX(r.revision) FROM payment_instrument_evidence r WHERE r.id=? AND r.workspace_id=? AND r.client_id=?),0)=?"+cap+" AND NOT EXISTS(SELECT 1 FROM payment_instrument_evidence r WHERE r.workspace_id=? AND r.client_id=? AND r.type=? AND r.direction=? AND r.reference_key=? AND r.id<>?)"+guard+" RETURNING id,revision";
 let result;
 try{
  result=await env.DB.batch([h.sql(env,query,id,revision+1,...scope,data.type,data.direction,data.reference,JSON.stringify(data),data.source_document_id,data.source_hash,stamp,u.id,...sessionArgs(),...scope,id,...scope,revision,...(create?[...scope,L.records]:[]),...scope,data.type,data.direction,data.reference,id,...(stamp===null?[]:[...scope,data.source_document_id,data.source_hash,stamp])),
   h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),ws,u.id,create?'payment_instrument.created':'payment_instrument.revised',id)]);
 }catch(e){if(/payment_instrument_guard|UNIQUE constraint failed|CHECK constraint failed/.test(String(e.message)))throw h.err(409,'Referința există, fișa/sursa s-a modificat ori limita a fost atinsă.');throw e;}
 if(!result[0]?.results?.[0])throw h.err(409,'Referința, revizia, dovada ori sesiunea s-a modificat.');
 return reply({record:await current(env,h,scope,id)},201);
}
