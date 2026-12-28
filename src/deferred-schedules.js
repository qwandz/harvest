import {readBoundedJSON} from './request-limits.js';
import {validPeriod,accountingDay} from './workflow.js';
export const DEFERRED_LIMITS=Object.freeze({schedules:100,months:120,versions:50});
export const DEFERRED_CURRENCIES=Object.freeze(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
const MAX=9999999999;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const clean=(v,max,min=1)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v)?v.trim():null;
const normalizedRef=v=>v.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const validDirection=v=>v==='expense'||v==='revenue';
const periodIndex=period=>{if(!validPeriod(period))throw Error('Lună nevalidă.');const [y,m]=period.split('-').map(Number);return (y-2000)*12+m-1};
const periodAt=i=>{if(!integer(i,0,1199))throw Error('Planul depășește intervalul calendaristic 2000–2099.');return (2000+Math.floor(i/12))+'-'+String(i%12+1).padStart(2,'0')};
function splitPlan(plan){
 const {start_period,months,amount_minor}=plan,first=periodIndex(start_period);
 if(!integer(months,1,DEFERRED_LIMITS.months)||!integer(amount_minor,1,MAX))throw Error('Introdu un număr de 1–120 luni și o sumă strict pozitivă în unități minore.');
 const end_period=periodAt(first+months-1),q=Math.floor(amount_minor/months),r=amount_minor%months;
 return {first,end_period,q,r,months,amount_minor};
}
// Exact equal-calendar-month planning only. Deterministically spread the
// remainder over the earliest periods so no period differs by >1 minor unit.
// No statement of recognized expenditure/revenue, VAT, or payments is made.
export function deferredAllocation(plan,selectedPeriod){
 const {first,end_period,q,r,months,amount_minor}=splitPlan(plan),offset=periodIndex(selectedPeriod)-first,elapsed=Math.max(0,Math.min(months,offset+1));
 const current_minor=offset>=0&&offset<months?q+(offset<r?1:0):0;
 const planned_to_minor=q*elapsed+Math.min(elapsed,r);
 return {end_period,current_minor,planned_to_minor,remaining_minor:amount_minor-planned_to_minor,months_elapsed:elapsed};
}
export function deferredMonthlyRows(plan){
 const {first,q,r,months,amount_minor}=splitPlan(plan);
 return Array.from({length:months},(_,i)=>{const current_minor=q+(i<r?1:0),planned_to_minor=q*(i+1)+Math.min(i+1,r);return {period:periodAt(first+i),current_minor,planned_to_minor,remaining_minor:amount_minor-planned_to_minor}});
}
export function deferredTotals(plans){
 const map=new Map();for(const p of plans){if(p.archived_at)continue;
  const key=p.direction+':'+p.currency,t=map.get(key)||{direction:p.direction,currency:p.currency,amount_minor:0,current_minor:0,planned_to_minor:0,remaining_minor:0,count:0};
  for(const f of ['amount_minor','current_minor','planned_to_minor','remaining_minor']){if(!integer(p[f],0,MAX))throw Error('Plan nevalid.');t[f]+=p[f];if(!Number.isSafeInteger(t[f]))throw Error('Total prea mare.');}
  t.count++;map.set(key,t);
 }return [...map.values()].sort((a,b)=>a.direction.localeCompare(b.direction)||a.currency.localeCompare(b.currency));
}
const projection=r=>({id:r.id,client_id:r.client_id,direction:r.direction,title:r.title,reference:r.reference,start_period:r.start_period,months:r.months,amount_minor:r.amount_minor,currency:r.currency,revision:r.revision,created_at:r.created_at,updated_at:r.updated_at,archived_at:r.archived_at});
const fields=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>keys.includes(k))&&b.confirm===true;
const planFields=['direction','title','reference','start_period','months','amount_minor','currency'];
function input(b,h){
 const title=clean(b.title,120),reference=clean(b.reference,100);
 h.ok(title&&reference&&validDirection(b.direction)&&typeof b.currency==='string'&&DEFERRED_CURRENCIES.includes(b.currency),'Completează tipul, denumirea, referința manuală și moneda.');
 const reference_key=normalizedRef(reference);
 h.ok(reference_key&&reference_key.length<=200,'Referință manuală nevalidă.');
 const v={direction:b.direction,title,reference,reference_key,start_period:b.start_period,months:b.months,amount_minor:b.amount_minor,currency:b.currency};
 try{splitPlan(v)}catch(e){throw h.err(400,e.message)}
 return v;
}
const audit=(env,u,h,action,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,target);
export async function handleDeferredSchedules(req,env,u,h){
 const url=new URL(req.url),base='/api/deferred-schedules',p=url.pathname,m=req.method;
 if(p!==base&&!p.startsWith(base+'/'))return null;if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const q=url.searchParams,keys=[...q.keys()];
 if(p===base&&m==='GET'){
  const client=q.get('client'),period=q.get('period');
  h.ok(typeof client==='string'&&client.length>0&&client.length<=80&&validPeriod(period)&&keys.length===2&&keys.every(k=>['client','period'].includes(k)&&q.getAll(k).length===1),'Alege firma și luna de lucru.');
  const c=await h.checkClient(env,u,client),rows=await h.all(env,'SELECT * FROM deferred_schedules WHERE workspace_id=? AND client_id=? ORDER BY archived_at IS NOT NULL,start_period,reference_key,id LIMIT 101',u.workspace_id,c.id);
  if(rows.length>DEFERRED_LIMITS.schedules)return h.json({client:{id:c.id,name:c.name},period,today:accountingDay(),over_limit:true,plans:[],totals:[],limits:DEFERRED_LIMITS});
  let plans,totals;try{plans=rows.map(r=>({...projection(r),...deferredAllocation(r,period)}));totals=deferredTotals(plans)}catch{throw h.err(409,'Datele planurilor nu permit un raport exact. Nu se afișează totaluri parțiale.');}
  return h.json({client:{id:c.id,name:c.name},period,today:accountingDay(),over_limit:false,plans,totals,limits:DEFERRED_LIMITS});
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 const match=p.match(/^\/api\/deferred-schedules\/([a-f0-9-]{36})(?:\/(history|archive))?$/),id=match?.[1],suffix=match?.[2];
 if(p!==base&&!id)throw h.err(404,'Plan inexistent.');
 const get=async()=>{const row=await h.first(env,'SELECT s.* FROM deferred_schedules s JOIN clients c ON c.id=s.client_id AND c.workspace_id=s.workspace_id WHERE s.id=? AND s.workspace_id=?',id,u.workspace_id);if(!row)throw h.err(404,'Plan inexistent.');return row};
 if(id&&suffix==='history'&&m==='GET'){
  await get();const versions=await h.all(env,'SELECT version_no,revision,changed_at,reason,snapshot FROM deferred_schedule_versions WHERE schedule_id=? ORDER BY version_no DESC LIMIT 51',id);
  if(versions.length>DEFERRED_LIMITS.versions)throw h.err(409,'Istoric indisponibil.');
  return h.json({versions:versions.map(v=>({...v,snapshot:JSON.parse(v.snapshot)})),limit:DEFERRED_LIMITS.versions});
 }
 const create=p===base&&m==='POST',update=!!id&&!suffix&&m==='PATCH',archive=!!id&&suffix==='archive'&&m==='POST';
 if(!create&&!update&&!archive)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'deferred-schedules-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096),revision=h.uuid(),target=id||h.uuid();
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
 const guard=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];let statement,event;
 if(create){
  h.ok(fields(b,[...planFields,'client','confirm'])&&typeof b.client==='string'&&b.client.length>0&&b.client.length<=80,'Confirmă firma și salvarea planului.');
  const c=await h.checkClient(env,u,b.client),v=input(b,h);
  statement=h.sql(env,'INSERT INTO deferred_schedules(id,workspace_id,client_id,direction,title,reference,reference_key,start_period,months,amount_minor,currency,revision,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE '+session,target,u.workspace_id,c.id,v.direction,v.title,v.reference,v.reference_key,v.start_period,v.months,v.amount_minor,v.currency,revision,u.id,u.id,...guard);
  event='deferred.created';
 }else{
  const reason=clean(b?.reason,180,3);
  h.ok(fields(b,archive?['revision','reason','confirm']:[...planFields,'revision','reason','confirm'])&&typeof b.revision==='string'&&UUID.test(b.revision)&&reason!==null,'Confirmă revizia și motivul corecției (minimum 3 caractere).');
  const row=await get();if(row.archived_at||row.revision!==b.revision)throw h.err(409,'Planul a fost modificat sau arhivat. Reîncarcă lista.');
  if(archive){statement=h.sql(env,'UPDATE deferred_schedules SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,revision=?,changed_by=?,reason=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session,revision,u.id,reason,id,u.workspace_id,row.revision,...guard);event='deferred.archived'}
  else{const v=input(b,h);statement=h.sql(env,'UPDATE deferred_schedules SET direction=?,title=?,reference=?,reference_key=?,start_period=?,months=?,amount_minor=?,currency=?,updated_at=CURRENT_TIMESTAMP,revision=?,changed_by=?,reason=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session,v.direction,v.title,v.reference,v.reference_key,v.start_period,v.months,v.amount_minor,v.currency,revision,u.id,reason,id,u.workspace_id,row.revision,...guard);event='deferred.updated'}
 }
 try{await env.DB.batch([statement,audit(env,u,h,event,target)])}
 catch(e){if(/deferred_guard|deferred_immutable|UNIQUE constraint failed: deferred_/.test(String(e?.message??'')))throw h.err(409,'Referința există deja sau limita planului/istoricului a fost atinsă. Reîncarcă lista.');throw e}
 const current=await h.first(env,'SELECT * FROM deferred_schedules WHERE id=? AND workspace_id=?',target,u.workspace_id);
 if(!current||current.revision!==revision)throw h.err(409,'Planul sau sesiunea s-a modificat. Reîncarcă lista.');
 return h.json({plan:projection(current)},create?201:200);
}
