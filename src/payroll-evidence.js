import {readBoundedJSON} from './request-limits.js';
import {validPeriod,accountingDay} from './workflow.js';
export const PAYROLL_EVIDENCE_LIMITS=Object.freeze({source:200,page:25,historyOffset:10000,minutes:44640});
const {source:MAX,page:PAGE,minutes:MINUTES}=PAYROLL_EVIDENCE_LIMITS;
const BASE='/api/payroll-evidence';
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const shape=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
const counter=x=>Number.isSafeInteger(x)&&x>=0&&x<=MINUTES;
const version=x=>Number.isSafeInteger(x)&&x>=0;
const monthOk=x=>validPeriod(x)&&x<=accountingDay().slice(0,7);
const fields=['employee_id','employee_ref','employee_version','contract_start','contract_end','daily_minutes','time_id','time_version','time_employee_version','worked_minutes','absence_minutes','evidence_id','evidence_version','evidence_employee_version','evidence_time_id','evidence_time_version','leave_minutes','other_minutes'];
// One bounded, ordered SQL statement is both the read source and the write-time equality
// guard. It detects edits, insertions, roster changes and absence evidence changes.
const sourceSQL=`SELECT COALESCE(json_group_array(json(j)),'[]') raw FROM (
 SELECT json_array(e.id,e.employee_ref,e.version,e.contract_start,e.contract_end,e.daily_minutes,
 t.id,t.version,t.employee_version,t.worked_minutes,t.absence_minutes,
 a.id,a.version,a.employee_version,a.time_id,a.time_version,a.leave_minutes,a.other_minutes) j
 FROM payroll_employees e
 LEFT JOIN payroll_monthly_time t ON t.workspace_id=e.workspace_id AND t.client_id=e.client_id AND t.employee_id=e.id AND t.month=?
 LEFT JOIN payroll_absence_evidence a ON a.workspace_id=e.workspace_id AND a.client_id=e.client_id AND a.employee_id=e.id AND a.month=?
 WHERE e.workspace_id=? AND e.client_id=? AND e.contract_start<=date(?||'-01','+1 month','-1 day')
 AND (e.contract_end IS NULL OR e.contract_end>=?||'-01')
 ORDER BY e.id LIMIT ${MAX+1})`;
