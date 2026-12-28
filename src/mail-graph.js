import {readBoundedBytes,readBoundedJSON} from './request-limits.js';
const BASE='/api/mail-graph',GRAPH='https://graph.microsoft.com/v1.0',LOGIN='https://login.microsoftonline.com',MESSAGES='/me/mailFolders/inbox/messages';
export const MAIL_GRAPH_LIMITS={messages:25,attachments:20,attachmentBytes:5000000,jsonBytes:500000,stateSeconds:600};
const L=MAIL_GRAPH_LIMITS,enc=new TextEncoder(),dec=new TextDecoder(),uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x),hex=x=>Array.from(x,b=>b.toString(16).padStart(2,'0')).join(''),random=()=>hex(crypto.getRandomValues(new Uint8Array(32))),idOk=x=>typeof x==='string'&&/^[A-Za-z0-9_+=/-]{1,512}$/.test(x),scopeText='https://graph.microsoft.com/Mail.Read https://graph.microsoft.com/User.Read';
const b64=x=>btoa(String.fromCharCode(...x)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const unb64=x=>Uint8Array.from(atob(x.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id JOIN workspaces w ON w.id=o.workspace_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND w.access_mode<>'pilot' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const clean=(x,n)=>typeof x==='string'?x.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,n):'';
const fileName=x=>typeof x==='string'&&x.length>0&&x.length<=180&&x===x.trim()&&!/[\\/\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x)&&!['.','..'].includes(x);
function config(env,req){
 const tenant=env.GRAPH_TENANT_ID,app=env.GRAPH_APP_ID,secret=env.GRAPH_APP_SECRET,redirect=env.GRAPH_REDIRECT_URI,key=env.MAIL_TOKEN_ENCRYPTION_KEY;
 if(!uuid(tenant)||!uuid(app)||typeof secret!=='string'||secret.length<16||secret.length>2048||typeof key!=='string'||key.length<32)return null;
 let uri;try{uri=new URL(redirect)}catch{return null}
 if(uri.protocol!=='https:'||uri.origin!==new URL(req.url).origin||uri.pathname!==BASE+'/callback'||uri.search||uri.hash||uri.username||uri.password)return null;
 return {tenant:tenant.toLowerCase(),app,secret,redirect,key};
}
const cfgFingerprint=(h,c)=>h.sha(JSON.stringify([c.tenant,c.app,c.secret,c.redirect,c.key]));
async function cipher(c,aad,value,open=false){
 const k=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode(c.key)),{name:'AES-GCM'},false,['encrypt','decrypt']);
 if(open){const [iv,body]=value.split('.');return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:enc.encode(aad)},k,unb64(body))))}
 const iv=crypto.getRandomValues(new Uint8Array(12)),body=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(aad)},k,enc.encode(JSON.stringify(value))));return b64(iv)+'.'+b64(body);
}
const aad=(u,c,subject,purpose)=>JSON.stringify(['mail-graph-v1',u.workspace_id,u.id,c.tenant,subject,purpose]);
async function session(req,env,u,h,allowPilot=false){
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const token=h.tokenFrom(req);if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw h.err(401,'Autentificare necesară.');
 const sh=await h.sha(token),args=()=>[sh,u.id,h.now(),u.workspace_id];
 if(allowPilot){const sql=owner.replace(" AND w.access_mode<>'pilot'","");if(!await h.first(env,'SELECT 1 AS ok WHERE '+sql,...args()))throw h.err(403,'Sesiune indisponibilă.')}
 else if(!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...args()))throw h.err(403,'Accesul Graph necesită titularul cabinetului privat.');
 return {sh,args};
}
async function provider(req,h,url,options={},limit=L.jsonBytes){
 let r;try{r=await (h.fetcher??fetch)(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)})}catch{throw h.err(502,'Microsoft nu este disponibil.')}
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw h.err([401,403].includes(r.status)?409:r.status===429?429:502,'Microsoft a refuzat accesul sau cererea; verifică autorizarea.')}
 try{return await readBoundedBytes(r,limit,h.err)}catch{throw h.err(502,'Răspuns Microsoft prea mare sau nevalid.')}
}
async function graphJSON(req,h,url,token){const bytes=await provider(req,h,url,{headers:{Authorization:'Bearer '+token,Accept:'application/json',Prefer:'IdType="ImmutableId"'}});try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw h.err(502,'Răspuns Microsoft nevalid.')}}
async function connection(req,env,u,h,revision){
 const sess=await session(req,env,u,h),c=config(env,req);if(!c)throw h.err(409,'Microsoft Graph neconfigurat.');
 if(!uuid(revision))throw h.err(400,'Revizie conexiune nevalidă.');
 const cfg=await cfgFingerprint(h,c),row=await h.first(env,'SELECT * FROM mail_graph_connections WHERE workspace_id=? AND owner_id=? AND revision=? AND tenant_id=? AND config_hash=? AND expires_at>?',u.workspace_id,u.id,revision,c.tenant,cfg,h.now());
 if(!row)throw h.err(409,'Conexiune expirată sau modificată. Reconectează.');
 let token;try{token=(await cipher(c,aad(u,c,row.mailbox_subject,'access'),row.encrypted,true)).access_token}catch{throw h.err(409,'Conexiune indisponibilă. Reconectează.')}
 const guard=()=>({sql:owner+' AND EXISTS(SELECT 1 FROM mail_graph_connections g WHERE g.id=? AND g.workspace_id=? AND g.owner_id=? AND g.revision=? AND g.config_hash=? AND g.tenant_id=? AND g.mailbox_subject=? AND g.expires_at>? AND g.expires_at>unixepoch())',args:[...sess.args(),row.id,u.workspace_id,u.id,row.revision,cfg,c.tenant,row.mailbox_subject,h.now()]});
 const live=async()=>{const g=guard();if(!await h.first(env,'SELECT 1 AS ok WHERE '+g.sql,...g.args))throw h.err(409,'Conexiunea sau sesiunea s-a modificat.');};
 await live();return {row,c,token,guard,live};
}
const attachmentPath=(mid,aid='')=>MESSAGES+'/'+encodeURIComponent(mid)+'/attachments'+(aid?'/'+encodeURIComponent(aid):'');
const attachmentFields='id,name,contentType,size,isInline';
function meta(x){return {attachment_id:x.id,name:clean(x.name,180),mime:clean(x.contentType,100),size_bytes:x.size,eligible:x['@odata.type']==='#microsoft.graph.fileAttachment'&&x.isInline===false&&idOk(x.id)&&fileName(x.name)&&typeof x.contentType==='string'&&x.contentType.length<=100&&Number.isSafeInteger(x.size)&&x.size>0&&x.size<=L.attachmentBytes}}
export async function fetchMailGraphAttachment(req,env,u,h,{message_id,attachment_id,connection_revision}={}){
 h.ok(idOk(message_id)&&idOk(attachment_id),'Identitate atașament nevalidă.');
 const ctx=await connection(req,env,u,h,connection_revision),path=GRAPH+attachmentPath(message_id,attachment_id);
 await h.limit(req,env,'mail-graph-attachment-'+u.workspace_id);
 const raw=await graphJSON(req,h,path+'?'+new URLSearchParams({'$select':attachmentFields}),ctx.token),m=meta(raw);
 if(!m.eligible||m.attachment_id!==attachment_id)throw h.err(409,'Atașamentul nu este un fișier eligibil.');
 const bytes=await provider(req,h,path+'/$value',{headers:{Authorization:'Bearer '+ctx.token,Prefer:'IdType="ImmutableId"'}},Math.min(m.size_bytes,L.attachmentBytes));
 if(bytes.length!==m.size_bytes)throw h.err(409,'Dimensiunea atașamentului s-a modificat.');
 const again=meta(await graphJSON(req,h,path+'?'+new URLSearchParams({'$select':attachmentFields}),ctx.token));
 if(JSON.stringify(again)!==JSON.stringify(m))throw h.err(409,'Metadatele atașamentului s-au modificat.');
 await ctx.live();const g=ctx.guard();
 return {bytes,name:m.name,mime:m.mime,size_bytes:m.size_bytes,connection_id:ctx.row.id,connection_revision,mailbox_subject:ctx.row.mailbox_subject,message_id,attachment_id,guard_sql:g.sql,guard_args:g.args,guard:ctx.guard};
}
const callbackRedirect=(req,ok)=>new Response(null,{status:303,headers:{Location:new URL(req.url).origin+'/#mail-inbox'+(ok?'':'-error'),'Referrer-Policy':'no-referrer','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function handleMailGraph(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 const status=p===BASE+'/status'&&m==='GET',sess=await session(req,env,u,h,status),c=config(env,req);
 const strict=keys=>h.ok([...q.keys()].every(k=>keys.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
 if(status){strict([]);const row=c&&u.access_mode!=='pilot'?await h.first(env,'SELECT id,revision,expires_at FROM mail_graph_connections WHERE workspace_id=? AND owner_id=? AND config_hash=? AND expires_at>?',u.workspace_id,u.id,await cfgFingerprint(h,c),h.now()):null;const retained=u.access_mode!=='pilot'&&!!await h.first(env,'SELECT id FROM mail_graph_connections WHERE workspace_id=? AND owner_id=?',u.workspace_id,u.id);await session(req,env,u,h,true);return h.json({has_connection:retained,configured:!!c&&u.access_mode!=='pilot',connected:!!row,connection:row?{...row,label:'Cutie profesională conectată'}:null,limits:L});}
 if(p===BASE+'/disconnect'&&m==='POST'){
  strict([]);const b=await readBoundedJSON(req,h.err,1024);h.ok(b.confirm===true&&Object.keys(b).length===1,'Confirmă deconectarea.');
  await env.DB.batch([h.sql(env,'DELETE FROM mail_graph_oauth_states WHERE workspace_id=? AND owner_id=? AND '+owner,u.workspace_id,u.id,...sess.args()),h.sql(env,'DELETE FROM mail_graph_connections WHERE workspace_id=? AND owner_id=? AND '+owner,u.workspace_id,u.id,...sess.args()),h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'mail.graph_disconnected',?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,u.id)]);
  await session(req,env,u,h);return h.json({connected:false});
 }
 if(!c)throw h.err(409,'Microsoft Graph neconfigurat.');
 const cfg=await cfgFingerprint(h,c);
 if(p===BASE+'/connect'&&m==='POST'){
  strict([]);await h.limit(req,env,'mail-graph-connect-'+u.workspace_id);const b=await readBoundedJSON(req,h.err,1024);
  h.ok(b.confirm===true&&Object.keys(b).length===1,'Confirmă exclusiv accesul de citire al cutiei profesionale.');
  const state=random(),stateHash=await h.sha(state),verifier=random(),challenge=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(verifier)))),encrypted=await cipher(c,aad(u,c,stateHash,'pkce'),{verifier});
  await env.DB.batch([h.sql(env,'DELETE FROM mail_graph_oauth_states WHERE workspace_id=? AND owner_id=? AND '+owner,u.workspace_id,u.id,...sess.args()),h.sql(env,'INSERT INTO mail_graph_oauth_states(state_hash,workspace_id,owner_id,session_hash,config_hash,encrypted_verifier,expires) SELECT ?,?,?,?,?,?,? WHERE '+owner,stateHash,u.workspace_id,u.id,sess.sh,cfg,encrypted,h.now()+L.stateSeconds,...sess.args())]);
  if(!await h.first(env,'SELECT 1 AS ok FROM mail_graph_oauth_states WHERE state_hash=?',stateHash))throw h.err(409,'Sesiunea s-a modificat.');
  const auth=LOGIN+'/'+c.tenant+'/oauth2/v2.0/authorize?'+new URLSearchParams({client_id:c.app,response_type:'code',redirect_uri:c.redirect,response_mode:'query',scope:scopeText,state,code_challenge:challenge,code_challenge_method:'S256',prompt:'select_account'});
  await session(req,env,u,h);return h.json({authorization_url:auth});
 }
 if(p===BASE+'/callback'&&m==='GET'){
  try{
   strict(['state','code','error','error_description','error_uri','session_state','error_codes','timestamp','trace_id','correlation_id']);
   const state=q.get('state'),code=q.get('code');if(!state||!/^[a-f0-9]{64}$/.test(state))return callbackRedirect(req,false);
   const sh=await h.sha(state),pending=await h.first(env,'UPDATE mail_graph_oauth_states SET consumed=1 WHERE state_hash=? AND workspace_id=? AND owner_id=? AND session_hash=? AND config_hash=? AND expires>? AND expires>unixepoch() AND consumed=0 AND '+owner+' RETURNING encrypted_verifier',sh,u.workspace_id,u.id,sess.sh,cfg,h.now(),...sess.args());
   if(!pending||q.has('error')||typeof code!=='string'||!code||code.length>8192)return callbackRedirect(req,false);
   const {verifier}=await cipher(c,aad(u,c,sh,'pkce'),pending.encrypted_verifier,true);
   const bytes=await provider(req,h,LOGIN+'/'+c.tenant+'/oauth2/v2.0/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({client_id:c.app,client_secret:c.secret,grant_type:'authorization_code',code,redirect_uri:c.redirect,code_verifier:verifier,scope:scopeText})},32000);
   const t=JSON.parse(dec.decode(bytes)),scopes=String(t.scope??'').toLowerCase().split(/\s+/).map(x=>x.replace(/^https:\/\/graph.microsoft.com\//,''));
   if(typeof t.access_token!=='string'||t.access_token.length<10||t.access_token.length>16000||String(t.token_type).toLowerCase()!=='bearer'||!Number.isSafeInteger(t.expires_in)||t.expires_in<60||t.expires_in>86400||!scopes.includes('mail.read')||!scopes.includes('user.read')||scopes.some(x=>!['mail.read','user.read'].includes(x)))return callbackRedirect(req,false);
   const profile=await graphJSON(req,h,GRAPH+'/me?'+new URLSearchParams({'$select':'id,userType'}),t.access_token);
   if(!uuid(profile.id)||profile.userType!=='Member')return callbackRedirect(req,false);
   const subject=profile.id.toLowerCase(),encrypted=await cipher(c,aad(u,c,subject,'access'),{access_token:t.access_token}),rev=h.uuid(),id=h.uuid();
   const stateGuard='EXISTS(SELECT 1 FROM mail_graph_oauth_states WHERE state_hash=? AND workspace_id=? AND owner_id=? AND session_hash=? AND config_hash=? AND expires>? AND expires>unixepoch() AND consumed=1)';
   const [write]=await env.DB.batch([h.sql(env,'INSERT INTO mail_graph_connections(id,workspace_id,owner_id,tenant_id,mailbox_subject,revision,token_revision,encrypted,expires_at,config_hash) SELECT ?,?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+stateGuard+' ON CONFLICT(workspace_id,owner_id) DO UPDATE SET id=excluded.id,tenant_id=excluded.tenant_id,mailbox_subject=excluded.mailbox_subject,revision=excluded.revision,token_revision=excluded.token_revision,encrypted=excluded.encrypted,expires_at=excluded.expires_at,config_hash=excluded.config_hash RETURNING revision',id,u.workspace_id,u.id,c.tenant,subject,rev,rev,encrypted,h.now()+t.expires_in-30,cfg,...sess.args(),sh,u.workspace_id,u.id,sess.sh,cfg,h.now()),h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'mail.graph_connected',?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,id),h.sql(env,'DELETE FROM mail_graph_oauth_states WHERE state_hash=? AND workspace_id=? AND owner_id=?',sh,u.workspace_id,u.id)]);
   await session(req,env,u,h);const current=await h.first(env,'SELECT revision FROM mail_graph_connections WHERE workspace_id=? AND owner_id=? AND revision=?',u.workspace_id,u.id,rev);await session(req,env,u,h);return callbackRedirect(req,write.results?.[0]?.revision===rev&&!!current);
  }catch{return callbackRedirect(req,false)}
 }
 if(m==='GET'&&p===BASE+'/messages'){
  strict(['connection_revision','cursor']);await h.limit(req,env,'mail-graph-list-'+u.workspace_id);
  const ctx=await connection(req,env,u,h,q.get('connection_revision')),cursor=q.get('cursor');let endpoint=GRAPH+MESSAGES+'?'+new URLSearchParams({'$select':'id,receivedDateTime,subject,from,hasAttachments','$top':String(L.messages),'$orderby':'receivedDateTime desc'});
  if(cursor){h.ok(cursor.length<=4096,'Cursor nevalid.');try{const v=await cipher(c,aad(u,c,ctx.row.mailbox_subject,'cursor:'+ctx.row.revision),cursor,true);endpoint=v.url;if(v.exp<h.now())throw Error()}catch{throw h.err(400,'Cursor nevalid sau expirat.')}}
  const safe=x=>{try{const z=new URL(x),p=z.searchParams,keys=[...p.keys()],fields=(p.get('$select')??'').split(','),allowed=['id','receivedDateTime','subject','from','hasAttachments'];return typeof x==='string'&&z.origin==='https://graph.microsoft.com'&&z.pathname==='/v1.0'+MESSAGES&&!z.username&&!z.password&&!z.hash&&x.length<=1800&&keys.every(k=>['$select','$top','$orderby','$skip','$skiptoken'].includes(k)&&p.getAll(k).length===1)&&fields.length===allowed.length&&new Set(fields).size===allowed.length&&allowed.every(f=>fields.includes(f))&&(!p.has('$top')||/^(?:[1-9]|1[0-9]|2[0-5])$/.test(p.get('$top')))&&(!p.has('$orderby')||p.get('$orderby')==='receivedDateTime desc')&&(!p.has('$skip')||/^\\d{1,9}$/.test(p.get('$skip')))&&(!p.has('$skiptoken')||p.get('$skiptoken').length>0)&&!(p.has('$skip')&&p.has('$skiptoken'))}catch{return false}};
  if(!safe(endpoint))throw h.err(409,'Cursor Microsoft nesuportat.');
  const data=await graphJSON(req,h,endpoint,ctx.token);if(!Array.isArray(data.value)||data.value.length>L.messages)throw h.err(502,'Listă Microsoft nevalidă.');
  const rows=data.value.filter(x=>idOk(x.id)).map(x=>({message_id:x.id,received_at:clean(x.receivedDateTime,40),subject:clean(x.subject,240),from:clean(x.from?.emailAddress?.address,254),has_attachments:x.hasAttachments===true}));
  const next=safe(data['@odata.nextLink'])?await cipher(c,aad(u,c,ctx.row.mailbox_subject,'cursor:'+ctx.row.revision),{url:data['@odata.nextLink'],exp:h.now()+600}):null;
  await ctx.live();return h.json({rows,next,has_more:!!data['@odata.nextLink'],connection_revision:ctx.row.revision});
 }
 if(m==='GET'&&p===BASE+'/attachments'){
  strict(['connection_revision','message_id']);await h.limit(req,env,'mail-graph-list-'+u.workspace_id);
  const message_id=q.get('message_id');h.ok(idOk(message_id),'Mesaj nevalid.');
  const ctx=await connection(req,env,u,h,q.get('connection_revision')),data=await graphJSON(req,h,GRAPH+attachmentPath(message_id)+'?'+new URLSearchParams({'$select':attachmentFields,'$top':String(L.attachments)}),ctx.token);
  if(!Array.isArray(data.value)||data.value.length>L.attachments)throw h.err(502,'Listă atașamente nevalidă.');
  await ctx.live();return h.json({rows:data.value.filter(x=>idOk(x.id)).map(meta),has_more:!!data['@odata.nextLink'],connection_revision:ctx.row.revision});
 }
 throw h.err(405,'Operațiune nepermisă.');
}
