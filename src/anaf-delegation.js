// One-time ANAF authorization link. The certificate holder can finish OAuth on
// their own computer, without the cabinet owner's Harvest session or password.
// The link grants nothing inside Harvest; it only stores a token for the cabinet
// that issued it, and only while that cabinet's application profile is unchanged.
import {authorizeUrl} from './integrations.js';
import {isPilot} from './plans.js';
import {safeAnafOAuthError} from './anaf-auth-diagnostics.js';
import {readBoundedJSON,REQUEST_LIMITS} from './request-limits.js';
export const LINK_SECONDS=86400,STATE_SECONDS=1800;
const TOKEN=/^[a-f0-9]{64}$/;
const COOKIE='harvest_anaf_link';
const readCookie=req=>req.headers.get('Cookie')?.match(/(?:^|;\s*)harvest_anaf_link=([a-f0-9]{64})(?:;|$)/)?.[1];
const setCookie=(req,value,age)=>COOKIE+'='+value+'; Path=/api/anaf/; HttpOnly; SameSite=Lax; Max-Age='+age+(new URL(req.url).protocol==='https:'?'; Secure':'');
// The issuing owner must still be the active accountant of a non-pilot cabinet.
const LIVE=`FROM anaf_authorization_links l JOIN users u ON u.id=l.created_by AND u.workspace_id=l.workspace_id AND u.role='accountant'
 JOIN workspaces w ON w.id=l.workspace_id AND w.access_mode!='pilot'
 WHERE NOT EXISTS(SELECT 1 FROM team_members t WHERE t.user_id=u.id) AND COALESCE((SELECT revision FROM anaf_apps WHERE workspace_id=l.workspace_id),'server')=l.app_revision AND l.stage!='authorized'`;
const view=row=>row?{stage:row.stage,reason:row.reason,provider_error:row.provider_error,http_status:row.http_status,created_at:row.created_at,updated_at:row.updated_at,expires:row.expires}:null;

/** Owner operations; mounted behind the normal session and pilot checks. */
export async function handleAnafLinkOwner(req,env,u,h){
 const url=new URL(req.url),p=url.pathname;
 if(!['/api/anaf/link','/api/anaf/link/revoke'].includes(p))return null;
 h.accountant(u);
 if(p==='/api/anaf/link'&&req.method==='GET')return h.json({link:view(await h.first(env,'SELECT * FROM anaf_authorization_links WHERE workspace_id=?',u.workspace_id))});
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 if(isPilot(u))throw h.err(403,'Autorizarea reală necesită activarea accesului pentru cabinet.');
 await h.limit(req,env,'anaf-link-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.auth);h.ok(b?.confirm===true,'Confirmă operațiunea.');
 if(p.endsWith('/revoke')){
  await env.DB.batch([h.sql(env,"DELETE FROM anaf_authorization_links WHERE workspace_id=? AND stage!='authorized'",u.workspace_id),h.audit(env,u,'anaf.link_revoked',u.workspace_id)]);
  return h.json({ok:true});
 }
 const cfg=await h.anafConfig(env,u);
 h.ok(cfg,'Salvează întâi Client ID și Client Secret din profilul ANAF.');
 h.ok(cfg.redirectUri===url.origin+'/api/anaf/callback','Adresa de revenire s-a schimbat. Actualizează profilul ANAF și salvează din nou credențialele.');
 const token=h.rand();
 await env.DB.batch([
  h.sql(env,`INSERT INTO anaf_authorization_links(workspace_id,created_by,app_revision,token_hash,expires) VALUES(?,?,?,?,?)
   ON CONFLICT(workspace_id) DO UPDATE SET created_by=excluded.created_by,app_revision=excluded.app_revision,token_hash=excluded.token_hash,expires=excluded.expires,state_hash=NULL,state_expires=NULL,browser_hash=NULL,stage='ready',reason=NULL,provider_error=NULL,http_status=NULL,created_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP`,u.workspace_id,u.id,cfg.revision,await h.sha(token),h.now()+LINK_SECONDS),
  h.audit(env,u,'anaf.link_created',u.workspace_id)
 ]);
 return h.json({link:url.origin+'/#anaf-autorizare='+token,expires_hours:LINK_SECONDS/3600},201);
}

/** Public operations: the opaque token is the only credential accepted. */
export async function handleAnafLinkPublic(req,env,h){
 const url=new URL(req.url),p=url.pathname;
 if(!['/api/anaf/link/open','/api/anaf/link/start'].includes(p))return null;
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'anaf-link-public');
 const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.auth),token=String(b?.token??'');
 const gone=()=>h.err(404,'Linkul de autorizare a expirat, a fost folosit sau înlocuit. Cere cabinetului un link nou.');
 if(!TOKEN.test(token))throw gone();
 const hash=await h.sha(token),row=await h.first(env,'SELECT l.workspace_id,l.app_revision,l.expires,l.created_by,w.name AS workspace '+LIVE+' AND l.token_hash=? AND l.expires>?',hash,h.now());
 if(!row)throw gone();
 if(p.endsWith('/open'))return h.json({workspace:row.workspace,expires:row.expires});
 h.ok(b.confirm===true,'Confirmă că autorizezi cabinetul afișat.');
 const cfg=await h.anafConfig(env,{workspace_id:row.workspace_id});
 if(!cfg||cfg.revision!==row.app_revision||cfg.redirectUri!==url.origin+'/api/anaf/callback')throw gone();
 const state=h.rand(),browser=h.rand();
 const saved=await h.first(env,"UPDATE anaf_authorization_links SET state_hash=?,state_expires=?,browser_hash=?,stage='started',reason=NULL,provider_error=NULL,http_status=NULL,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND token_hash=? AND expires>? AND stage!='authorized' RETURNING workspace_id",await h.sha(state),h.now()+STATE_SECONDS,await h.sha(browser),row.workspace_id,hash,h.now());
 if(!saved)throw gone();
 return h.json({url:authorizeUrl(cfg,state)},200,{'Set-Cookie':setCookie(req,browser,STATE_SECONDS)});
}

