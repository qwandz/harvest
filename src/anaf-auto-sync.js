// Optional nightly import. Only firms with a confirmed access check are read, so
// a refused mandate stops later runs until the owner checks that firm again.
// An ANAF outage does not: the firm is tried again the next night.
import {readBoundedJSON,REQUEST_LIMITS} from './request-limits.js';
export const AUTO_DAYS=30,FIRMS_PER_TICK=2,PARTIAL_RUNS=5,NIGHT=12*3600;
const settings=(h,env,w)=>h.first(env,'SELECT enabled,frequency,budget,state,updated_at FROM anaf_auto_sync WHERE workspace_id=?',w);
export async function handleAnafAuto(req,env,u,h){
 const p=new URL(req.url).pathname;if(p!=='/api/anaf/auto')return null;
 h.accountant(u);const w=u.workspace_id;
 if(req.method==='GET'){
  const s=await settings(h,env,w)||{enabled:0,frequency:'daily',budget:200,state:'ready'};
  if(new URL(req.url).searchParams.get('mode')==='alert')return h.json({reauthorize:s.enabled===1&&s.state==='reauthorize'});
  // Latest report per firm over every window; the newest complete list wins.
  const firms=await h.all(env,`SELECT c.id,c.name,c.cui,k.state AS access,k.checked_at,
    (SELECT max(json_extract(r.report,'$.lastComplete')) FROM anaf_sync_reports r WHERE r.workspace_id=c.workspace_id AND r.client_id=c.id AND json_extract(r.report,'$.cui')=c.cui) AS last_complete,
    (SELECT json_extract(r.report,'$.gap') FROM anaf_sync_reports r WHERE r.workspace_id=c.workspace_id AND r.client_id=c.id AND json_extract(r.report,'$.cui')=c.cui ORDER BY r.updated_at DESC LIMIT 1) AS gap,
    (SELECT json_object('at',a.started_at,'outcome',a.outcome,'imported',a.imported,'message',a.message) FROM anaf_auto_runs a WHERE a.workspace_id=c.workspace_id AND a.client_id=c.id ORDER BY a.started_at DESC LIMIT 1) AS auto
   FROM clients c LEFT JOIN integration_checks k ON k.workspace_id=c.workspace_id AND k.client_id=c.id AND k.provider='anaf' WHERE c.workspace_id=? ORDER BY c.name LIMIT 500`,w);
  return h.json({settings:s,firms:firms.map(f=>({...f,gap:f.gap?JSON.parse(f.gap):null,auto:f.auto?JSON.parse(f.auto):null})),used:(await h.first(env,'SELECT COALESCE(sum(requests),0) n FROM anaf_auto_runs WHERE workspace_id=? AND started_at>?',w,h.now()-NIGHT)).n});
 }
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'anaf-auto-'+w);const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.auth),budget=Number(b.budget);
 h.ok(typeof b.enabled==='boolean'&&['daily','weekly'].includes(b.frequency)&&Number.isInteger(budget)&&budget>=20&&budget<=1000,'Alege frecvența și un buget între 20 și 1000 de cereri.');
 h.ok(!b.enabled||b.confirm===true,'Confirmă că ai mandat pentru firmele verificate.');
 if(b.enabled&&!await h.first(env,'SELECT 1 ok FROM anaf_connections WHERE workspace_id=?',w))throw h.err(409,'Autorizează ANAF înainte de a porni importul automat.');
 await env.DB.batch([
  h.sql(env,"INSERT INTO anaf_auto_sync(workspace_id,enabled,frequency,budget,state,owner_id) VALUES(?,?,?,?,'ready',?) ON CONFLICT(workspace_id) DO UPDATE SET enabled=excluded.enabled,frequency=excluded.frequency,budget=excluded.budget,state='ready',owner_id=excluded.owner_id,updated_at=CURRENT_TIMESTAMP",w,b.enabled?1:0,b.frequency,budget,u.id),
  h.audit(env,u,b.enabled?'anaf.auto_enabled':'anaf.auto_disabled',w)
 ]);
 return h.json({settings:await settings(h,env,w)});
}
/** One cron tick. `sync(u,client)` performs the same guarded import as the button. */
export async function runAnafAuto(env,h,sync){
 const now=h.now();
 await h.run(env,'DELETE FROM anaf_auto_runs WHERE started_at<?',now-90*86400);
 const due=await h.all(env,`SELECT s.workspace_id,s.owner_id,s.budget,c.id AS client_id FROM anaf_auto_sync s
   JOIN workspaces w ON w.id=s.workspace_id AND w.access_mode<>'pilot'
   JOIN users o ON o.id=s.owner_id AND o.workspace_id=s.workspace_id AND o.role='accountant'
   JOIN anaf_connections ac ON ac.workspace_id=s.workspace_id
   JOIN clients c ON c.workspace_id=s.workspace_id
   JOIN integration_checks k ON k.workspace_id=s.workspace_id AND k.client_id=c.id AND k.provider='anaf'
    AND (k.state='verified' OR ((k.http_status IS NULL OR k.http_status=429 OR k.http_status>=500) AND EXISTS(SELECT 1 FROM anaf_sync_reports q WHERE q.workspace_id=s.workspace_id AND q.client_id=c.id)))
  WHERE s.enabled=1 AND s.state='ready'
   AND (SELECT COALESCE(sum(r.requests),0) FROM anaf_auto_runs r WHERE r.workspace_id=s.workspace_id AND r.started_at>?)<s.budget
   AND NOT EXISTS(SELECT 1 FROM anaf_auto_runs r WHERE r.workspace_id=s.workspace_id AND r.client_id=c.id AND r.outcome<>'partial' AND r.started_at>?-(CASE s.frequency WHEN 'weekly' THEN 6*86400+43200 ELSE 43200 END))
   AND (SELECT count(*) FROM anaf_auto_runs r WHERE r.workspace_id=s.workspace_id AND r.client_id=c.id AND r.started_at>?)<?
  ORDER BY COALESCE((SELECT max(started_at) FROM anaf_auto_runs r WHERE r.workspace_id=s.workspace_id AND r.client_id=c.id),0),c.id LIMIT ?`,now-NIGHT,now,now-NIGHT,PARTIAL_RUNS,FIRMS_PER_TICK);
 for(const x of due){
  const u={...await h.first(env,'SELECT u.id,u.name,u.workspace_id,u.role,w.access_mode FROM users u JOIN workspaces w ON w.id=u.workspace_id WHERE u.id=?',x.owner_id)},c=await h.first(env,'SELECT * FROM clients WHERE id=?',x.client_id),id=h.uuid();
  // The row is written before the call: a crashed run is not repeated the same night.
  await h.run(env,"INSERT INTO anaf_auto_runs(id,workspace_id,client_id,started_at,outcome) VALUES(?,?,?,?,'running')",id,x.workspace_id,c.id,h.now());
  let outcome='failed',imported=0,requests=1,message='',expired=false;
  try{const r=await sync(u,c);outcome=r.remaining?'partial':r.complete?'complete':'failed';imported=r.imported;requests=1+r.attempted;message=r.failures?r.failures+' facturi cu erori. Reîncearcă din import.':''}
  catch(e){expired=e.anafAuthReason==='token_http'&&e.httpStatus<500||e.httpStatus===401;message=expired?'Autorizarea ANAF a expirat.':e.status&&!e.anafAuthReason?String(e.message).slice(0,200):'Importul nu a fost confirmat.'}
  await env.DB.batch([
   h.sql(env,'UPDATE anaf_auto_runs SET outcome=?,imported=?,requests=?,message=? WHERE id=?',outcome,imported,requests,message,id),
   h.audit(env,u,'anaf.auto_synced',c.id,outcome),
   ...(expired?[h.sql(env,"UPDATE anaf_auto_sync SET state='reauthorize' WHERE workspace_id=?",x.workspace_id)]:[])
  ]);
 }
 return due.length;
}
