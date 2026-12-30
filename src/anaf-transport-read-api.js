// Separate, disabled-by-default service registration + per-firm authorization.
// The only permitted provider data operation is the documented read-only list.
import {isPilot} from './plans.js';
import {ANAF_TOKEN,ANAF_AGENT,authorizeUrl,validCredential} from './integrations.js';
import {readBoundedBytes,readBoundedJSON} from './request-limits.js';
import {listETransportNotices,normalizeETransportList} from './etransport-foundation.js';
const SERVICE='anaf-etransport',PREFIX='/api/anaf-transport/';
const validCui=s=>typeof s==='string'&&/^[1-9]\d{1,9}$/.test(s);
const jwt=s=>typeof s==='string'&&s.length<=16000&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(s);
const enabled=(env,u)=>!isPilot(u)&&env.ANAF_ETRANSPORT_ENABLED==='true';
const modeAllowed=(env,mode)=>mode==='test'||mode==='prod'&&env.ANAF_ETRANSPORT_PROD_ENABLED==='true';
const cb=(origin)=>origin+PREFIX+'callback';
const allowedOrigin=(origin)=>{const url=new URL(origin);return url.protocol==='https:'||['localhost','127.0.0.1'].includes(url.hostname);};
const demo=()=>normalizeETransportList([{cod_decl:'12345678',tip:'NOT',stare:'OK',sursa:'A',data_creare:'202611031010',id_incarcare:'123'},{cod_decl:'12345678',tip:'COR',stare:'ERR',sursa:'I',data_creare:'202611031015'}],'12345678');
export const sampleTransportNotices=demo;
async function exchangeToken(cfg,code,h){
 let r;try{r=await fetch(ANAF_TOKEN,{method:'POST',headers:{Authorization:'Basic '+btoa(cfg.clientId+':'+cfg.clientSecret),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json','User-Agent':ANAF_AGENT},body:new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:cfg.redirectUri,token_content_type:'jwt'}),redirect:'error',signal:AbortSignal.timeout(20000)});}catch{throw h.err(502,'ANAF nu a răspuns la autorizarea separată.');}
 if(!r.ok){void r.body?.cancel().catch(()=>{});throw h.err(502,'ANAF nu a confirmat autorizarea separată.');}
 try{const b=await readBoundedBytes(r,65536,h.err),d=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));if(!jwt(d?.access_token))throw Error();return {accessToken:d.access_token};}catch{void r.body?.cancel().catch(()=>{});throw h.err(502,'Răspunsul ANAF nu a conținut un JWT acceptat.');}
 // Refresh token deliberately discarded: reauthorize manually rather than
 // maintain long-lived broad certificate delegation before real validation.
}
export async function handleAnafTransportRead(req,env,u,h){
 const url=new URL(req.url);if(!url.pathname.startsWith(PREFIX))return null;
 h.accountant(u);const op=url.pathname.slice(PREFIX.length),isOn=enabled(env,u),method=req.method,sessionHash=await h.sha(h.tokenFrom(req));
 const getApp=()=>h.first(env,'SELECT revision,encrypted FROM anaf_transport_apps WHERE workspace_id=?',u.workspace_id);
 const distinctApp=async cfg=>{const ef=await h.first(env,'SELECT encrypted FROM anaf_apps WHERE workspace_id=?',u.workspace_id);if((ef&&(await h.crypt(env,'decrypt',ef.encrypted)).clientId===cfg.clientId)||(u.workspace_id==='harvest-owner'&&env.ANAF_CLIENT_ID===cfg.clientId))throw h.err(400,'Nu reutiliza Client ID al serviciului e-Factura.');};
 if(isOn)await h.run(env,"UPDATE anaf_transport_grants SET state='reauthorize',lease_id=NULL,lease_expires=NULL WHERE workspace_id=? AND state='reading' AND lease_expires<=?",u.workspace_id,h.now());
 const currentFirm=async(client)=>h.first(env,"SELECT c.cui FROM clients c JOIN users a ON a.workspace_id=c.workspace_id AND a.id=? AND a.role='accountant' JOIN sessions s ON s.user_id=a.id AND s.hash=? AND s.expires>? LEFT JOIN team_members tm ON tm.user_id=a.id JOIN workspaces w ON w.id=c.workspace_id WHERE c.id=? AND c.workspace_id=? AND c.cui=? AND w.access_mode!='pilot' AND tm.user_id IS NULL",u.id,sessionHash,h.now(),client.id,u.workspace_id,client.cui);
 if(op==='status'&&method==='GET'){
  if(!isOn)return h.json({enabled:false,configured:false,connected:false,callback:cb(url.origin),prodEnabled:false});
  const app=await getApp(),id=url.searchParams.get('client_id');const c=id?await h.checkClient(env,u,id):null,g=app&&c?await h.first(env,'SELECT state,environment,authorized_at,last_list_at,last_list_days FROM anaf_transport_grants WHERE workspace_id=? AND client_id=? AND app_revision=? AND company_cui=?',u.workspace_id,c.id,app.revision,c.cui):null;
  return h.json({enabled:true,configured:!!app,connected:!!g,state:g?.state??'not_connected',environment:g?.environment??null,authorized_at:g?.authorized_at??null,last_list_at:g?.last_list_at??null,last_list_days:g?.last_list_days??null,callback:cb(url.origin),prodEnabled:env.ANAF_ETRANSPORT_PROD_ENABLED==='true'});
 }
 if(!isOn)throw h.err(403,'Conectarea RO e-Transport este dezactivată până la validarea autorizată. Folosește exemplul fictiv.');
 if(!h.encryptionReady(env)||!allowedOrigin(url.origin))throw h.err(409,'Configurarea securizată nu este disponibilă.');
 if(op==='callback'&&method==='GET'){
  const redirect=()=>Response.redirect(url.origin+'/#connections-error',303);const raw=url.searchParams.get('state'),code=url.searchParams.get('code');if(!raw||raw.length>200||!code||code.length>4000||url.searchParams.has('error'))return redirect();
  const state=await h.first(env,'DELETE FROM anaf_transport_oauth_states WHERE hash=? AND workspace_id=? AND owner_id=? AND session_hash=? AND expires>? RETURNING app_revision,client_id,company_cui,environment',await h.sha(raw),u.workspace_id,u.id,sessionHash,h.now());const app=await getApp();
  if(!state||!app||state.app_revision!==app.revision||!modeAllowed(env,state.environment))return redirect();
  const client=await h.checkClient(env,u,state.client_id);if(client.cui!==state.company_cui||!await currentFirm(client))return redirect();
  try{const cfg=await h.crypt(env,'decrypt',app.encrypted);await distinctApp(cfg);if(cfg.redirectUri!==cb(url.origin))return redirect();const token=await exchangeToken(cfg,code,h);if(!await currentFirm(client))return redirect();const crypt=await h.crypt(env,'encrypt',token);
   const result=await h.first(env,"INSERT INTO anaf_transport_grants(workspace_id,client_id,app_revision,company_cui,environment,encrypted,state) SELECT ?,?,?,?,?,?,'ready' WHERE EXISTS(SELECT 1 FROM anaf_transport_apps a WHERE a.workspace_id=? AND a.revision=?) AND EXISTS(SELECT 1 FROM clients c WHERE c.workspace_id=? AND c.id=? AND c.cui=?) AND EXISTS(SELECT 1 FROM sessions s WHERE s.hash=? AND s.user_id=? AND s.expires>?) ON CONFLICT(workspace_id,client_id) DO UPDATE SET app_revision=excluded.app_revision,company_cui=excluded.company_cui,environment=excluded.environment,encrypted=excluded.encrypted,state='ready',last_list_at=NULL,last_list_days=NULL,authorized_at=CURRENT_TIMESTAMP WHERE anaf_transport_grants.state!='reading' RETURNING client_id",u.workspace_id,client.id,app.revision,client.cui,state.environment,crypt,u.workspace_id,app.revision,u.workspace_id,client.id,client.cui,sessionHash,u.id,h.now());
   return result?Response.redirect(url.origin+'/#view=connections&service=etransport&firm='+encodeURIComponent(client.id),303):redirect();
  }catch{return redirect();}
 }
 if(method!=='POST')throw h.err(404,'Operațiune RO e-Transport inexistentă.');
 await h.limit(req,env,'anaf-transport-read');const b=await readBoundedJSON(req,h.err,8192);if(b.confirm!==true)throw h.err(400,'Confirmă acțiunea și mandatul pentru firma selectată.');
 if(op==='config'){
  const id=String(b.application_id??'').trim(),secret=String(b.application_secret??'').trim();if(!validCredential(id)||!validCredential(secret))throw h.err(400,'Introdu Client ID și Client Secret din profilul separat e-Transport.');
  await distinctApp({clientId:id});
  const revision=h.uuid(),encrypted=await h.crypt(env,'encrypt',{clientId:id,clientSecret:secret,redirectUri:cb(url.origin)});const batch=await env.DB.batch([
   h.sql(env,"INSERT INTO anaf_transport_apps(workspace_id,revision,encrypted) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM anaf_transport_grants g WHERE g.workspace_id=? AND g.state='reading') ON CONFLICT(workspace_id) DO UPDATE SET revision=excluded.revision,encrypted=excluded.encrypted,updated_at=CURRENT_TIMESTAMP WHERE NOT EXISTS(SELECT 1 FROM anaf_transport_grants g WHERE g.workspace_id=excluded.workspace_id AND g.state='reading')",u.workspace_id,revision,encrypted,u.workspace_id),
   h.sql(env,'DELETE FROM anaf_transport_grants WHERE workspace_id=? AND app_revision<>? AND EXISTS(SELECT 1 FROM anaf_transport_apps WHERE workspace_id=? AND revision=?)',u.workspace_id,revision,u.workspace_id,revision),
   h.sql(env,'DELETE FROM anaf_transport_oauth_states WHERE workspace_id=? AND app_revision<>? AND EXISTS(SELECT 1 FROM anaf_transport_apps WHERE workspace_id=? AND revision=?)',u.workspace_id,revision,u.workspace_id,revision)]);
  if(!batch[0].meta.changes)throw h.err(409,'O citire este în curs.');return h.json({configured:true,callback:cb(url.origin)});
 }
 if(op==='config-remove'){
  const batch=await env.DB.batch([h.sql(env,"DELETE FROM anaf_transport_apps WHERE workspace_id=? AND NOT EXISTS(SELECT 1 FROM anaf_transport_grants WHERE workspace_id=? AND state='reading')",u.workspace_id,u.workspace_id),h.sql(env,'DELETE FROM anaf_transport_grants WHERE workspace_id=? AND NOT EXISTS(SELECT 1 FROM anaf_transport_apps WHERE workspace_id=?)',u.workspace_id,u.workspace_id),h.sql(env,'DELETE FROM anaf_transport_oauth_states WHERE workspace_id=? AND NOT EXISTS(SELECT 1 FROM anaf_transport_apps WHERE workspace_id=?)',u.workspace_id,u.workspace_id)]);
  if(!batch[0].meta.changes&&await getApp())throw h.err(409,'O citire este în curs.');return h.json({removed:true});
 }
 const c=await h.checkClient(env,u,b.client_id);if(!validCui(c.cui)||!await currentFirm(c))throw h.err(400,'Firma sau sesiunea nu este disponibilă.');
 if(op==='disconnect'){
  const batch=await env.DB.batch([h.sql(env,"DELETE FROM anaf_transport_grants WHERE workspace_id=? AND client_id=? AND state!='reading'",u.workspace_id,c.id),h.sql(env,'DELETE FROM anaf_transport_oauth_states WHERE workspace_id=? AND client_id=?',u.workspace_id,c.id)]);
  if(!batch[0].meta.changes&&await h.first(env,'SELECT client_id FROM anaf_transport_grants WHERE workspace_id=? AND client_id=?',u.workspace_id,c.id))throw h.err(409,'O citire este în curs.');return h.json({removed:true});
 }
 const app=await getApp();if(!app)throw h.err(409,'Înregistrează și configurează aplicația e-Transport separată.');
 if(op==='connect'){
  if(!modeAllowed(env,b.environment))throw h.err(403,'Mediul e-Transport nu este autorizat pentru această configurație.');
  const cfg=await h.crypt(env,'decrypt',app.encrypted);await distinctApp(cfg);if(cfg.redirectUri!==cb(url.origin))throw h.err(409,'Adresa Callback URL s-a schimbat.');const state=h.rand();
  await env.DB.batch([h.sql(env,'DELETE FROM anaf_transport_oauth_states WHERE (workspace_id=? AND client_id=?) OR expires<=?',u.workspace_id,c.id,h.now()),h.sql(env,'INSERT INTO anaf_transport_oauth_states(hash,workspace_id,client_id,owner_id,session_hash,app_revision,company_cui,environment,expires) VALUES(?,?,?,?,?,?,?,?,?)',await h.sha(state),u.workspace_id,c.id,u.id,sessionHash,app.revision,c.cui,b.environment,h.now()+600)]);
  return h.json({url:authorizeUrl(cfg,state)});
 }
 if(op!=='list')throw h.err(404,'Operațiune RO e-Transport inexistentă.');
 if(!Number.isInteger(b.days)||b.days<1||b.days>60)throw h.err(400,'Alege între 1 și 60 de zile.');
 const grant=await h.first(env,"SELECT app_revision,environment,encrypted FROM anaf_transport_grants WHERE workspace_id=? AND client_id=? AND company_cui=? AND app_revision=? AND state='ready'",u.workspace_id,c.id,c.cui,app.revision);
 if(!grant||!modeAllowed(env,grant.environment))throw h.err(409,'Autorizează separat această firmă în mediul permis.');
 await distinctApp(await h.crypt(env,'decrypt',app.encrypted));const lease=h.uuid();const lock=await h.first(env,"UPDATE anaf_transport_grants SET state='reading',lease_id=?,lease_expires=? WHERE workspace_id=? AND client_id=? AND app_revision=? AND company_cui=? AND encrypted=? AND state='ready' AND EXISTS(SELECT 1 FROM anaf_transport_apps WHERE workspace_id=? AND revision=?) RETURNING client_id",lease,h.now()+90,u.workspace_id,c.id,app.revision,c.cui,grant.encrypted,u.workspace_id,app.revision);if(!lock)throw h.err(409,'O citire sau reconfigurare este în curs.');
 let result,reason;try{const token=await h.crypt(env,'decrypt',grant.encrypted),scope={tenantId:u.workspace_id,companyId:c.id,cui:c.cui,environment:grant.environment};result=await listETransportNotices({authorization:{service:SERVICE,enabled:true,...scope,accessToken:token.accessToken},request:{...scope,days:b.days},fetcher:(url,options)=>fetch(url,options)});}catch(x){reason=x.code??'request_failed';}
 const finish=await h.first(env,"UPDATE anaf_transport_grants SET state=?,lease_id=NULL,lease_expires=NULL,last_list_at=CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE last_list_at END,last_list_days=coalesce(?,last_list_days) WHERE workspace_id=? AND client_id=? AND app_revision=? AND encrypted=? AND state='reading' AND lease_id=? RETURNING client_id,last_list_at",reason==='authorization_rejected'?'reauthorize':'ready',result?1:0,result?b.days:null,u.workspace_id,c.id,app.revision,grant.encrypted,lease);if(!finish||!await currentFirm(c))throw h.err(409,'Sesiunea sau dreptul firmei s-a modificat.');
 if(!result)throw h.err(reason==='rate_limited'?429:502,reason==='authorization_rejected'?'ANAF a refuzat autorizarea. Reautorizează separat.':'Lista RO e-Transport nu a putut fi verificată structural. Consultă portalul; nu deducem lipsa mesajelor.');
 return h.json({client_id:c.id,cui:c.cui,...result,last_list_at:finish.last_list_at,source:'authorized-read',completeness:'unverified'});
}
