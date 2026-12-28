// Private declared variable inputs only; no payroll/tax calculation or changes
// to existing employees, time, absence, payroll handoff, D112, or REGES.
import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {payrollMonthBounds} from './payroll-inputs.js';
const BASE='/api/payroll-variable-evidence';
export const PAYROLL_VARIABLE_LIMITS=Object.freeze({page:25,entries:1000,revisions:50,handoff_entries:100,handoffs:100,minutes:44640});
export const PAYROLL_VARIABLE_CATEGORIES=Object.freeze(['bonus','reimbursement','deduction','other','overtime_observation']);
const L=PAYROLL_VARIABLE_LIMITS;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const version=x=>Number.isSafeInteger(x)&&x>=1;
const refOk=x=>typeof x==='string'&&/^EMP-[A-F0-9]{16}$/.test(x);
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const monthOk=x=>validPeriod(x)&&x<=accountingDay().slice(0,7);
const dataFields=['reference','category','amount','minutes','state','reason_code'];
export function payrollVariableMinor(value){
 if(value===null)return null;
 if(typeof value!=='string'||!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(value))throw Error('Sumă RON pozitivă exactă sau valoare necunoscută explicit.');
 const [a,b='']=value.split(/[.,]/),n=BigInt(a)*100n+BigInt(b.padEnd(2,'0'));
 if(n<=0n||n>999999999999n)throw Error('Sumă RON pozitivă în limita acceptată.');
 return Number(n);
}
const amountText=n=>n===null?null:String(Math.floor(n/100))+'.'+String(n%100).padStart(2,'0');
export function normalizePayrollVariable(data,maxMinutes=L.minutes){
 if(!exact(data,dataFields)||typeof data.reference!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(data.reference)||/\d{13}/.test(data.reference)||!PAYROLL_VARIABLE_CATEGORIES.includes(data.category)||!['declared','cancelled'].includes(data.state)||!['initial','correction','duplicate','withdrawn','source_refresh'].includes(data.reason_code))throw Error('Alege referința opacă, categoria și motivul standard, fără date personale.');
 const amount_minor=payrollVariableMinor(data.amount),minutes=data.minutes;
 if(!(minutes===null||Number.isSafeInteger(minutes)&&minutes>=0&&minutes<=maxMinutes)||amount_minor===null&&minutes===null)throw Error('Declară cel puțin o valoare cunoscută; minutele, dacă există, sunt întregi și limitate.');
 return {reference:data.reference.toUpperCase(),category:data.category,amount:amountText(amount_minor),amount_minor,minutes,state:data.state,reason_code:data.reason_code};
}
export function payrollVariableTotals(rows){
 const totals=PAYROLL_VARIABLE_CATEGORIES.map(category=>({category,known_amount_minor:0,unknown_amount_count:0,entry_count:0}));
 for(const row of rows){
  if(row.source_stale||row.data.state!=='declared')continue;
  const t=totals.find(v=>v.category===row.data.category);if(!t)throw Error('Categorie nevalidă.');
  t.entry_count++;
  if(row.data.amount_minor===null)t.unknown_amount_count++;
  else{
   if(!Number.isSafeInteger(row.data.amount_minor)||row.data.amount_minor<=0)throw Error('Sumă nevalidă.');
   const n=BigInt(t.known_amount_minor)+BigInt(row.data.amount_minor);
   if(n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Subtotal prea mare.');
   t.known_amount_minor=Number(n);
  }
 }
 return totals;
}
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
const employeeMatch="e.workspace_id=r.workspace_id AND e.client_id=r.client_id AND e.id=r.employee_id AND e.employee_ref=r.employee_ref AND e.version=r.employee_version AND date(e.contract_start,'+0 days') IS e.contract_start AND (e.contract_end IS NULL OR date(e.contract_end,'+0 days') IS e.contract_end) AND e.contract_start<=date(r.month||'-01','+1 month','-1 day') AND (e.contract_end IS NULL OR e.contract_end>=r.month||'-01')";
const entryStale="CASE WHEN EXISTS(SELECT 1 FROM payroll_employees e WHERE "+employeeMatch+") THEN 0 ELSE 1 END";
const entryCols='r.id,r.client_id,r.month,r.employee_id,r.employee_ref,r.employee_version,r.revision,r.data_json,r.created_at,r.updated_at,'+entryStale+' AS source_stale';
const entryProjection=r=>{const {data_json,...rest}=r;return {...rest,data:JSON.parse(data_json),source_stale:!!r.source_stale};};
const employeeGuard="EXISTS(SELECT 1 FROM payroll_employees e WHERE e.workspace_id=? AND e.client_id=? AND e.id=? AND e.employee_ref=? AND e.version=? AND e.contract_start=? AND e.contract_end IS ?)";
const employeeArgs=(scope,e)=>[...scope,e.id,e.employee_ref,e.version,e.contract_start,e.contract_end];
const offset=(q,h)=>{const x=q.get('offset')??'0';h.ok(/^\d{1,4}$/.test(x)&&Number(x)<=L.entries,'Pagină nevalidă.');return Number(x);};
const strict=(q,h,ks)=>h.ok([...q.keys()].every(k=>ks.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
async function rowAt(env,h,scope,id){
 const r=await h.first(env,'SELECT '+entryCols+' FROM payroll_variable_entries r WHERE r.workspace_id=? AND r.client_id=? AND r.id=?',...scope,id);
 if(!r)throw h.err(404,'Poziție inexistentă.');return entryProjection(r);
}
async function employeeAt(env,h,scope,id,ver,month){
 const e=await h.first(env,'SELECT id,employee_ref,version,contract_start,contract_end FROM payroll_employees WHERE workspace_id=? AND client_id=? AND id=?',...scope,id);
 if(!e||!refOk(e.employee_ref)||e.version!==ver||!validDueDate(e.contract_start)||(e.contract_end!==null&&!validDueDate(e.contract_end)))throw h.err(409,'Referință pseudonimă ori versiune indisponibilă.');
 const {start,end}=payrollMonthBounds(month);
 if(e.contract_start>end||e.contract_end&&e.contract_end<start)throw h.err(409,'Luna nu intersectează intervalul contractual declarat.');
 const from=e.contract_start>start?e.contract_start:start,to=e.contract_end&&e.contract_end<end?e.contract_end:end;
 const max=(Math.floor((Date.parse(to)-Date.parse(from))/86400000)+1)*1440;
 return {e,max};
}
// One ordered SQL snapshot also acts as the write-time equality guard.
// No employee name, contract documents, free text or previous payroll handoff.
const selectedSQL="SELECT coalesce(json_group_array(json(x)),'[]') AS raw FROM (SELECT json_object('id',r.id,'client_id',r.client_id,'month',r.month,'employee_id',r.employee_id,'employee_ref',r.employee_ref,'employee_version',r.employee_version,'revision',r.revision,'data',json(r.data_json),'created_at',r.created_at,'updated_at',r.updated_at,'source_stale',json('false')) x FROM payroll_variable_entries r JOIN json_each(?) j ON json_extract(j.value,'$.id')=r.id AND json_extract(j.value,'$.revision')=r.revision JOIN payroll_employees e ON "+employeeMatch+" WHERE r.workspace_id=? AND r.client_id=? AND r.month=? AND r.cancelled=0 ORDER BY r.id)";
function selectionInput(entries,h){
 h.ok(Array.isArray(entries)&&entries.length>=1&&entries.length<=L.handoff_entries&&entries.every(x=>exact(x,['id','revision'])&&uuid(x.id)&&version(x.revision))&&new Set(entries.map(x=>x.id)).size===entries.length,'Selectează 1–100 poziții distincte și reviziile curente.');
 return JSON.stringify(entries);
}
async function selected(env,h,scope,month,selection,count){
 const args=[selection,...scope,month],r=await h.first(env,selectedSQL,...args),snapshot=JSON.parse(r.raw);
 if(snapshot.length!==count)throw h.err(409,'Poziție retrasă, sursă modificată sau referință din altă firmă/lună.');
 if(new TextEncoder().encode(r.raw).length>85000)throw h.err(409,'Selecția este prea mare.');
 const source_hash=await h.sha(JSON.stringify([...scope,month,r.raw]));
 return {snapshot,source_hash,totals:payrollVariableTotals(snapshot),raw:r.raw,args};
}
const handoffStale="CASE WHEN EXISTS(SELECT 1 FROM json_each(f.snapshot_json) j WHERE NOT EXISTS(SELECT 1 FROM payroll_variable_entries r JOIN payroll_employees e ON "+employeeMatch+" WHERE r.workspace_id=f.workspace_id AND r.client_id=f.client_id AND r.month=f.month AND r.id=json_extract(j.value,'$.id') AND r.revision=json_extract(j.value,'$.revision') AND r.employee_version=json_extract(j.value,'$.employee_version') AND r.cancelled=0)) THEN 1 ELSE 0 END";
const handoffCols='f.id,f.month,f.source_hash,f.entry_count,f.totals_json,f.created_at,'+handoffStale+' AS source_stale';
const handoffProjection=r=>{const {totals_json,snapshot_json,...rest}=r;return {...rest,totals:JSON.parse(totals_json),source_stale:!!r.source_stale};};
export async function handlePayrollVariableEvidence(req,env,u,h){
 const url=new URL(req.url),q=url.searchParams,p=url.pathname,m=req.method;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const ws=u.workspace_id,tokenHash=await h.sha(h.tokenFrom(req)),sessionArgs=()=>[tokenHash,u.id,h.now(),ws];
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS active WHERE '+ownerGuard,...sessionArgs()))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');};
 const reply=async(v,status=200)=>{await live();return h.json(v,status)};
 async function scoped(client){h.ok(uuid(client),'Alege firma.');await h.checkClient(env,u,client);return [ws,client];}
 const audit=(id,action)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),ws,u.id,action,id);
 const write=async(stmt,id,action)=>{
  let result;try{result=await env.DB.batch([stmt,audit(id,action)])}
  catch(e){if(/payroll_variable_guard|UNIQUE constraint failed|CHECK constraint failed/.test(String(e.message)))throw h.err(409,'Referința există, sursa ori revizia s-a modificat sau limita a fost atinsă.');throw e;}
  if(!result[0]?.results?.[0])throw h.err(409,'Sursa, sesiunea sau revizia s-a modificat ori captura există.');
 };
 await live();
 if(m==='GET'){
  const byMonth=[BASE,BASE+'/employees',BASE+'/handoffs'].includes(p);
  strict(q,h,byMonth?['client','month','offset']:['client','offset']);
  const scope=await scoped(q.get('client')),off=offset(q,h),month=q.get('month');
  if(byMonth){
   h.ok(monthOk(month),'Alege luna observată.');
   if(p===BASE+'/employees'){
    const {start,end}=payrollMonthBounds(month);
    const rows=await h.all(env,"SELECT id,employee_ref,version,contract_start,contract_end FROM payroll_employees WHERE workspace_id=? AND client_id=? AND date(contract_start,'+0 days') IS contract_start AND (contract_end IS NULL OR date(contract_end,'+0 days') IS contract_end) AND contract_start<=? AND (contract_end IS NULL OR contract_end>=?) AND length(employee_ref)=20 AND employee_ref LIKE 'EMP-%' AND substr(employee_ref,5) NOT GLOB '*[^A-F0-9]*' ORDER BY id LIMIT ? OFFSET ?",...scope,end,start,L.page+1,off);
    return reply({employees:rows.slice(0,L.page),next:rows.length>L.page?off+L.page:null});
   }
   if(p===BASE+'/handoffs'){
    const rows=await h.all(env,'SELECT '+handoffCols+' FROM payroll_variable_handoffs f WHERE f.workspace_id=? AND f.client_id=? AND f.month=? ORDER BY created_at DESC,id LIMIT ? OFFSET ?',...scope,month,L.page+1,off);
    return reply({handoffs:rows.slice(0,L.page).map(handoffProjection),next:rows.length>L.page?off+L.page:null});
   }
   const raw=await h.all(env,'SELECT '+entryCols+' FROM payroll_variable_entries r WHERE r.workspace_id=? AND r.client_id=? AND r.month=? ORDER BY r.cancelled,r.updated_at DESC,r.id LIMIT '+(L.entries+1),...scope,month);
   if(raw.length>L.entries)throw h.err(409,'Limita registrului depășită; nu se calculează subtotaluri parțiale.');
   const rows=raw.map(entryProjection);
   return reply({entries:rows.slice(off,off+L.page),next:off+L.page<rows.length?off+L.page:null,totals:payrollVariableTotals(rows),stale_count:rows.filter(x=>x.data.state==='declared'&&x.source_stale).length,cancelled_count:rows.filter(x=>x.data.state==='cancelled').length,limits:L});
  }
  const handoff=p.match(/^\/api\/payroll-variable-evidence\/handoffs\/([a-f0-9-]{36})$/);
  if(handoff&&uuid(handoff[1])){
   const r=await h.first(env,'SELECT '+handoffCols+',f.snapshot_json FROM payroll_variable_handoffs f WHERE f.workspace_id=? AND f.client_id=? AND f.id=?',...scope,handoff[1]);
   if(!r)throw h.err(404,'Captură inexistentă.');
   const entries=JSON.parse(r.snapshot_json);
   return reply({handoff:handoffProjection(r),entries:entries.slice(off,off+L.page),next:off+L.page<entries.length?off+L.page:null});
  }
  const [id,action,...rest]=p.slice(BASE.length+1).split('/');h.ok(uuid(id)&&!rest.length&&(!action||action==='history'),'Poziție nevalidă.');
  const current=await rowAt(env,h,scope,id);
  if(!action)return reply({entry:current});
  const rows=await h.all(env,"SELECT v.snapshot,CASE WHEN EXISTS(SELECT 1 FROM payroll_employees e WHERE e.workspace_id=r.workspace_id AND e.client_id=r.client_id AND e.id=r.employee_id AND e.employee_ref=json_extract(v.snapshot,'$.employee_ref') AND e.version=json_extract(v.snapshot,'$.employee_version') AND e.contract_start<=date(r.month||'-01','+1 month','-1 day') AND (e.contract_end IS NULL OR e.contract_end>=r.month||'-01')) THEN 0 ELSE 1 END source_stale FROM payroll_variable_versions v JOIN payroll_variable_entries r ON r.id=v.entry_id WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY v.revision DESC LIMIT ? OFFSET ?",...scope,id,L.page+1,off);
  return reply({history:rows.slice(0,L.page).map(r=>({...JSON.parse(r.snapshot),source_stale:!!r.source_stale})),next:rows.length>L.page?off+L.page:null});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');
 strict(q,h,[]);
 const preview=p===BASE+'/handoff/preview',handoff=p===BASE+'/handoff';
 if(!preview)await h.limit(req,env,'payroll-variable-'+ws);
 const b=await readBoundedJSON(req,h.err,16384);
 if(preview||handoff){
  h.ok(exact(b,preview?['client','month','entries']:['client','month','entries','source_hash','confirm'])&&monthOk(b.month)&&(preview||b.confirm===true&&hash(b.source_hash)),'Confirmă sursele lunii.');
  const scope=await scoped(b.client),selection=selectionInput(b.entries,h),cur=await selected(env,h,scope,b.month,selection,b.entries.length);
  if(preview)return reply({snapshot:cur.snapshot,source_hash:cur.source_hash,totals:cur.totals});
  if(cur.source_hash!==b.source_hash)throw h.err(409,'Sursele s-au modificat. Reîncarcă previzualizarea.');
  const id=h.uuid();
  await write(h.sql(env,"INSERT INTO payroll_variable_handoffs(id,workspace_id,client_id,month,source_hash,entry_count,snapshot_json,totals_json,created_by) SELECT ?,?,?,?,?,?,?,?,? WHERE "+ownerGuard+" AND (SELECT COUNT(*) FROM payroll_variable_handoffs WHERE workspace_id=? AND client_id=? AND month=?)<? AND ("+selectedSQL+")=? RETURNING id",id,...scope,b.month,cur.source_hash,cur.snapshot.length,cur.raw,JSON.stringify(cur.totals),u.id,...sessionArgs(),...scope,b.month,L.handoffs,...cur.args,cur.raw),id,'payroll_variable.handoff_created');
  const r=await h.first(env,'SELECT '+handoffCols+' FROM payroll_variable_handoffs f WHERE f.workspace_id=? AND f.client_id=? AND f.id=?',...scope,id);
  return reply({handoff:handoffProjection(r)},201);
 }
 const create=p===BASE,match=p.match(/^\/api\/payroll-variable-evidence\/([a-f0-9-]{36})\/revision$/);
 h.ok((create||match&&uuid(match[1]))&&exact(b,create?['client','month','employee_id','employee_version','data','confirm']:['client','revision','employee_version','data','confirm'])&&b.confirm===true,'Confirmă observația.');
 const scope=await scoped(b.client),id=create?h.uuid():match[1],old=create?null:await rowAt(env,h,scope,id),month=create?b.month:old.month,employee_id=create?b.employee_id:old.employee_id;
 h.ok(monthOk(month)&&uuid(employee_id)&&(!old||version(b.revision)&&b.revision<L.revisions),'Lună, referință sau revizie nevalidă.');
 if(old&&(old.revision!==b.revision||old.data.state==='cancelled'))throw h.err(409,'Poziția s-a modificat sau este retrasă.');
 const cancelling=!create&&b.data?.state==='cancelled';
 let e,max=L.minutes,employee_version;
 if(cancelling){
  h.ok(b.employee_version===null||b.employee_version===old.employee_version,'Pentru retragerea unei surse depășite alege versiune nulă.');
  employee_version=old.employee_version;
 }else{
  h.ok(version(b.employee_version),'Alege versiunea curentă a referinței.');
  ({e,max}=await employeeAt(env,h,scope,employee_id,b.employee_version,month));employee_version=e.version;
 }
 let data;try{data=normalizePayrollVariable(b.data,max)}catch(e){throw h.err(400,e.message)}
 if(create)h.ok(data.state==='declared'&&data.reason_code==='initial','Poziția nouă trebuie declarată explicit.');
 else{
  h.ok(data.reference===old.data.reference,'Referința sursă rămâne fixă.');
  if(cancelling)h.ok(['duplicate','withdrawn'].includes(data.reason_code)&&['category','amount_minor','minutes'].every(k=>data[k]===old.data[k]),'Retragerea păstrează valorile originale.');
  else h.ok(data.state==='declared'&&['correction','source_refresh'].includes(data.reason_code),'Alege motivul corecției.');
 }
 let stmt,action;
 if(create){
  stmt=h.sql(env,"INSERT INTO payroll_variable_entries(id,workspace_id,client_id,employee_id,employee_ref,employee_version,month,reference_key,revision,data_json,cancelled,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,1,?,0,?,? WHERE "+ownerGuard+" AND "+employeeGuard+" AND (SELECT COUNT(*) FROM payroll_variable_entries WHERE workspace_id=? AND client_id=? AND month=?)<? RETURNING id",id,...scope,employee_id,e.employee_ref,employee_version,month,data.reference,JSON.stringify(data),u.id,u.id,...sessionArgs(),...employeeArgs(scope,e),...scope,month,L.entries);
  action='payroll_variable.created';
 }else{
  stmt=h.sql(env,"UPDATE payroll_variable_entries SET employee_version=?,data_json=?,cancelled=?,revision=revision+1,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND revision=? AND cancelled=0 AND "+ownerGuard+(cancelling?'':' AND '+employeeGuard)+' RETURNING id',employee_version,JSON.stringify(data),cancelling?1:0,u.id,...scope,id,b.revision,...sessionArgs(),...(cancelling?[]:employeeArgs(scope,e)));
  action='payroll_variable.revised';
 }
 await write(stmt,id,action);return reply({entry:await rowAt(env,h,scope,id)},201);
}