const args=(u,c,m)=>[m,m,u.workspace_id,c,m,m];
export function reconcilePayrollRow(row){
 const r=Object.fromEntries(fields.map((key,i)=>[key,row[i]])),exceptions=[];
 if(!r.time_id)exceptions.push('missing_time');
 else if(r.time_employee_version!==r.employee_version)exceptions.push('stale_time');
 if(!r.evidence_id)exceptions.push('missing_evidence');
 else if(r.evidence_employee_version!==r.employee_version||r.evidence_time_id!==r.time_id||r.evidence_time_version!==r.time_version)exceptions.push('stale_evidence');
 if(r.evidence_id&&r.time_id&&r.leave_minutes+r.other_minutes!==r.absence_minutes)exceptions.push('absence_mismatch');
 return {...r,exceptions};
}
export const PAYROLL_EXCEPTION_LABELS={missing_time:'Pontaj lunar lipsă',stale_time:'Pontaj de reverificat după modificarea contractului',missing_evidence:'Evidență absențe neconfirmată',stale_evidence:'Evidență depășită',absence_mismatch:'Minutele declarate nu coincid cu absențele din pontaj'};
async function source(env,u,h,client,month,sessionArgs){
 const observed=await h.first(env,`SELECT raw FROM (${sourceSQL}) WHERE ${ownerGuard}`,...args(u,client,month),...sessionArgs());
 if(!observed)throw h.err(403,'Sesiune de cabinet indisponibilă.');
 const {raw}=observed,rows=JSON.parse(raw);
 if(rows.length>MAX)throw h.err(409,'Limita surselor a fost depășită; nu se afișează un rezultat parțial.');
 const records=rows.map(reconcilePayrollRow),source_hash=await h.sha(JSON.stringify([u.workspace_id,client,month,raw]));
 return {raw,records,source_hash,exception_count:records.reduce((n,r)=>n+r.exceptions.length,0)};
}
const csvCell=x=>{let s=String(x??'');if(/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export function payrollHandoffCSV({month,source_hash,records},status){
 const headers=['luna','referinta_interna','norma_zilnica_min','minute_lucrate','minute_absente_pontaj','minute_concediu_declarate','minute_alte_absente_declarate','exceptii','stare_captura','amprenta_sursa'];
 return '\uFEFF'+[headers,...records.map(r=>[month,r.employee_ref,r.daily_minutes,r.worked_minutes,r.absence_minutes,r.leave_minutes,r.other_minutes,r.exceptions.map(k=>PAYROLL_EXCEPTION_LABELS[k]).join(' | '),status,source_hash])].map(r=>r.map(csvCell).join(';')).join('\r\n')+'\r\n';
}
const ownerGuard=`EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))`;
async function auditedMutation(env,u,h,event,target,statement,...params){
 const result=await env.DB.batch([
  h.sql(env,statement,...params),
  h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,target)
 ]);
 return result[0]?.results?.[0]??null;
}
const scopeGuard='EXISTS(SELECT 1 FROM clients c WHERE c.id=? AND c.workspace_id=?)';
const sourceGuard='('+sourceSQL+')'; // scalar source compare inside the mutation
function pagination(q,h,key='offset',max=MAX){const s=q.get(key)??'0';h.ok(/^\d{1,5}$/.test(s)&&Number(s)<=max,'Pagină nevalidă.');return Number(s);}
function strictQuery(q,keys,h){h.ok([...q.keys()].every(k=>keys.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');}
function slice(rows,offset){return {records:rows.slice(offset,offset+PAGE),total:rows.length,next:offset+PAGE<rows.length?offset+PAGE:null};}
const meta='id,month,source_hash,exception_count,created_at,signed_at';
export async function handlePayrollEvidence(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const tokenHash=await h.sha(h.tokenFrom(req)),sessionArgs=()=>[tokenHash,u.id,h.now(),u.workspace_id];
 const requireOwner=async()=>{if(!await h.first(env,'SELECT 1 AS allowed WHERE '+ownerGuard,...sessionArgs()))throw h.err(403,'Sesiune de cabinet indisponibilă.');};
 if(m==='GET')await requireOwner();
 const match=p.match(/^\/api\/payroll-evidence\/handoff\/([a-f0-9-]{36})(?:\/(sign|csv))?$/),id=match?.[1],action=match?.[2];
 if(id&&!uuid(id))throw h.err(404,'Captură inexistentă.');
 if(m==='GET'&&p===BASE){
  strictQuery(q,['client','month','offset','history_offset'],h);
  const client=q.get('client'),month=q.get('month'),offset=pagination(q,h),history_offset=pagination(q,h,'history_offset',10000);
  h.ok(client&&client.length<=80&&monthOk(month),'Alege firma și luna.');
  await h.checkClient(env,u,client);
  const cur=await source(env,u,h,client,month,sessionArgs);
  const snapshots=await h.all(env,`SELECT ${meta} FROM payroll_handoff_snapshots WHERE workspace_id=? AND client_id=? AND month=? AND ${ownerGuard} ORDER BY created_at DESC,id LIMIT ${PAGE+1} OFFSET ?`,u.workspace_id,client,month,...sessionArgs(),history_offset);
  await requireOwner();
  return h.json({...slice(cur.records,offset),source_hash:cur.source_hash,exception_count:cur.exception_count,snapshots:snapshots.slice(0,PAGE).map(s=>({...s,source_stale:s.source_hash!==cur.source_hash})),history_next:snapshots.length>PAGE?history_offset+PAGE:null,limits:PAYROLL_EVIDENCE_LIMITS});
 }
 let saved=null;
 if(id){
  saved=await h.first(env,'SELECT * FROM payroll_handoff_snapshots WHERE workspace_id=? AND id=? AND '+ownerGuard,u.workspace_id,id,...sessionArgs());
  if(!saved)throw h.err(404,'Captură inexistentă.');await h.checkClient(env,u,saved.client_id);
 }
 if(saved&&m==='GET'&&(!action||action==='csv')){
  strictQuery(q,action?[]:['offset'],h);
  let stale=true;try{stale=(await source(env,u,h,saved.client_id,saved.month,sessionArgs)).source_hash!==saved.source_hash}catch(e){if(e.status!==409)throw e}
  const records=JSON.parse(saved.snapshot),status=stale?'ISTORIC - SURSE MODIFICATE':saved.signed_at?'SEMNAT INTERN':'CIORNĂ';
  const metadata={id:saved.id,month:saved.month,source_hash:saved.source_hash,exception_count:saved.exception_count,created_at:saved.created_at,signed_at:saved.signed_at,source_stale:stale};
  if(action==='csv'){
   // Record the authorized private retrieval, never CSV contents or payroll values.
   const csv=payrollHandoffCSV({...metadata,records},status);
   const logged=await h.first(env,`INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE ${ownerGuard} AND EXISTS(SELECT 1 FROM payroll_handoff_snapshots WHERE id=? AND workspace_id=? AND client_id=?) RETURNING id`,h.uuid(),u.workspace_id,u.id,'payroll.handoff_csv',id,...sessionArgs(),id,u.workspace_id,saved.client_id);
   if(!logged)throw h.err(403,'Sesiune de cabinet indisponibilă.');
   return h.json({...metadata,filename:'harvest-input-'+saved.month+'-'+id+'.csv',csv});
  }
  await requireOwner();
  return h.json({...metadata,...slice(records,pagination(q,h))});
 }
 strictQuery(q,[],h);
 if(m!=='POST'||!([BASE+'/absence',BASE+'/handoff'].includes(p)||saved&&action==='sign'))throw h.err(405,'Operațiune nepermisă.');
 await h.limit(req,env,'payroll-evidence-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096);
 const guardArgs=sessionArgs();
 h.ok(b?.confirm===true&&hash(b.source_hash),'Confirmă verificarea privată și sursa curentă.');
 let client,month;
 if(saved){h.ok(shape(b,['confirm','source_hash']),'Date nevalide.');client=saved.client_id;month=saved.month;}
 else {h.ok(typeof b.client==='string'&&b.client.length<=80&&monthOk(b.month),'Alege firma și luna.');client=b.client;month=b.month;await h.checkClient(env,u,client)}
 const cur=await source(env,u,h,client,month,sessionArgs);
 if(cur.source_hash!==b.source_hash)throw h.err(409,'Sursele s-au modificat. Reîncarcă și verifică.');
 const guard=`${ownerGuard} AND ${scopeGuard} AND ${sourceGuard}=?`,ga=[...guardArgs,client,u.workspace_id,...args(u,client,month),cur.raw];
 if(p===BASE+'/absence'){
  h.ok(shape(b,['client','month','source_hash','confirm','employee_id','version','leave_minutes','other_minutes'])&&uuid(b.employee_id)&&version(b.version)&&counter(b.leave_minutes)&&counter(b.other_minutes)&&b.leave_minutes+b.other_minutes<=MINUTES,'Completează doar minute întregi declarate, fără date sensibile.');
  const r=cur.records.find(x=>x.employee_id===b.employee_id);
  if(!r)throw h.err(404,'Referință inexistentă în luna aleasă.');
  if(!r.time_id||r.time_employee_version!==r.employee_version||(r.evidence_version??0)!==b.version)throw h.err(409,'Pontaj sau evidență de reverificat.');
  const evidenceId=h.uuid(),target=r.evidence_id??evidenceId;
  const row=await auditedMutation(env,u,h,r.evidence_id?'payroll.absence_updated':'payroll.absence_created',target,`INSERT INTO payroll_absence_evidence(id,workspace_id,client_id,employee_id,month,employee_version,time_id,time_version,leave_minutes,other_minutes,updated_by)
   SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${guard}
   ON CONFLICT(workspace_id,client_id,employee_id,month) DO UPDATE SET employee_version=excluded.employee_version,time_id=excluded.time_id,time_version=excluded.time_version,leave_minutes=excluded.leave_minutes,other_minutes=excluded.other_minutes,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP,version=payroll_absence_evidence.version+1
   WHERE payroll_absence_evidence.version=? RETURNING id,version`,evidenceId,u.workspace_id,client,r.employee_id,month,r.employee_version,r.time_id,r.time_version,b.leave_minutes,b.other_minutes,u.id,...ga,b.version);
  if(!row)throw h.err(409,'Sursele sau sesiunea s-au modificat.');return h.json({record:row});
 }
 if(p===BASE+'/handoff'){
  h.ok(shape(b,['client','month','source_hash','confirm'])&&cur.records.length>0,'Este necesară cel puțin o referință activă.');
  const snapshotId=h.uuid();
  const row=await auditedMutation(env,u,h,'payroll.handoff_created',snapshotId,`INSERT INTO payroll_handoff_snapshots(id,workspace_id,client_id,month,source_hash,snapshot,exception_count,created_by)
   SELECT ?,?,?,?,?,?,?,? WHERE ${guard} ON CONFLICT(workspace_id,client_id,month,source_hash) DO NOTHING RETURNING id`,snapshotId,u.workspace_id,client,month,cur.source_hash,JSON.stringify(cur.records),cur.exception_count,u.id,...ga);
  if(!row)throw h.err(409,'Captura există deja sau sursele/sesiunea s-au modificat.');return h.json({id:row.id},201);
 }
 if(saved.signed_at||saved.source_hash!==cur.source_hash||saved.exception_count||cur.exception_count||!cur.records.length)throw h.err(409,'Semnare internă permisă doar pentru o captură curentă fără excepții.');
 const row=await auditedMutation(env,u,h,'payroll.handoff_signed',id,`UPDATE payroll_handoff_snapshots SET signed_at=CURRENT_TIMESTAMP,signed_by=? WHERE id=? AND workspace_id=? AND client_id=? AND source_hash=? AND signed_at IS NULL AND exception_count=0 AND ${guard} RETURNING id,signed_at`,u.id,id,u.workspace_id,client,cur.source_hash,...ga);
 if(!row)throw h.err(409,'Captura, sursele sau sesiunea s-au modificat.');
 return h.json({record:row});
}
