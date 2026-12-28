// Explicit owner timer for existing monthly tasks. No automatic worklogs,
// payroll, billing, task status changes, idle detection, or staff monitoring.
// FGO activity tracking and Kimai timer concepts are references only, no code.
import {readBoundedJSON} from './request-limits.js';
import {validPeriod} from './workflow.js';

const BASE='/api/owner-task-timer';
export const OWNER_TASK_TIMER_LIMITS=Object.freeze({page:25,sessions:5000,revisions:50,max_seconds:86400,reason:300});
const L=OWNER_TASK_TIMER_LIMITS;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const segment=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
export function ownerTimerElapsed(start,stop){
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(stop)||start<0||stop<0)return null;
 const delta=stop-start;
 return Number.isSafeInteger(delta)&&delta>=0&&delta<=L.max_seconds?delta:null;
}
export function ownerTimerReviewInput(b){
 if(!['corrected','discarded'].includes(b?.outcome)||typeof b.reason!=='string'||!b.reason.trim()||b.reason.trim().length>L.reason||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(b.reason))throw Error('Consemnează motivul revizuirii, fără informații personale.');
 if(b.outcome==='corrected'?!(Number.isSafeInteger(b.corrected_seconds)&&b.corrected_seconds>=0&&b.corrected_seconds<=L.max_seconds):b.corrected_seconds!==null)throw Error('Declară secunde întregi (0–86.400) sau valoare nulă pentru excludere.');
 return {state:b.outcome,effective_seconds:b.corrected_seconds,reason:b.reason.trim()};
}
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
const taskEligible="t.status IN ('open','submitted') AND length(t.title) BETWEEN 1 AND 240 AND length(t.updated_at) BETWEEN 1 AND 80 AND t.period GLOB '20[0-9][0-9]-[0-9][0-9]' AND date(t.period||'-01','+0 days') IS t.period||'-01'";
const stale="CASE WHEN EXISTS(SELECT 1 FROM workflow_tasks t WHERE t.workspace_id=r.workspace_id AND t.client_id=r.client_id AND t.id=r.task_id AND t.title IS r.task_title AND t.period IS r.task_period AND t.status IS r.task_status_at_start AND t.updated_at IS r.task_updated_at) THEN 0 ELSE 1 END";
const cols='r.id,r.client_id,r.task_id,r.task_title,r.task_period,r.task_status_at_start,r.task_updated_at,r.revision,r.started_at,r.stopped_at,r.raw_elapsed_seconds,r.effective_seconds,r.state,r.reason,r.created_at,r.updated_at,'+stale+' AS task_stale';
const project=r=>r?{...r,task_stale:!!r.task_stale}:null;
const offset=(q,h)=>{const x=q.get('offset')??'0';h.ok(/^\d{1,5}$/.test(x)&&Number(x)<=L.sessions,'Pagină nevalidă.');return Number(x);};
const strict=(q,h,ks)=>h.ok([...q.keys()].every(k=>ks.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
async function current(env,h,scope,id){
 const r=await h.first(env,'SELECT '+cols+' FROM owner_task_timer_sessions r WHERE r.workspace_id=? AND r.owner_id=? AND r.client_id=? AND r.id=?',...scope,id);
 if(!r)throw h.err(404,'Interval inexistent.');return project(r);
}
async function activeTimer(env,h,ws,owner){
 return project(await h.first(env,'SELECT '+cols+' FROM owner_task_timer_sessions r WHERE r.workspace_id=? AND r.owner_id=? AND r.stopped_at IS NULL',ws,owner));
}
async function serverNow(env,h){
 const r=await h.first(env,'SELECT unixepoch() AS server_now');return r.server_now;
}
export async function handleOwnerTaskTimer(req,env,u,h){
 const url=new URL(req.url),q=url.searchParams,p=url.pathname,m=req.method;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const ws=u.workspace_id,tokenHash=await h.sha(h.tokenFrom(req)),sessionArgs=()=>[tokenHash,u.id,h.now(),ws];
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS active WHERE '+ownerGuard,...sessionArgs()))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');};
 const reply=async(v,status=200)=>{await live();return h.json(v,status)};
 async function scoped(client){h.ok(segment(client),'Alege firma.');await h.checkClient(env,u,client);return [ws,u.id,client];}
 const audit=(id,action)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),ws,u.id,action,id);
 await live();
 if(m==='GET'){
  if(p===BASE+'/active'){
   strict(q,h,[]);return reply({active:await activeTimer(env,h,ws,u.id),server_now:await serverNow(env,h)});
  }
  strict(q,h,p===BASE||p===BASE+'/tasks'?['client','period','offset']:['client','offset']);
  const scope=await scoped(q.get('client')),off=offset(q,h),period=q.get('period');
  if(p===BASE||p===BASE+'/tasks'){
   h.ok(validPeriod(period),'Alege perioada sarcinii.');
   if(p===BASE+'/tasks'){
    const rows=await h.all(env,'SELECT t.id,t.client_id,t.period,t.title,t.status,t.updated_at FROM workflow_tasks t WHERE t.workspace_id=? AND t.client_id=? AND t.period=? AND '+taskEligible+' ORDER BY t.id LIMIT ? OFFSET ?',ws,scope[2],period,L.page+1,off);
    return reply({tasks:rows.slice(0,L.page),next:rows.length>L.page?off+L.page:null});
   }
   const rows=await h.all(env,'SELECT '+cols+' FROM owner_task_timer_sessions r WHERE r.workspace_id=? AND r.owner_id=? AND r.client_id=? AND r.task_period=? ORDER BY r.started_at DESC,r.id LIMIT ? OFFSET ?',...scope,period,L.page+1,off);
   return reply({records:rows.slice(0,L.page).map(project),active:await activeTimer(env,h,ws,u.id),next:rows.length>L.page?off+L.page:null,server_now:await serverNow(env,h),limits:L});
  }
  const [id,action,...rest]=p.slice(BASE.length+1).split('/');
  h.ok(uuid(id)&&!rest.length&&(!action||action==='history'),'Interval nevalid.');
  const record=await current(env,h,scope,id);
  if(!action)return reply({record,server_now:await serverNow(env,h)});
  const rows=await h.all(env,'SELECT v.snapshot FROM owner_task_timer_versions v JOIN owner_task_timer_sessions r ON r.id=v.session_id WHERE r.workspace_id=? AND r.owner_id=? AND r.client_id=? AND r.id=? ORDER BY v.revision DESC LIMIT ? OFFSET ?',...scope,id,L.page+1,off);
  return reply({history:rows.slice(0,L.page).map(v=>({...JSON.parse(v.snapshot),task_stale:record.task_stale})),next:rows.length>L.page?off+L.page:null});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');
 strict(q,h,[]);
 const start=p===BASE+'/start',match=p.match(/^\/api\/owner-task-timer\/([a-f0-9-]{36})\/(stop|review)$/);
 const stop=match?.[2]==='stop';
 h.ok(start||match&&uuid(match[1]),'Operațiune nevalidă.');
 // Closing an active interval must not be denied by a quota consumed by
 // unrelated start/review actions. Owner/session/CAS and one active interval
 // still bound all successful stop operations. Starts/reviews retain limits.
 if(!stop)await h.limit(req,env,'owner-task-timer-'+ws);
 const b=await readBoundedJSON(req,h.err,4096);
 h.ok(exact(b,start?['client','task_id','confirm']:stop?['client','revision','confirm']:['client','revision','outcome','corrected_seconds','reason','confirm'])&&b.confirm===true,'Confirmă explicit operațiunea.');
 const scope=await scoped(b.client),id=start?h.uuid():match[1];
 let stmt,action;
 if(start){
  h.ok(uuid(b.task_id),'Selectează sarcina.');
  // D1 clock at write, not browser time. Unique partial index enforces one
  // active interval across firms even when started in parallel tabs.
  stmt=h.sql(env,"INSERT INTO owner_task_timer_sessions(id,workspace_id,client_id,owner_id,task_id,task_title,task_period,task_status_at_start,task_updated_at,revision,started_at,state,reason) SELECT ?,t.workspace_id,t.client_id,?,t.id,t.title,t.period,t.status,t.updated_at,1,unixepoch(),'active','' FROM workflow_tasks t WHERE t.workspace_id=? AND t.client_id=? AND t.id=? AND "+taskEligible+" AND "+ownerGuard+
   " AND NOT EXISTS(SELECT 1 FROM owner_task_timer_sessions r WHERE r.workspace_id=? AND r.owner_id=? AND r.stopped_at IS NULL) AND (SELECT COUNT(*) FROM owner_task_timer_sessions r WHERE r.workspace_id=? AND r.owner_id=?)<? RETURNING id,revision",id,u.id,ws,b.client,b.task_id,...sessionArgs(),ws,u.id,ws,u.id,L.sessions);
  action='owner_task_timer.started';
 }else{
  const prior=await current(env,h,scope,id);
  h.ok(Number.isSafeInteger(b.revision)&&b.revision>=1&&b.revision<L.revisions,'Revizie nevalidă.');
  if(prior.revision!==b.revision)throw h.err(409,'Revizia s-a modificat. Reîncarcă.');
  if(stop){
   if(prior.state!=='active')throw h.err(409,'Intervalul nu mai este activ.');
   // SQLite unixepoch() is stable within one statement. Wall-clock reversal
   // or interval >24h closes the timer but leaves both durations unknown.
   // Stopping never requires the source task to still be open or present.
   const delta='CASE WHEN unixepoch()-started_at BETWEEN 0 AND 86400 THEN unixepoch()-started_at END';
   stmt=h.sql(env,"UPDATE owner_task_timer_sessions SET revision=revision+1,stopped_at=unixepoch(),raw_elapsed_seconds="+delta+",effective_seconds="+delta+",state=CASE WHEN ("+delta+") IS NULL THEN 'needs_review' ELSE 'stopped' END,reason='Oprire explicită',updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND owner_id=? AND client_id=? AND id=? AND revision=? AND state='active' AND "+ownerGuard+" RETURNING id,revision",...scope,id,b.revision,...sessionArgs());
   action='owner_task_timer.stopped';
  }else{
   if(prior.state==='active')throw h.err(409,'Oprește intervalul înainte de revizuire.');
   let data;try{data=ownerTimerReviewInput(b)}catch(e){throw h.err(400,e.message)}
   stmt=h.sql(env,"UPDATE owner_task_timer_sessions SET revision=revision+1,state=?,effective_seconds=?,reason=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND owner_id=? AND client_id=? AND id=? AND revision=? AND state<>'active' AND "+ownerGuard+" RETURNING id,revision",data.state,data.effective_seconds,data.reason,...scope,id,b.revision,...sessionArgs());
   action='owner_task_timer.reviewed';
  }
 }
 let result;
 try{result=await env.DB.batch([stmt,audit(id,action)])}
 catch(e){if(/owner_task_timer_guard|UNIQUE constraint failed: owner_task_timer|CHECK constraint failed/.test(String(e.message)))throw h.err(409,'Interval activ, sarcină, revizie sau limită indisponibilă.');throw e;}
 if(!result[0]?.results?.[0])throw h.err(409,'Sarcină, interval, revizie sau sesiune modificată; verifică intervalul activ.');
 return reply({record:await current(env,h,scope,id),server_now:await serverNow(env,h)},201);
}
