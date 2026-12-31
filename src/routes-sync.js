// ANAF access, the ANAF register and the e-Factura import. Moved unchanged from worker.js; replies are fixed by test/route-contract.test.js.
import {saveAccessCheck} from './anaf-access.js';
import {safeAnafOAuthError} from './anaf-auth-diagnostics.js';
import {handleAnafAuto} from './anaf-auto-sync.js';
import {handleAnafLinkOwner} from './anaf-delegation.js';
import {SPV_MAX_DAYS,lookupCompany} from './anaf-registry.js';
import {reportView} from './anaf-sync.js';
import {cui} from './documents.js';
import {viesReadEnabled} from './institution-evidence-api.js';
import {ANAF_HELLO,authorizeUrl,callbackUrl,readAnafMessages,validCredential} from './integrations.js';
import {isPilot} from './plans.js';
import {observeRegistry} from './registry-observation.js';
import {accountingDay} from './workflow.js';
export async function handleSync(req,env,u,x,body,helpers){
 const url=new URL(req.url),p=url.pathname,m=req.method;
 const {accountant,all,anafConfig,anafFetch,anafRequest,audit,checkClient,checkError,crypt,encryptionReady,err,first,importInvoices,json,limit,now,ok,rand,registryGate,run,saveToken,sha,sql,tokenFrom,tokenRequest,uuid}=x;
 if(p==='/api/integrations/status'&&m==='GET'){
  accountant(u);const checks=await all(env,`SELECT x.client_id,x.provider,x.state,x.http_status,x.message,x.checked_at,CASE WHEN x.provider='anaf' THEN (SELECT max(json_extract(r.report,'$.lastComplete')) FROM anaf_sync_reports r WHERE r.workspace_id=x.workspace_id AND r.client_id=x.client_id AND json_extract(r.report,'$.cui')=c.cui) END AS synced_at,c.name AS client_name FROM integration_checks x JOIN clients c ON c.id=x.client_id AND c.workspace_id=x.workspace_id WHERE x.workspace_id=? ORDER BY x.checked_at DESC`,u.workspace_id);
  // Only local metadata for actual saved connections. No key, token, certificate,
  // external lookups or document data are returned here; firm scope is explicit.
  const external=isPilot(u)?[]:await all(env,"SELECT x.client_id,x.provider,x.state,x.checked_at,c.name AS client_name FROM external_connections x JOIN clients c ON c.id=x.client_id AND c.workspace_id=x.workspace_id WHERE x.workspace_id=? ORDER BY c.name,x.provider",u.workspace_id);
  const transport=!isPilot(u)&&env.ANAF_ETRANSPORT_ENABLED==='true'?await all(env,"SELECT g.client_id,'etransport' AS provider,g.state,g.environment,g.authorized_at AS checked_at,c.name AS client_name FROM anaf_transport_grants g JOIN anaf_transport_apps a ON a.workspace_id=g.workspace_id AND a.revision=g.app_revision JOIN clients c ON c.id=g.client_id AND c.workspace_id=g.workspace_id AND c.cui=g.company_cui WHERE g.workspace_id=? AND (g.environment='test' OR ?='true') ORDER BY c.name",u.workspace_id,env.ANAF_ETRANSPORT_PROD_ENABLED??''): [];
  const sorted=isPilot(u)?[]:await all(env,"SELECT l.client_id,'sorted' AS provider,l.state,c.name AS client_name FROM sorted_bridge_links l JOIN clients c ON c.id=l.client_id AND c.workspace_id=l.workspace_id WHERE l.workspace_id=? AND l.owner_id=? AND l.state='connected' AND l.token_expires>? ORDER BY c.name",u.workspace_id,u.id,now());
  return json({viesReadEnabled:viesReadEnabled(env,u),checks,savedConnections:[...external,...transport,...sorted.map(c=>({...c,real_enabled:env.HARVEST_SORTED_REAL_SYNC_ENABLED==='true'}))]});
 }
 if(p==='/api/registry/history'&&m==='GET'){
  accountant(u);const c=await checkClient(env,u,url.searchParams.get('client'));
  return json({items:await all(env,'SELECT operation_date,checked_at,outcome,vat,inactive FROM registry_observations WHERE workspace_id=? AND client_id=? AND cui=? ORDER BY checked_at DESC,rowid DESC LIMIT 20',u.workspace_id,c.id,c.cui)});
 }
 if(p==='/api/registry/check'&&m==='POST'){
  accountant(u);await limit(req,env,'registry-check');const b=await body(),c=await checkClient(env,u,b.client_id);
  const date=b.date??accountingDay();
  await registryGate(env);const x=await observeRegistry(c,date,lookupCompany);
  const state=x.outcome==='found'?'verified':'failed',event=uuid();
  const [saved]=await env.DB.batch([
   sql(env,`INSERT INTO registry_observations(id,workspace_id,client_id,cui,operation_date,outcome,vat,inactive,actor)
    SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=? AND cui=?)`,
    event,u.workspace_id,c.id,c.cui,date,x.outcome,x.vat,x.inactive,u.id,u.workspace_id,c.id,c.cui),
   sql(env,`INSERT INTO integration_checks(workspace_id,client_id,provider,state,http_status,message)
    SELECT ?,?,'registry',?,?,? WHERE changes()=1
    ON CONFLICT(workspace_id,client_id,provider) DO UPDATE SET state=excluded.state,http_status=excluded.http_status,message=excluded.message,checked_at=CURRENT_TIMESTAMP`,
    u.workspace_id,c.id,state,x.httpStatus,x.message),
   sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'registry.checked',?,? WHERE changes()=1",uuid(),u.workspace_id,u.id,c.id,x.outcome)
  ]);
  if(!saved.meta.changes)throw err(409,'Firma s-a modificat. Repetă verificarea.');
  return json({...x,state});
 }
 const anafLink=await handleAnafLinkOwner(req,env,u,{...helpers,audit,anafConfig});if(anafLink)return anafLink;
 const anafAuto=await handleAnafAuto(req,env,u,{...helpers,audit});if(anafAuto)return anafAuto;
 if(p==='/api/anaf/config'&&m==='POST'){
  accountant(u);await limit(req,env,'anaf-config');const b=await body(),clientId=String(b.client_id??'').trim(),clientSecret=String(b.client_secret??'').trim();
  ok(encryptionReady(env),'Criptarea nu este configurată.');ok(validCredential(clientId)&&validCredential(clientSecret),'Introdu client ID și client secret generate de ANAF.');
  const revision=uuid(),redirectUri=callbackUrl(url.origin),encrypted=await crypt(env,'encrypt',{clientId,clientSecret,redirectUri});
  await env.DB.batch([sql(env,'INSERT INTO anaf_apps(workspace_id,encrypted,revision) VALUES(?,?,?) ON CONFLICT(workspace_id) DO UPDATE SET encrypted=excluded.encrypted,revision=excluded.revision,updated_at=CURRENT_TIMESTAMP',u.workspace_id,encrypted,revision),sql(env,'DELETE FROM anaf_connections WHERE workspace_id=?',u.workspace_id),sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='anaf'",u.workspace_id),sql(env,'DELETE FROM oauth_states WHERE user_id IN (SELECT id FROM users WHERE workspace_id=?)',u.workspace_id),sql(env,'DELETE FROM anaf_auth_attempts WHERE workspace_id=?',u.workspace_id),sql(env,'DELETE FROM anaf_authorization_links WHERE workspace_id=?',u.workspace_id),audit(env,u,'anaf.config_saved',u.workspace_id)]);
  return json({ok:true,redirectUri});
 }
 if(p==='/api/anaf/config/remove'&&m==='POST'){accountant(u);await env.DB.batch([sql(env,'DELETE FROM anaf_apps WHERE workspace_id=?',u.workspace_id),sql(env,'DELETE FROM anaf_connections WHERE workspace_id=?',u.workspace_id),sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='anaf'",u.workspace_id),sql(env,'DELETE FROM oauth_states WHERE user_id IN (SELECT id FROM users WHERE workspace_id=?)',u.workspace_id),sql(env,'DELETE FROM anaf_auth_attempts WHERE workspace_id=?',u.workspace_id),sql(env,'DELETE FROM anaf_authorization_links WHERE workspace_id=?',u.workspace_id),audit(env,u,'anaf.config_removed',u.workspace_id)]);return json({ok:true})}
 if(p==='/api/anaf/check'&&m==='POST'){
  accountant(u);await limit(req,env,'anaf-check');const b=await body(),c=await checkClient(env,u,b.client_id);
  const cfg=await anafConfig(env,u),pin={revision:cfg?.revision};
  const check={db:env.DB,stmt:(...args)=>sql(env,...args),workspace:u.workspace_id,user:u.id,event:uuid(),client:c,pin};
  try{
   if(!cfg)throw err(409,'Configurează și autorizează ANAF.');
   // ANAF's demo endpoint only helps to separate token from mandate problems.
   // Its availability or wording never decides access to e-Factura.
   try{const hello=await anafRequest(env,u,ANAF_HELLO,{name:'Harvest'},pin);await hello.body?.cancel().catch(()=>{})}
   catch(e){if(e.accessChanged||e.httpStatus===401)throw e}
   await readAnafMessages(await anafFetch(env,u,'listaMesajeFactura',{zile:'1',cif:c.cui},pin));
  }catch(e){
   if(e.accessChanged)throw e;
   const x=checkError(e);
   if(!pin.encrypted)return json({state:'failed',httpStatus:x.httpStatus,message:x.message});
   return json(await saveAccessCheck(check,'failed',x.httpStatus,x.message));
  }
  return json(await saveAccessCheck(check,'verified',200,'OAuth · e-Factura · producție · citire listă pentru CUI '+c.cui+'. Nu s-au importat documente.'));
 }
 if(p==='/api/anaf/status'&&m==='GET'){
  accountant(u);const cfg=await anafConfig(env,u),c=cfg?await first(env,'SELECT updated_at FROM anaf_connections WHERE workspace_id=? AND app_revision=?',u.workspace_id,cfg.revision):null;
  const lastAuthorizationAttempt=cfg?await first(env,'SELECT stage,reason,provider_error,http_status,started_at,updated_at FROM anaf_auth_attempts WHERE workspace_id=? AND app_revision=?',u.workspace_id,cfg.revision):null;
  return json({configured:!!cfg,connected:!!c,source:cfg?.source??null,callback:callbackUrl(url.origin),callbackMatches:!cfg||cfg.redirectUri===callbackUrl(url.origin),encryptionReady:encryptionReady(env),lastAuthorized:c?.updated_at??null,link:cfg?await first(env,'SELECT stage,reason,provider_error,http_status,expires,created_at,updated_at FROM anaf_authorization_links WHERE workspace_id=? AND app_revision=?',u.workspace_id,cfg.revision):null,lastAuthorizationAttempt});
 }
 if(p==='/api/anaf/connect'&&m==='POST'){
  accountant(u);await limit(req,env,'anaf-connect');const cfg=await anafConfig(env,u);ok(cfg,'Înregistrează aplicația Harvest la ANAF și salvează credențialele OAuth.');ok(cfg.redirectUri===callbackUrl(url.origin),'Adresa de revenire s-a schimbat. Actualizează aplicația ANAF și salvează din nou credențialele.');
  const state=rand(),stateHash=await sha(state),sessionHash=await sha(tokenFrom(req));
  await env.DB.batch([sql(env,'DELETE FROM oauth_states WHERE user_id=? OR expires<=?',u.id,now()),sql(env,'INSERT INTO oauth_states(hash,user_id,expires,app_revision,session_hash) VALUES(?,?,?,?,?)',stateHash,u.id,now()+1800,cfg.revision,sessionHash),sql(env,"INSERT INTO anaf_auth_attempts(workspace_id,user_id,app_revision,state_hash,session_hash,stage) VALUES(?,?,?,?,?,'started') ON CONFLICT(workspace_id) DO UPDATE SET user_id=excluded.user_id,app_revision=excluded.app_revision,state_hash=excluded.state_hash,session_hash=excluded.session_hash,stage='started',reason=NULL,provider_error=NULL,http_status=NULL,started_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP",u.workspace_id,u.id,cfg.revision,stateHash,sessionHash)]);
  return json({url:authorizeUrl(cfg,state)});
 }
 if(p==='/api/anaf/callback'&&m==='GET'){
  accountant(u);const cfg=await anafConfig(env,u),sessionHash=await sha(tokenFrom(req)),q=url.searchParams;
  const fail=async(reason,providerError=null,httpStatus=null,matchState=null)=>{
   if(cfg)try{await run(env,"UPDATE anaf_auth_attempts SET stage=?,reason=?,provider_error=?,http_status=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND user_id=? AND app_revision=? AND session_hash=? AND stage='started'"+(matchState?' AND state_hash=?':''),matchState?'failed':'started',reason,safeAnafOAuthError(providerError),Number.isInteger(httpStatus)&&httpStatus>=400&&httpStatus<=599?httpStatus:null,u.workspace_id,u.id,cfg.revision,sessionHash,...(matchState?[matchState]:[]))}catch{}
   return Response.redirect(url.origin+'/#connections-error',303);
  };
  if(!cfg)return fail('config_changed');
  if(cfg.redirectUri!==callbackUrl(url.origin))return fail('callback_mismatch');
  if(['state','code','error'].some(k=>q.getAll(k).length>1))return fail('bad_callback');
  const rawState=q.get('state'),incomingError=safeAnafOAuthError(q.get('error'));
  if(!rawState)return fail('state_missing',incomingError);
  if(!/^[a-f0-9]{64}$/.test(rawState))return fail('state_invalid',incomingError);
  const stateHash=await sha(rawState);
  const stored=await first(env,'SELECT app_revision,session_hash,expires FROM oauth_states WHERE hash=? AND user_id=?',stateHash,u.id);
  if(!stored)return fail('state_invalid',incomingError);if(stored.expires<=now())return fail('state_invalid',incomingError,null,stateHash);
  if(stored.session_hash!==sessionHash)return fail('state_session',incomingError,null,stateHash);
  if(stored.app_revision!==cfg.revision)return fail('config_changed',incomingError,null,stateHash);
  const state=await first(env,'DELETE FROM oauth_states WHERE hash=? AND user_id=? AND expires>? AND app_revision=? AND session_hash=? RETURNING app_revision',stateHash,u.id,now(),cfg.revision,sessionHash);
  if(!state)return fail('state_invalid',incomingError,null,stateHash);
  if(q.has('error'))return fail('callback_error',incomingError,null,stateHash);
  const code=q.get('code');if(!code||code.length>8192)return fail('code_missing',null,null,stateHash);
  let t;try{t=await tokenRequest(cfg,{grant_type:'authorization_code',code,redirect_uri:cfg.redirectUri})}catch(e){return fail(e.anafAuthReason||'token_network',e.providerError,e.httpStatus,stateHash)}
  try{
   const fresh=await first(env,"SELECT 1 ok FROM anaf_auth_attempts a JOIN sessions s ON s.hash=a.session_hash AND s.user_id=a.user_id WHERE a.workspace_id=? AND a.user_id=? AND a.state_hash=? AND a.session_hash=? AND a.app_revision=? AND a.stage='started' AND s.expires>?",u.workspace_id,u.id,stateHash,sessionHash,cfg.revision,now());
   if(!fresh)return fail('config_changed',null,null,stateHash);
   await saveToken(env,u,t,cfg,false,{stateHash,sessionHash});
   await env.DB.batch([sql(env,"UPDATE anaf_auth_attempts SET stage='authorized',reason=NULL,provider_error=NULL,http_status=NULL,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND user_id=? AND state_hash=? AND session_hash=? AND app_revision=?",u.workspace_id,u.id,stateHash,sessionHash,cfg.revision),sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='anaf'",u.workspace_id),audit(env,u,'anaf.authorized',u.workspace_id)]);
   return Response.redirect(url.origin+'/#connections',303);
  }catch{return fail('save_failed',null,null,stateHash)}
 }
 if(p==='/api/anaf/disconnect'&&m==='POST'){accountant(u);await env.DB.batch([sql(env,'DELETE FROM anaf_connections WHERE workspace_id=?',u.workspace_id),sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='anaf'",u.workspace_id),sql(env,'DELETE FROM oauth_states WHERE user_id IN (SELECT id FROM users WHERE workspace_id=?)',u.workspace_id),sql(env,'DELETE FROM anaf_auth_attempts WHERE workspace_id=?',u.workspace_id),sql(env,'DELETE FROM anaf_authorization_links WHERE workspace_id=?',u.workspace_id),audit(env,u,'anaf.disconnected',u.workspace_id)]);return json({ok:true})}
 if((p==='/api/anaf/sync'&&m==='POST')||(p==='/api/anaf/sync-report'&&m==='GET')){
  accountant(u);
  const b=m==='GET'?Object.fromEntries(url.searchParams):await body();
  const c=await checkClient(env,u,b.client_id),days=Number(b.days??30),cfg=await anafConfig(env,u);
  ok(Number.isInteger(days)&&days>=1&&days<=SPV_MAX_DAYS,'Interval ANAF invalid.');
  ok(!b.retry||Array.isArray(b.retry)&&b.retry.length>0&&b.retry.length<=20&&b.retry.every(id=>typeof id==='string'&&/^\d{1,40}$/.test(id)),'Selecție de erori invalidă.');
  if(!cfg)throw err(409,'Configurează accesul ANAF.');
  if(m==='GET'){
   const prior=await first(env,'SELECT report FROM anaf_sync_reports WHERE workspace_id=? AND client_id=? AND days=? AND revision=?',u.workspace_id,c.id,days,cfg.revision);
   return json({report:prior?reportView(JSON.parse(prior.report)):null});
  }
  return json(await importInvoices(env,u,c,days,cfg,b.retry));
 }
 return null;
}
