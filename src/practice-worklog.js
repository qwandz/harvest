import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';

export const PRACTICE_LIMITS=Object.freeze({clients:500,logs:200,versions:50});
export const PRACTICE_CATEGORIES=Object.freeze(['documents','bookkeeping','payroll','declarations','communication','admin','other']);
export const PRACTICE_CURRENCIES=Object.freeze(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
const UUID=/^[a-f0-9-]{36}$/;
const uuid=x=>typeof x==='string'&&UUID.test(x);
const fields=(b,allowed)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>allowed.includes(k))&&b.confirm===true;
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const clean=(x,max,{required=false}={})=>typeof x==='string'&&x.trim().length<=max&&(!required||x.trim().length>0)&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const planProjection=r=>({id:r.id,client_id:r.client_id,period:r.period,planned_minutes:r.planned_minutes,fee_minor:r.fee_minor,currency:r.currency,scope:r.scope,revision:r.revision,created_at:r.created_at,updated_at:r.updated_at});
const logProjection=r=>({id:r.id,client_id:r.client_id,period:r.period,work_date:r.work_date,minutes:r.minutes,category:r.category,note:r.note,revision:r.revision,created_at:r.created_at,updated_at:r.updated_at,archived_at:r.archived_at});

export function priorPracticePeriod(period){
 if(!validPeriod(period))return null;
 const [year,month]=period.split('-').map(Number);
 if(month===1)return year===2000?null:(year-1)+'-12';
 return year+'-'+String(month-1).padStart(2,'0');
}
export function practiceTotals(rows){
 const totals={planned_minutes:0,recorded_minutes:0,planned_clients:0,entry_count:0,archived_count:0,fees:[]},fees=new Map();
 for(const r of rows){
  totals.recorded_minutes+=r.recorded_minutes;totals.entry_count+=r.entry_count;totals.archived_count+=r.archived_count;
  if(r.plan){
   totals.planned_clients++;totals.planned_minutes+=r.plan.planned_minutes;
   // Zero is an explicit fee; null means no fee entered. Never mix currencies
   // or turn a planned fee into revenue, payment, invoice, or hourly rate.
   if(r.plan.fee_minor!==null){
    const v=fees.get(r.plan.currency)||{currency:r.plan.currency,fee_minor:0,clients:0};v.fee_minor+=r.plan.fee_minor;v.clients++;fees.set(v.currency,v);
   }
  }
 }
 totals.fees=[...fees.values()].sort((a,b)=>a.currency.localeCompare(b.currency));
 return totals;
}
function planInput(b,h){
 const scope=clean(b.scope??'',300),fee=b.fee_minor??null,currency=b.currency??null;
 h.ok(integer(b.planned_minutes,0,100000)&&scope!==null&&
 ((fee===null&&currency===null)||(integer(fee,0,9999999999)&&PRACTICE_CURRENCIES.includes(currency))),
 'Introdu minute planificate întregi (0–100.000), sumă exactă în unități minore și monedă sau lasă onorariul necompletat.');
 return {planned_minutes:b.planned_minutes,fee_minor:fee,currency,scope};
}
function logInput(b,period,today,h){
 const note=clean(b.note??'',240);
 h.ok(validDueDate(b.work_date)&&b.work_date.startsWith(period+'-')&&b.work_date<=today&&integer(b.minutes,1,1440)&&PRACTICE_CATEGORIES.includes(b.category)&&note!==null,
 'Alege o dată validă din luna selectată, cel mult astăzi, categorie și minute întregi (1–1.440).');
 return {work_date:b.work_date,minutes:b.minutes,category:b.category,note};
}
const planJSON=alias=>`json_object('id',${alias}.id,'client_id',${alias}.client_id,'period',${alias}.period,'planned_minutes',${alias}.planned_minutes,'fee_minor',${alias}.fee_minor,'currency',${alias}.currency,'scope',${alias}.scope,'revision',${alias}.revision,'created_at',${alias}.created_at,'updated_at',${alias}.updated_at)`;
const logJSON=alias=>`json_object('id',${alias}.id,'client_id',${alias}.client_id,'period',${alias}.period,'work_date',${alias}.work_date,'minutes',${alias}.minutes,'category',${alias}.category,'note',${alias}.note,'revision',${alias}.revision,'created_at',${alias}.created_at,'updated_at',${alias}.updated_at,'archived_at',${alias}.archived_at)`;
async function report(env,u,h,period,client,today){
 const lim=PRACTICE_LIMITS,prior=priorPracticePeriod(period)||'';
 // One native SQL snapshot for all aggregate/detail values. The cap is on
 // the selected scope, never a silent truncation of a portfolio total.
 const r=await h.first(env,`WITH selected AS(
 SELECT id,workspace_id,substr(name,1,160) AS client_name FROM clients
 WHERE workspace_id=? AND (?='' OR id=?) ORDER BY id LIMIT ${lim.clients+1}
 ), bounded AS(SELECT * FROM selected WHERE (SELECT count(*) FROM selected)<=${lim.clients}),
 log_stats AS(
 SELECT l.client_id,sum(CASE WHEN l.archived_at IS NULL THEN l.minutes ELSE 0 END) AS recorded_minutes,
 sum(l.archived_at IS NULL) AS entry_count,sum(l.archived_at IS NOT NULL) AS archived_count
 FROM practice_logs l JOIN bounded c ON c.id=l.client_id AND c.workspace_id=l.workspace_id
 WHERE l.period=? GROUP BY l.client_id
 ), summary AS(
 SELECT c.id AS client_id,c.client_name,CASE WHEN p.id IS NOT NULL THEN ${planJSON('p')} END AS plan_json,
 coalesce(s.recorded_minutes,0) AS recorded_minutes,coalesce(s.entry_count,0) AS entry_count,coalesce(s.archived_count,0) AS archived_count
 FROM bounded c LEFT JOIN practice_plans p ON p.client_id=c.id AND p.workspace_id=c.workspace_id AND p.period=?
 LEFT JOIN log_stats s ON s.client_id=c.id ORDER BY c.client_name COLLATE NOCASE,c.id
 ), detail AS(
 SELECT l.* FROM practice_logs l JOIN bounded c ON c.id=l.client_id AND c.workspace_id=l.workspace_id
 WHERE ?<>'' AND l.client_id=? AND l.period=? ORDER BY l.archived_at IS NOT NULL,l.work_date DESC,l.created_at DESC,l.id LIMIT ${lim.logs+1}
 ), prior_plan AS(
 SELECT p.* FROM practice_plans p JOIN bounded c ON c.id=p.client_id AND c.workspace_id=p.workspace_id
 WHERE ?<>'' AND p.client_id=? AND p.period=?
 )
 SELECT (SELECT count(*) FROM selected) AS selected_count,
 (SELECT json_group_array(json_object('client_id',client_id,'client_name',client_name,'plan',json(plan_json),'recorded_minutes',recorded_minutes,'entry_count',entry_count,'archived_count',archived_count)) FROM summary) AS rows_json,
 (SELECT json_group_array(${logJSON('d')}) FROM detail d) AS logs_json,
 (SELECT ${planJSON('p')} FROM prior_plan p) AS prior_json`,u.workspace_id,client,client,period,period,client,client,period,client,client,prior);
 const rows=JSON.parse(r.rows_json),logs=JSON.parse(r.logs_json),meta={period,today,client,limits:lim};
 if(r.selected_count>lim.clients||rows.some(v=>v.entry_count+v.archived_count>lim.logs)||logs.length>lim.logs)return {...meta,over_limit:true,rows:[],logs:[],totals:null,prior_plan:null};
 for(const row of rows)row.remaining_minutes=row.plan?row.plan.planned_minutes-row.recorded_minutes:null;
 return {...meta,over_limit:false,rows,logs,totals:practiceTotals(rows),prior_plan:r.prior_json?JSON.parse(r.prior_json):null};
}
export async function handlePracticeWorklog(req,env,u,h){
 const url=new URL(req.url),base='/api/practice-worklog',p=url.pathname,m=req.method;
 if(p!==base&&!p.startsWith(base+'/'))return null;if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const q=url.searchParams,today=accountingDay(),keys=[...q.keys()];
 if(p===base&&m==='GET'){
  const period=q.get('period'),client=q.get('client')||'';
  h.ok(validPeriod(period)&&client.length<=80&&keys.every(k=>['period','client'].includes(k)&&q.getAll(k).length===1),'Alege luna și firma.');
  if(client)await h.checkClient(env,u,client);return h.json(await report(env,u,h,period,client,today));
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 const match=p.match(/^\/api\/practice-worklog\/(plans|logs)(?:\/([a-f0-9-]{36})(?:\/(history|archive))?)?$/);
 if(!match)throw h.err(p===base?405:404,'Operațiune inexistentă.');
 const [,kind,id,suffix]=match,plan=kind==='plans',table=plan?'practice_plans':'practice_logs',versions=plan?'practice_plan_versions':'practice_log_versions',versionKey=plan?'plan_id':'log_id',project=plan?planProjection:logProjection,responseKey=plan?'plan':'log';
 if(id&&suffix==='history'&&m==='GET'){
  if(!await h.first(env,'SELECT id FROM '+table+' WHERE id=? AND workspace_id=?',id,u.workspace_id))throw h.err(404,'Fișă inexistentă.');
  const rows=await h.all(env,'SELECT version_no,revision,changed_at,reason,snapshot FROM '+versions+' WHERE '+versionKey+'=? ORDER BY version_no DESC LIMIT '+(PRACTICE_LIMITS.versions+1),id);
  if(rows.length>PRACTICE_LIMITS.versions)throw h.err(409,'Istoric indisponibil.');
  return h.json({versions:rows.map(r=>({...r,snapshot:JSON.parse(r.snapshot)})),limit:PRACTICE_LIMITS.versions});
 }
 const create=!id&&!suffix&&m==='POST',update=!!id&&!suffix&&m==='PATCH',archive=!plan&&!!id&&suffix==='archive'&&m==='POST';
 if(!create&&!update&&!archive)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'practice-worklog-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096),revision=h.uuid(),newId=id||h.uuid();
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 let stmt,event;
 if(create){
  const allowed=plan?['client','period','planned_minutes','fee_minor','currency','scope','confirm']:['client','period','work_date','minutes','category','note','confirm'];
  h.ok(fields(b,allowed)&&typeof b.client==='string'&&b.client.length>0&&b.client.length<=80&&validPeriod(b.period),'Confirmă firma, luna și salvarea.');
  const client=(await h.checkClient(env,u,b.client)).id;
  if(plan){
   const v=planInput(b,h);stmt=h.sql(env,'INSERT INTO practice_plans(id,workspace_id,client_id,period,planned_minutes,fee_minor,currency,scope,created_by,changed_by,revision) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE '+session,newId,u.workspace_id,client,b.period,v.planned_minutes,v.fee_minor,v.currency,v.scope,u.id,u.id,revision,...sa);event='practice.plan_created';
  }else{
   const v=logInput(b,b.period,today,h);stmt=h.sql(env,'INSERT INTO practice_logs(id,workspace_id,client_id,period,work_date,minutes,category,note,created_by,changed_by,revision) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE '+session,newId,u.workspace_id,client,b.period,v.work_date,v.minutes,v.category,v.note,u.id,u.id,revision,...sa);event='practice.log_created';
  }
 }else{
  const allowed=archive?['revision','reason','confirm']:plan?['revision','reason','planned_minutes','fee_minor','currency','scope','confirm']:['revision','reason','work_date','minutes','category','note','confirm'];
  const reason=clean(b?.reason,180,{required:true});
  h.ok(fields(b,allowed)&&uuid(b.revision)&&reason!==null,'Confirmă revizia și motivul corecției.');
  const row=await h.first(env,'SELECT * FROM '+table+' WHERE id=? AND workspace_id=?',id,u.workspace_id);
  if(!row)throw h.err(404,'Fișă inexistentă.');
  if(row.revision!==b.revision||(!plan&&row.archived_at))throw h.err(409,'Fișa a fost modificată sau arhivată. Reîncarcă lista.');
  if(archive){
   stmt=h.sql(env,'UPDATE practice_logs SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,changed_by=?,reason=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session,u.id,reason,revision,id,u.workspace_id,row.revision,...sa);event='practice.log_archived';
  }else if(plan){
   const v=planInput(b,h);stmt=h.sql(env,'UPDATE practice_plans SET planned_minutes=?,fee_minor=?,currency=?,scope=?,updated_at=CURRENT_TIMESTAMP,changed_by=?,reason=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND '+session,v.planned_minutes,v.fee_minor,v.currency,v.scope,u.id,reason,revision,id,u.workspace_id,row.revision,...sa);event='practice.plan_updated';
  }else{
   const v=logInput(b,row.period,today,h);stmt=h.sql(env,'UPDATE practice_logs SET work_date=?,minutes=?,category=?,note=?,updated_at=CURRENT_TIMESTAMP,changed_by=?,reason=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session,v.work_date,v.minutes,v.category,v.note,u.id,reason,revision,id,u.workspace_id,row.revision,...sa);event='practice.log_corrected';
  }
 }
 // The guarded change, immutable history trigger and metadata-only audit
 // share one D1 batch. A stale/revoked session cannot write or create an audit.
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,newId);
 try{await env.DB.batch([stmt,audit]);}catch(e){if(/practice_guard|practice_immutable|UNIQUE constraint failed: practice_/.test(String(e.message)))throw h.err(409,'Planul există deja, revizia nu mai este disponibilă sau limita a fost atinsă.');throw e}
 const current=await h.first(env,'SELECT * FROM '+table+' WHERE id=? AND workspace_id=?',newId,u.workspace_id);
 if(!current||current.revision!==revision)throw h.err(409,'Fișa sau sesiunea s-a modificat. Reîncarcă lista.');
 return h.json({[responseKey]:project(current)},create?201:200);
}
