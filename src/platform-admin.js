// Operator panel for the original private workspace only. Shows release and
// service metadata, never documents, clients, keys or other cabinets' contents.
import {changeFiscalRules} from './fiscal-rules.js';
import {handlePlatformJobs,changePlatformJobs} from './platform-jobs.js';
import {isPilot} from './plans.js';
import {readBoundedJSON,REQUEST_LIMITS} from './request-limits.js';
export const PLATFORM_WORKSPACE='harvest-owner';
// Checked against migrations/ by test/platform-admin.test.js.
export const EXPECTED_MIGRATION='0158_takeover_layouts.sql';
export const USAGE_METRICS=Object.freeze({
 stored_bytes:{label:'Spațiu nou ocupat de originale',unit:'bytes',fallback:'Încărcările manuale existente rămân descărcabile. Primește actele noi prin import EML sau amână loturile mari.'},
 uploads:{label:'Documente primite',unit:'count',fallback:'Originalele deja primite rămân accesibile; actele noi se pot aduna la client până la revizuirea limitei.'},
 downloads:{label:'Descărcări de originale',unit:'count',fallback:'Folosește arhiva lunară pentru descărcare grupată.'},
 anaf_calls:{label:'Apeluri ANAF e-Factura',unit:'count',fallback:'Descarcă ZIP-ul din SPV și încarcă-l manual în dosarul firmei.'},
 connector_calls:{label:'Apeluri către programe externe',unit:'count',fallback:'Exportă fișierul din programul sursă și importă-l manual.'}
});
const month=day=>day.slice(0,7);
const isOperator=u=>u?.workspace_id===PLATFORM_WORKSPACE&&u.role==='accountant';
export const countUsage=(env,workspace,metric,amount=1)=>env.DB.prepare("INSERT INTO usage_daily(day,workspace_id,metric,amount) VALUES(date('now'),?,?,?) ON CONFLICT(day,workspace_id,metric) DO UPDATE SET amount=amount+excluded.amount").bind(workspace,metric,Math.max(0,Math.trunc(amount)));
/** Metering must never break the user's operation. */
export async function recordUsage(env,workspace,metric,amount){try{await countUsage(env,workspace,metric,amount).run()}catch{}}

