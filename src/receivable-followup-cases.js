// Persistent private receivable follow-up; PR41's temporary draft stays separate.
// No sending, payment allocation, due-date modification or collection claim.
import {readBoundedJSON} from './request-limits.js';
import {accountingDay,validDueDate} from './workflow.js';
import {financeReviewCandidates,financeReviewPopulationGuard,financeMinor} from './finance-review-work.js';
const BASE='/api/receivable-followup-cases';
export const RECEIVABLE_FOLLOWUP_LIMITS=Object.freeze({page:25,cases:500,revisions:50});
export const RECEIVABLE_FOLLOWUP_OUTCOMES=Object.freeze(['planned','contact_observed','promise','disputed','reviewed','closed']);
const L=RECEIVABLE_FOLLOWUP_LIMITS;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const clean=(x,n,optional=false)=>{
 if(typeof x!=='string'||x.trim().length>n||!optional&&!x.trim()||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x))throw Error('Referință sau observație nevalidă.');
 return x.trim();
};
const dataFields=['reference','observed_date','outcome','promised_amount','promise_date','dispute_reason','planned_action','planned_date','note'];
export function normalizeReceivableFollowup(d,source,today=accountingDay()){
 if(!exact(d,dataFields)||!validDueDate(d.observed_date)||d.observed_date>today||!RECEIVABLE_FOLLOWUP_OUTCOMES.includes(d.outcome))throw Error('Alege data observată, tipul și câmpurile declarate.');
 const reference=clean(d.reference,120),note=clean(d.note,300,true);
 let promised_minor=null,dispute_reason=null,planned_action=null;
 if(d.outcome==='promise'){
  promised_minor=financeMinor(d.promised_amount);
  if(!source||!Number.isSafeInteger(source.remaining_minor)||promised_minor<=0||promised_minor>source.remaining_minor||!validDueDate(d.promise_date)||d.promise_date<d.observed_date)throw Error('Promisiunea trebuie să fie pozitivă, cel mult restul observat, cu dată explicită.');
 }else if(d.promised_amount!==null||d.promise_date!==null)throw Error('Completează suma și data numai pentru o promisiune.');
 if(d.outcome==='disputed')dispute_reason=clean(d.dispute_reason,300);
 else if(d.dispute_reason!==null)throw Error('Motivul disputei se declară numai pentru o dispută.');
 if(d.planned_action!==null){
  planned_action=clean(d.planned_action,180);
  if(d.outcome==='closed'||!validDueDate(d.planned_date)||d.planned_date<d.observed_date)throw Error('Acțiunea planificată necesită o dată și o fișă deschisă.');
 }else if(d.planned_date!==null)throw Error('Data planificată necesită o acțiune.');
 return {reference,observed_date:d.observed_date,outcome:d.outcome,promised_amount:promised_minor===null?null:String(Math.floor(promised_minor/100))+'.'+String(promised_minor%100).padStart(2,'0'),promised_minor,promise_date:d.promise_date,dispute_reason,planned_action,planned_date:d.planned_date,note};
}
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
const candidateProjection=r=>r&&({document_id:r.id,number:r.number,partner_key:r.key,party:r.party,currency:r.currency,revision:r.revision,source_hash:r.source_hash,payment_count:r.payment_count,remaining_minor:r.remaining_minor,amount_minor:r.amount_minor,paid_minor:r.paid_minor,due:r.due,date:r.date,invoice_basis:r.invoice_basis});
const sourceFields=['revision','source_hash','payment_count','remaining_minor'];
const isToken=t=>exact(t,sourceFields)&&Number.isSafeInteger(t.revision)&&t.revision>0&&hash(t.source_hash)&&Number.isSafeInteger(t.payment_count)&&t.payment_count>=0&&Number.isSafeInteger(t.remaining_minor)&&t.remaining_minor>0;
function currentCandidate(live,id){
 const r=live?.byId?.get(id);
 return !live?.over_limit&&r?.direction==='incoming'&&r.remaining_minor>0?r:null;
}
function stale(snapshot,live){
 const now=candidateProjection(currentCandidate(live,snapshot.document_id));
 return !now||Object.keys(snapshot).some(k=>now[k]!==snapshot[k]);
}
const projection=(r,live)=>{const source=JSON.parse(r.source_json);return {id:r.id,document_id:r.document_id,revision:r.revision,source,data:JSON.parse(r.data_json),source_stale:stale(source,live),created_at:r.created_at,updated_at:r.updated_at};};
const cols='id,document_id,revision,source_json,data_json,closed,created_at,updated_at';
const offset=(q,h)=>{const x=q.get('offset')??'0';h.ok(/^\d{1,4}$/.test(x)&&Number(x)<=1000,'Pagină nevalidă.');return Number(x)};
const strict=(q,h,ks)=>h.ok([...q.keys()].every(k=>ks.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
async function load(env,h,scope,id){
 const r=await h.first(env,'SELECT '+cols+' FROM receivable_followup_cases WHERE workspace_id=? AND client_id=? AND id=?',...scope,id);
 if(!r)throw h.err(404,'Fișă inexistentă.');return r;
}
// Finance candidate population identity and exact selected live source are
// both checked in the write. No amount from bank allocations is used.
function sourceGuard(live,src,u,client,today,h){
 if(new TextEncoder().encode(src.raw_data).length>85000)throw h.err(409,'Sursa selectată depășește limita de verificare.');
 const population=financeReviewPopulationGuard(live,u,client);
 const sql=" AND EXISTS(SELECT 1 FROM documents d JOIN invoice_tracking t ON t.document_id=d.id AND t.workspace_id=d.workspace_id AND t.client_id=d.client_id WHERE d.id=? AND d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND d.status IN ('approved','exported') AND d.data=? AND t.direction='incoming' AND t.currency=? AND t.basis=? AND t.due_date=? AND t.revision=? AND t.source_hash=? AND t.amount_cents=? AND (SELECT count(*) FROM invoice_tracking_payments p WHERE p.document_id=d.id AND p.workspace_id=d.workspace_id AND p.client_id=d.client_id)=? AND COALESCE((SELECT sum(p.amount_cents) FROM invoice_tracking_payments p WHERE p.document_id=d.id AND p.workspace_id=d.workspace_id AND p.client_id=d.client_id),0)=? AND NOT EXISTS(SELECT 1 FROM invoice_tracking_payments p WHERE p.document_id=d.id AND p.workspace_id=d.workspace_id AND p.client_id=d.client_id AND (p.currency<>t.currency OR p.paid_on>? OR date(p.paid_on,'+0 days') IS NOT p.paid_on)) AND NOT EXISTS(SELECT 1 FROM bank_allocations a WHERE a.document_id=d.id) AND NOT EXISTS(SELECT 1 FROM bank_links l WHERE l.document_id=d.id))";
 return {sql:sql+population.sql,args:[src.id,u.workspace_id,client,src.raw_data,src.currency,src.invoice_basis,src.due,src.revision,src.source_hash,src.amount_minor,src.payment_count,src.paid_minor,today,...population.args]};
}
async function liveSource(env,u,h,client,today){
 try{return await financeReviewCandidates(env,u,h,client,today)}
 catch(e){if([400,409].includes(e.status))return {over_limit:true,byId:new Map(),groups:[]};throw e;}
}
export async function handleReceivableFollowupCases(req,env,u,h){
 const url=new URL(req.url),q=url.searchParams,p=url.pathname,m=req.method;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const ws=u.workspace_id,today=accountingDay(),tokenHash=await h.sha(h.tokenFrom(req)),sessionArgs=()=>[tokenHash,u.id,h.now(),ws];
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS active WHERE '+ownerGuard,...sessionArgs()))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');};
 const reply=async(v,status=200)=>{await live();return h.json(v,status)};
 async function scoped(client){h.ok(uuid(client),'Alege firma.');await h.checkClient(env,u,client);return [ws,client];}
 await live();
 if(m==='GET'){
  strict(q,h,['client','offset']);const scope=await scoped(q.get('client')),off=offset(q,h);
  const src=await liveSource(env,u,h,scope[1],today);
  if(p===BASE+'/candidates'){
   const all=[...src.byId.values()].filter(r=>r.direction==='incoming'&&r.remaining_minor>0).sort((a,b)=>a.id.localeCompare(b.id)).map(candidateProjection);
   return reply({candidates:all.slice(off,off+L.page),next:off+L.page<all.length?off+L.page:null,over_limit:src.over_limit});
  }
  if(p===BASE){
   const rows=await h.all(env,'SELECT '+cols+' FROM receivable_followup_cases WHERE workspace_id=? AND client_id=? ORDER BY closed,updated_at DESC,id LIMIT ? OFFSET ?',...scope,L.page+1,off);
   return reply({cases:rows.slice(0,L.page).map(r=>projection(r,src)),next:rows.length>L.page?off+L.page:null,limits:L,over_limit:src.over_limit});
  }
  const [id,action,...rest]=p.slice(BASE.length+1).split('/');h.ok(uuid(id)&&!rest.length&&(!action||action==='history'),'Fișă nevalidă.');
  const row=await load(env,h,scope,id);
  if(!action)return reply({case:projection(row,src)});
  const rows=await h.all(env,'SELECT v.snapshot FROM receivable_followup_versions v JOIN receivable_followup_cases r ON r.id=v.case_id WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY v.revision DESC LIMIT ? OFFSET ?',...scope,id,L.page+1,off);
  return reply({history:rows.slice(0,L.page).map(v=>{const x=JSON.parse(v.snapshot);return {...x,source_stale:stale(x.source,src)}}),next:rows.length>L.page?off+L.page:null});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');
 strict(q,h,[]);await h.limit(req,env,'receivable-followup-'+ws);
 const b=await readBoundedJSON(req,h.err,8192),create=p===BASE,match=p.match(/^\/api\/receivable-followup-cases\/([a-f0-9-]{36})\/revision$/);
 h.ok((create||match&&uuid(match[1]))&&exact(b,create?['client','document_id','source','data','confirm']:['client','revision','source','data','confirm'])&&b.confirm===true,'Confirmă fișa și observația.');
 const scope=await scoped(b.client),id=create?h.uuid():match[1],old=create?null:await load(env,h,scope,id),document_id=create?b.document_id:old.document_id;
 h.ok(uuid(document_id)&&(!old||Number.isSafeInteger(b.revision)&&b.revision>=1&&b.revision<L.revisions),'Document sau revizie nevalidă.');
 if(old&&old.revision!==b.revision)throw h.err(409,'Revizia s-a schimbat.');
 if(create&&b.data?.outcome==='closed')throw h.err(400,'O fișă nouă este deschisă.');
 let savedSource,guard={sql:'',args:[]},src=null;
 if(old&&b.source===null&&b.data?.outcome==='closed')savedSource=JSON.parse(old.source_json);
 else{
  h.ok(isToken(b.source),'Selectează explicit sursa curentă.');
  src=await liveSource(env,u,h,b.client,today);
  const candidate=currentCandidate(src,document_id);
  if(!candidate||sourceFields.some(k=>b.source[k]!==candidate[k]))throw h.err(409,'Sursa nu mai este eligibilă ori valoarea a fost modificată. Reîncarcă.');
  savedSource=candidateProjection(candidate);
  if(old){const previous=JSON.parse(old.source_json);if(previous.currency!==savedSource.currency||previous.partner_key!==savedSource.partner_key)throw h.err(409,'Identitatea partenerului sau moneda s-a modificat. Închide fișa veche și creează una nouă.');}
  guard=sourceGuard(src,candidate,u,b.client,today,h);
 }
 let data;try{data=normalizeReceivableFollowup(b.data,savedSource,today)}catch(e){throw h.err(400,e.message)}
 if(old&&!data.note)throw h.err(400,'Consemnează motivul revizuirii.');
 const closed=data.outcome==='closed'?1:0,sourceJSON=JSON.stringify(savedSource),dataJSON=JSON.stringify(data);
 let stmt,action;
 if(create){
  stmt=h.sql(env,"INSERT INTO receivable_followup_cases(id,workspace_id,client_id,document_id,revision,source_json,data_json,closed,created_by,changed_by) SELECT ?,?,?,?,1,?,?,0,?,? WHERE "+ownerGuard+" AND (SELECT COUNT(*) FROM receivable_followup_cases WHERE workspace_id=? AND client_id=?)<?"+guard.sql+' RETURNING id,revision',id,...scope,document_id,sourceJSON,dataJSON,u.id,u.id,...sessionArgs(),...scope,L.cases,...guard.args);
  action='receivable_followup.created';
 }else{
  stmt=h.sql(env,"UPDATE receivable_followup_cases SET revision=revision+1,source_json=?,data_json=?,closed=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND revision=? AND "+ownerGuard+guard.sql+' RETURNING id,revision',sourceJSON,dataJSON,closed,u.id,...scope,id,b.revision,...sessionArgs(),...guard.args);
  action='receivable_followup.revised';
 }
 let result;
 try{result=await env.DB.batch([stmt,h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),ws,u.id,action,id)]);}
 catch(e){if(/receivable_followup_guard|UNIQUE constraint failed|CHECK constraint failed/.test(String(e.message)))throw h.err(409,'Există o fișă deschisă, sursa/revizia s-a modificat sau limita a fost atinsă.');throw e;}
 if(!result[0]?.results?.[0])throw h.err(409,'Sursa, fișa sau sesiunea s-a modificat.');
 // Re-read current eligible evidence only for stale flag, never change saved source.
 return reply({case:projection(await load(env,h,scope,id),await liveSource(env,u,h,b.client,today))},201);
}