/** Returns null when the callback belongs to the ordinary signed-in flow. */
export async function handleAnafLinkCallback(req,env,h){
 const url=new URL(req.url),q=url.searchParams,raw=q.get('state');
 if(req.method!=='GET'||q.getAll('state').length!==1||!TOKEN.test(raw))return null;
 const stateHash=await h.sha(raw),known=await h.first(env,'SELECT workspace_id FROM anaf_authorization_links WHERE state_hash=?',stateHash);
 if(!known)return null;
 const leave=result=>new Response(null,{status:303,headers:{Location:url.origin+'/#anaf-rezultat='+result,'Set-Cookie':setCookie(req,'0'.repeat(64),0),'Cache-Control':'no-store'}});
 const row=await h.first(env,'SELECT l.*,w.access_mode '+LIVE+" AND l.state_hash=? AND l.stage='started'",stateHash);
 const fail=async(reason,providerError=null,http=null)=>{
  await h.run(env,"UPDATE anaf_authorization_links SET stage='failed',state_hash=NULL,reason=?,provider_error=?,http_status=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND state_hash=? AND stage='started'",reason,safeAnafOAuthError(providerError),Number.isInteger(http)&&http>=400&&http<=599?http:null,known.workspace_id,stateHash);
  return leave('eroare');
 };
 if(!row)return fail('config_changed');
 const incoming=q.get('error');
 if(row.state_expires<=h.now())return fail('state_invalid',incoming);
 const browser=readCookie(req);
 if(!browser||await h.sha(browser)!==row.browser_hash)return fail('state_session',incoming);
 if(['code','error'].some(k=>q.getAll(k).length>1))return fail('bad_callback');
 if(q.has('error'))return fail('callback_error',incoming);
 const code=q.get('code');if(!code||code.length>8192)return fail('code_missing');
 const owner={id:row.created_by,workspace_id:row.workspace_id,access_mode:row.access_mode};
 const cfg=await h.anafConfig(env,owner);
 if(!cfg||cfg.revision!==row.app_revision)return fail('config_changed');
 if(cfg.redirectUri!==url.origin+'/api/anaf/callback')return fail('callback_mismatch');
 // Claim before contacting ANAF: an authorization code is single-use.
 const claim=await h.first(env,"UPDATE anaf_authorization_links SET state_expires=0,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND state_hash=? AND state_expires>? AND stage='started' RETURNING workspace_id",row.workspace_id,stateHash,h.now());
 if(!claim)return leave('eroare');
 let token;try{token=await h.tokenRequest(cfg,{grant_type:'authorization_code',code,redirect_uri:cfg.redirectUri})}
 catch(e){return fail(e.anafAuthReason||'token_network',e.providerError,e.httpStatus)}
 try{
  const encrypted=await h.crypt(env,'encrypt',token);
  const [saved]=await env.DB.batch([
   h.sql(env,'INSERT INTO anaf_connections(workspace_id,encrypted,app_revision) SELECT l.workspace_id,?,l.app_revision '+LIVE+" AND l.workspace_id=? AND l.state_hash=? AND l.stage='started' ON CONFLICT(workspace_id) DO UPDATE SET encrypted=excluded.encrypted,app_revision=excluded.app_revision,updated_at=CURRENT_TIMESTAMP",encrypted,row.workspace_id,stateHash),
   h.sql(env,"UPDATE anaf_authorization_links SET stage='authorized',state_hash=NULL,browser_hash=NULL,reason=NULL,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND state_hash=? AND EXISTS(SELECT 1 FROM anaf_connections WHERE workspace_id=? AND encrypted=?)",row.workspace_id,stateHash,row.workspace_id,encrypted),
   h.sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='anaf' AND EXISTS(SELECT 1 FROM anaf_connections WHERE workspace_id=? AND encrypted=?)",row.workspace_id,row.workspace_id,encrypted),
   h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'anaf.link_authorized',?,'' WHERE EXISTS(SELECT 1 FROM anaf_connections WHERE workspace_id=? AND encrypted=?)",h.uuid(),row.workspace_id,row.created_by,row.workspace_id,row.workspace_id,encrypted)
  ]);
  return saved.meta.changes?leave('ok'):fail('config_changed');
 }catch{return fail('save_failed')}
}