// Keep only known static route positions. Identifiers may look like ordinary words.
const modules=new Set('documents clients originals assistant platform anaf messages reports declarations login logout register connections tasks payroll portal'.split(' '));
const fixedRoutes=new Set(['/api/originals/copies','/api/assistant/laws','/api/platform/jobs','/api/anaf/auto']);
function maskRoute(path){
 if(fixedRoutes.has(path))return path;
 const [,prefix,area,...rest]=path.split('/');
 if(prefix!=='api')return '/:id';
 if(!modules.has(area))return '/api/:id';
 if(area==='documents'&&rest.length===2&&rest[1]==='file')return '/api/documents/:id/file';
 return '/api/'+area+(rest.length?'/:id':'');
}
const errorKinds=new Set(['Error','TypeError','RangeError','SyntaxError','ReferenceError','URIError','AbortError','TimeoutError','DataError','QuotaExceededError']);
const methods=new Set(['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS']);
/** Stores a support code without the message, query, body, user or token. */
export async function recordFailure(env,req,error){
 const code='HV-'+Array.from(crypto.getRandomValues(new Uint8Array(5)),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
 try{
  const name=error?.name,kind=errorKinds.has(name)?name:'Error';
  await env.DB.batch([
   env.DB.prepare('INSERT INTO runtime_errors(code,method,route,kind) VALUES(?,?,?,?)').bind(code,methods.has(req.method)?req.method:'OTHER',maskRoute(new URL(req.url).pathname),kind),
   env.DB.prepare("DELETE FROM runtime_errors WHERE created_at<datetime('now','-90 days')").bind()
  ]);
 }catch{}
 return code;
}
export function usageState(amount,limit){
 if(!Number.isSafeInteger(limit)||limit<=0)return 'unset';
 return amount>=limit?'over':amount*5>=limit*4?'near':'ok';
}
export async function handlePlatform(req,env,u,h){
 const url=new URL(req.url),p=url.pathname;
 if(p==='/api/access-request'){
  h.accountant(u);
  const current=()=>h.first(env,'SELECT state,requested_at,decided_at FROM workspace_access_requests WHERE workspace_id=?',u.workspace_id);
  if(req.method==='GET')return h.json({pilot:isPilot(u),request:await current()});
  if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
  if(!isPilot(u))throw h.err(409,'Cabinetul are deja acces la conexiuni reale.');
  const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.auth);h.ok(b?.confirm===true,'Confirmă solicitarea.');
  await env.DB.batch([
   h.sql(env,"INSERT INTO workspace_access_requests(workspace_id,requested_by) VALUES(?,?) ON CONFLICT(workspace_id) DO UPDATE SET state='pending',requested_by=excluded.requested_by,requested_at=CURRENT_TIMESTAMP,decided_by=NULL,decided_at=NULL WHERE workspace_access_requests.state!='pending'",u.workspace_id,u.id),
   h.audit(env,u,'access.requested',u.workspace_id)
  ]);
  return h.json({pilot:true,request:await current()},201);
 }
 if(!p.startsWith('/api/platform'))return null;
 if(!isOperator(u))throw h.err(403,'Panoul platformei aparține administratorului Harvest.');
 const jobs=await handlePlatformJobs(req,env,u,h);if(jobs)return jobs;
 if(p==='/api/platform'&&req.method==='GET'){
  const [applied,errors,cabinets,usage,limits]=await Promise.all([
   h.first(env,'SELECT name,applied_at FROM d1_migrations ORDER BY id DESC LIMIT 1').catch(()=>null),
   h.all(env,'SELECT code,method,route,kind,created_at FROM runtime_errors ORDER BY created_at DESC,code LIMIT 30'),
   h.all(env,`SELECT w.id,w.name,w.access_mode,w.created_at,(SELECT count(*) FROM clients c WHERE c.workspace_id=w.id) AS firms,(SELECT count(*) FROM documents d WHERE d.workspace_id=w.id) AS documents,
    r.state AS request,r.requested_at,EXISTS(SELECT 1 FROM anaf_connections a WHERE a.workspace_id=w.id) AS anaf_connected
    FROM workspaces w LEFT JOIN workspace_access_requests r ON r.workspace_id=w.id ORDER BY CASE WHEN r.state='pending' THEN 0 ELSE 1 END,w.created_at DESC LIMIT 200`),
   h.all(env,"SELECT substr(day,1,7) AS month,metric,sum(amount) AS amount FROM usage_daily WHERE day>=date('now','start of month','-2 months') GROUP BY month,metric"),
   h.all(env,'SELECT metric,monthly_limit FROM platform_limits')
  ]);
  const thisMonth=month(new Date().toISOString()),limitOf=new Map(limits.map(x=>[x.metric,x.monthly_limit]));
  return h.json({
   release:{revision:/^[a-f0-9]{7,40}$/.test(env.HARVEST_REVISION??'')?env.HARVEST_REVISION:null,tested_run:/^\d{1,20}$/.test(env.HARVEST_TEST_RUN??'')?env.HARVEST_TEST_RUN:null},
   migration:{expected:EXPECTED_MIGRATION,applied:applied?.name??null,applied_at:applied?.applied_at??null,current:applied?applied.name===EXPECTED_MIGRATION:null},
   services:[
    ['Bază de date',true],['Criptarea cheilor',h.encryptionReady(env)],
    ['Validator ANAF',env.ANAF_VALIDATOR_ENABLED==='true'],['Citire RO e-Transport',env.ANAF_ETRANSPORT_ENABLED==='true'],
    ['Sincronizare Sorted',env.HARVEST_SORTED_REAL_SYNC_ENABLED==='true']
   ].map(([name,on])=>({name,on:!!on})),
   errors,cabinets:cabinets.map(c=>({...c,anaf_connected:!!c.anaf_connected})),
   usage:Object.entries(USAGE_METRICS).map(([metric,info])=>{
    const amount=usage.find(x=>x.month===thisMonth&&x.metric===metric)?.amount??0,limit=limitOf.get(metric)??null;
    return {metric,...info,amount,limit,state:usageState(amount,limit),history:usage.filter(x=>x.metric===metric).map(({month,amount})=>({month,amount}))};
   })
  });
 }
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.auth);h.ok(b?.confirm===true,'Confirmă operațiunea.');
 const job=await changePlatformJobs(p,b,env,u,h);if(job)return job;
 const rule=await changeFiscalRules(p,b,env,u,h);if(rule)return rule;
 if(p==='/api/platform/limit'){
  h.ok(Object.hasOwn(USAGE_METRICS,b.metric)&&(b.limit===null||Number.isSafeInteger(b.limit)&&b.limit>0),'Limită invalidă.');
  await (b.limit===null?h.run(env,'DELETE FROM platform_limits WHERE metric=?',b.metric):h.run(env,'INSERT INTO platform_limits(metric,monthly_limit,updated_by) VALUES(?,?,?) ON CONFLICT(metric) DO UPDATE SET monthly_limit=excluded.monthly_limit,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP',b.metric,b.limit,u.id));
  return h.json({ok:true});
 }
 if(p==='/api/platform/access'){
  h.ok(typeof b.workspace_id==='string'&&['private','pilot'].includes(b.mode)&&b.workspace_id!==PLATFORM_WORKSPACE,'Cabinet sau acces invalid.');
  const from=b.mode==='private'?'pilot':'private';
  // Returning to pilot also removes stored provider access, so a paused cabinet
  // cannot keep usable tokens behind a disabled interface.
  const target=await h.first(env,'SELECT id FROM workspaces WHERE id=? AND access_mode=?',b.workspace_id,from);
  if(!target)throw h.err(409,'Accesul cabinetului s-a modificat. Reîncarcă lista.');
  const guard='EXISTS(SELECT 1 FROM workspaces WHERE id=? AND access_mode=?)',args=[target.id,b.mode];
  const changed=await env.DB.batch([
   h.sql(env,'UPDATE workspaces SET access_mode=? WHERE id=? AND access_mode=?',b.mode,target.id,from),
   h.sql(env,"INSERT INTO workspace_access_requests(workspace_id,requested_by,state,decided_by,decided_at) SELECT ?,?,?,?,CURRENT_TIMESTAMP WHERE "+guard+" ON CONFLICT(workspace_id) DO UPDATE SET state=excluded.state,decided_by=excluded.decided_by,decided_at=excluded.decided_at",target.id,u.id,b.mode==='private'?'approved':'declined',u.id,...args),
   ...(b.mode==='private'?[h.sql(env,'INSERT INTO pilot_usage(workspace_id) SELECT ? WHERE NOT EXISTS(SELECT 1 FROM pilot_usage WHERE workspace_id=?)',target.id,target.id)]:[
    h.sql(env,'DELETE FROM anaf_connections WHERE workspace_id=? AND '+guard,target.id,...args),
    h.sql(env,'DELETE FROM anaf_authorization_links WHERE workspace_id=? AND '+guard,target.id,...args)
   ]),
   h.sql(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE '+guard,h.uuid(),u.workspace_id,u.id,b.mode==='private'?'access.approved':'access.returned_to_pilot',target.id,'',...args)
  ]);
  if(!(changed[0].meta?.changes??changed[0].changes))throw h.err(409,'Accesul cabinetului s-a modificat. Reîncarcă lista.');
  return h.json({workspace_id:target.id,access_mode:b.mode});
 }
 throw h.err(404,'Operațiune inexistentă.');
}
