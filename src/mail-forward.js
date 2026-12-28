import {readBoundedBytes,readBoundedJSON} from './request-limits.js';
import {isPilot} from './plans.js';
const base='/api/mail-forward';
export const FORWARD_LIMITS=Object.freeze({raw_bytes:8_388_608,page:25,workspace_items:25,workspace_storage_bytes:67_108_864,global_items:250,global_storage_bytes:268_435_456,workspace_daily_messages:20,workspace_daily_bytes:33_554_432,global_daily_messages:100,global_daily_bytes:134_217_728,pending_discard_seconds:1800});
const L=FORWARD_LIMITS,encoder=new TextEncoder();
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const seg=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const sha=async b=>hex(await crypto.subtle.digest('SHA-256',typeof b==='string'?encoder.encode(b):b));
const ownerSQL="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id JOIN workspaces w ON w.id=u.workspace_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND w.access_mode<>'pilot' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
const err=(status,message)=>Object.assign(new Error(message),{status});
export function forwardConfig(env){
 const address=env.HARVEST_FORWARD_BASE,key=env.HARVEST_FORWARD_KEY;
 if(typeof address!=='string'||address.length>190||typeof key!=='string'||!hash(key))return null;
 const m=/^([a-z0-9][a-z0-9._-]{0,30})@([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)$/.exec(address);
 if(!m||m[1].includes('..')||m[1].endsWith('.'))return null;
 return {base:address,local:m[1],domain:m[2],key};
}
export function forwardRecipient(cfg,to){
 if(!cfg||typeof to!=='string')return null;
 const prefix=cfg.local+'+',suffix='@'+cfg.domain;
 if(!to.startsWith(prefix)||!to.endsWith(suffix))return null;
 const token=to.slice(prefix.length,-suffix.length);
 return /^[a-f0-9]{32}$/.test(token)?token:null;
}
const aliasAddress=(cfg,r)=>cfg&&r?.active?cfg.local+'+'+r.token+'@'+cfg.domain:null;
const keyFor=r=>'mail-forward/'+r.workspace_id+'/'+r.id;
const aad=r=>encoder.encode(JSON.stringify(['harvest-forward-v1',r.workspace_id,r.id,r.source_sha256,r.size_bytes]));
const aes=cfg=>crypto.subtle.importKey('raw',Uint8Array.from(cfg.key.match(/../g),x=>parseInt(x,16)),{name:'AES-GCM'},false,['encrypt','decrypt']);
async function encrypt(cfg,r,bytes){
 const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(r)},await aes(cfg),bytes)),out=new Uint8Array(12+cipher.length);out.set(iv);out.set(cipher,12);return out;
}
async function decrypt(cfg,r,bytes){
 if(bytes.length!==r.size_bytes+28)throw err(409,'Original indisponibil.');
 const decoded=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:aad(r)},await aes(cfg),bytes.subarray(12)));
 if(decoded.length!==r.size_bytes||await sha(decoded)!==r.source_sha256)throw err(409,'Amprentă neconformă.');return decoded;
}
const first=(env,q,...a)=>env.DB.prepare(q).bind(...a).first();
const run=(env,q,...a)=>env.DB.prepare(q).bind(...a).run();
const activeSQL="SELECT a.workspace_id,a.revision FROM mail_forward_addresses a JOIN workspaces w ON w.id=a.workspace_id WHERE a.token=? AND a.base_sha256=? AND a.active=1 AND w.access_mode<>'pilot'";
const reject=message=>{try{message.setReject('Forwarding unavailable or message not accepted.')}catch{throw Error('Temporary forwarding quarantine failure.')}};
async function cleanup(env,r){
 // D1 responses can fail after COMMIT. Never delete ciphertext unless its
 // reservation is authoritatively in the irreversible discarding state.
 // A ready row (even after an ambiguous update result) is preserved.
 const read=()=>first(env,'SELECT state FROM mail_forward_items WHERE id=? AND workspace_id=?',r.id,r.workspace_id);
 try{
  let current=await read();
  if(current?.state==='ready')return 'ready';
  if(current?.state==='pending'){
   const marked=await first(env,"UPDATE mail_forward_items SET state='discarding' WHERE id=? AND workspace_id=? AND state='pending' RETURNING id",r.id,r.workspace_id);
   if(marked)current={state:'discarding'};
   else current=await read();
  }
  if(current?.state==='ready')return 'ready';
  if(current?.state!=='discarding')return 'uncertain';
  await env.FILES.delete(keyFor(r));
  await run(env,"DELETE FROM mail_forward_items WHERE id=? AND workspace_id=? AND state='discarding'",r.id,r.workspace_id);
  return 'discarded';
 }catch{return 'uncertain'}
}
// Cloudflare email event entry: no outbound, forward(), reply(), DNS or
// synchronous MIME parser. Encrypt the bounded raw message only.
export async function receiveMailForward(message,env){
 const cfg=forwardConfig(env),token=forwardRecipient(cfg,message?.to);
 if(!cfg||!token||!Number.isSafeInteger(message.rawSize)||message.rawSize<1||message.rawSize>L.raw_bytes||!message.raw){reject(message);return}
 let r=null,reserved=false;
 try{
  const baseHash=await sha(cfg.base),address=await first(env,activeSQL,token,baseHash);
  if(!address||!seg(address.workspace_id)||!uuid(address.revision)){reject(message);return}
  const bytes=await readBoundedBytes({headers:new Headers({'Content-Length':String(message.rawSize)}),body:message.raw},L.raw_bytes,err);
  if(bytes.length!==message.rawSize){reject(message);return}
  const digest=await sha(bytes);
  // No read of stale alias permitted; duplicate retained message is idempotent.
  const existing=await first(env,'SELECT i.id,i.state FROM mail_forward_items i JOIN mail_forward_addresses a ON a.workspace_id=i.workspace_id JOIN workspaces w ON w.id=a.workspace_id WHERE i.workspace_id=? AND i.source_sha256=? AND a.token=? AND a.base_sha256=? AND a.revision=? AND a.active=1 AND w.access_mode<>\'pilot\'',address.workspace_id,digest,token,baseHash,address.revision);
  if(existing){if(existing.state!=='ready')throw Error('Temporary quarantine reservation.');return}
  r={id:crypto.randomUUID(),workspace_id:address.workspace_id,address_revision:address.revision,source_sha256:digest,size_bytes:bytes.length};
  const inserted=await first(env,`INSERT INTO mail_forward_items(id,workspace_id,address_revision,source_sha256,size_bytes)
   SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM (${activeSQL}) a WHERE a.workspace_id=? AND a.revision=?) RETURNING id`,r.id,r.workspace_id,r.address_revision,digest,r.size_bytes,token,baseHash,r.workspace_id,r.address_revision);
  if(!inserted){reject(message);return}reserved=true;
  const cipher=await encrypt(cfg,r,bytes);
  await env.FILES.put(keyFor(r),cipher,{httpMetadata:{contentType:'application/octet-stream'}});
  const ready=await first(env,`UPDATE mail_forward_items SET state='ready' WHERE id=? AND workspace_id=? AND state='pending' AND EXISTS(SELECT 1 FROM (${activeSQL}) a WHERE a.workspace_id=? AND a.revision=?) RETURNING id`,r.id,r.workspace_id,token,baseHash,r.workspace_id,r.address_revision);
  if(!ready){const result=await cleanup(env,r);reserved=false;if(result!=='discarded')throw Error('Temporary quarantine finalization uncertainty.');reject(message)}
 }catch(e){
  if(reserved&&r){const result=await cleanup(env,r);if(result!=='discarded')throw Error('Temporary forwarding quarantine failure.')}
  if(e?.status===400||e?.status===413||/mail_forward_quota/.test(String(e?.message||''))){reject(message);return}
  // Temporary storage/database/crypto failure is surfaced without any raw
  // envelope, attachment, key, or provider detail, allowing platform retry.
  throw Error('Temporary forwarding quarantine failure.');
 }
}
export async function handleMailForward(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()];
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(!seg(u.workspace_id))throw h.err(403,'Cabinet indisponibil.');
 const token=h.tokenFrom(req);if(!hash(token))throw h.err(401,'Autentificare necesară.');
 const ws=u.workspace_id,sessionArgs=[await h.sha(token),u.id,ws],isOwner=()=>h.first(env,'SELECT 1 AS allowed WHERE '+ownerSQL,...sessionArgs);
 // Pilot owners may see only an honest disabled status, never aliases or items.
 const pilotStatusSQL=ownerSQL.replace("w.access_mode<>'pilot'","w.access_mode='pilot'");
 const livePilot=()=>h.first(env,'SELECT 1 AS allowed WHERE '+pilotStatusSQL,...sessionArgs);
 if(isPilot(u)||await livePilot()){
  if(!await livePilot())throw h.err(403,'Doar titularul cabinetului.');
  if(p===base&&m==='GET'){
   const after=q.get('after')||'';h.ok(keys.every(k=>k==='after'&&q.getAll(k).length===1)&&(!after||uuid(after)),'Cursor nevalid.');
   return h.json({configured:false,address:null,revision:null,active:false,items:[],next:null,limits:L});
  }
  throw h.err(403,'Redirecționarea nu este disponibilă în pilot.');
 }
 if(!await isOwner())throw h.err(403,'Doar titularul cabinetului.');
 const cfg=forwardConfig(env),baseHash=cfg?await sha(cfg.base):null;
 const address=()=>h.first(env,'SELECT token,base_sha256,revision,active FROM mail_forward_addresses WHERE workspace_id=?',ws);
 if(p===base&&m==='GET'){
  const after=q.get('after')||'';h.ok(keys.every(k=>k==='after'&&q.getAll(k).length===1)&&(!after||uuid(after)),'Cursor nevalid.');
  const a=await address(),rows=await h.all(env,'SELECT id,source_sha256,size_bytes,state,created_at,CASE WHEN state=\'pending\' AND unixepoch(created_at)>unixepoch()-1800 THEN 0 ELSE 1 END AS discardable FROM mail_forward_items WHERE workspace_id=? AND id>? AND '+ownerSQL+' ORDER BY id LIMIT 26',ws,after,...sessionArgs);
  if(!await isOwner())throw h.err(403,'Sesiune expirată.');
  const active=!!(cfg&&a?.active&&a.base_sha256===baseHash);
  return h.json({configured:!!cfg,address:active?aliasAddress(cfg,a):null,revision:a?.revision??null,active,items:rows.slice(0,L.page),next:rows.length>L.page?rows[L.page-1].id:null,limits:L});
 }
 h.ok(keys.length===0,'Parametri nevalizi.');
 if(p===base+'/address'&&m==='POST'){
  if(!cfg)throw h.err(503,'Redirecționarea nu este configurată.');
  await h.limit(req,env,'mail-forward-address-'+ws);
  const b=await readBoundedJSON(req,h.err,1024);
  h.ok(Object.keys(b).length===3&&Object.keys(b).every(k=>['action','revision','confirm'].includes(k))&&b.confirm===true&&['rotate','revoke'].includes(b.action)&&(b.revision===null||uuid(b.revision)),'Confirmă acțiunea și revizia.');
  const a=await address();if((a?.revision??null)!==b.revision||b.action==='revoke'&&!a?.active)throw h.err(409,'Adresa a fost modificată sau revocată.');
  const revision=h.uuid(),alias=b.action==='rotate'?hex(crypto.getRandomValues(new Uint8Array(16))):a.token,active=b.action==='rotate'?1:0;
  const stmt=a?h.sql(env,'UPDATE mail_forward_addresses SET token=?,base_sha256=?,revision=?,active=?,changed_by=?,changed_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND revision=? AND '+ownerSQL,alias,baseHash,revision,active,u.id,ws,a.revision,...sessionArgs):
   h.sql(env,'INSERT INTO mail_forward_addresses(workspace_id,token,base_sha256,revision,active,changed_by) SELECT ?,?,?,?,?,? WHERE '+ownerSQL,ws,alias,baseHash,revision,active,u.id,...sessionArgs);
  const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),ws,u.id,b.action==='rotate'?'mail.forward_address_rotated':'mail.forward_address_revoked',ws);
  try{await env.DB.batch([stmt,audit])}catch(e){if(/UNIQUE constraint failed: mail_forward_addresses/.test(String(e.message)))throw h.err(409,'Adresa s-a modificat.');throw e}
  const current=await address();if(current?.revision!==revision||!await isOwner())throw h.err(409,'Sesiunea sau adresa s-a modificat.');
  return h.json({address:active?aliasAddress(cfg,current):null,revision,active:!!active});
 }
 const match=p.match(/^\/api\/mail-forward\/items\/([a-f0-9-]{36})\/(file|discard)$/);
 if(!match||!uuid(match[1]))throw h.err(404,'Element inexistent.');
 const [,id,action]=match;
 const item=()=>h.first(env,'SELECT id,workspace_id,source_sha256,size_bytes,state,created_at FROM mail_forward_items WHERE id=? AND workspace_id=? AND '+ownerSQL,id,ws,...sessionArgs);
 const r=await item();if(!r)throw h.err(404,'Element inexistent.');
 if(action==='file'&&m==='GET'){
  if(!cfg||r.state!=='ready')throw h.err(409,'Original indisponibil.');
  await h.limit(req,env,'mail-forward-download-'+ws);
  let obj,bytes;
  try{obj=await env.FILES.get(keyFor(r));if(!obj?.body||obj.size!==r.size_bytes+28||obj.httpMetadata?.contentType!=='application/octet-stream')throw Error('metadata');const cipher=await readBoundedBytes({headers:new Headers({'Content-Length':String(obj.size)}),body:obj.body},L.raw_bytes+28,h.err);bytes=await decrypt(cfg,r,cipher)}catch{try{await obj?.body?.cancel()}catch{}throw h.err(409,'Originalul criptat este indisponibil sau nu poate fi verificat.')}
  const current=await item();if(current?.state!=='ready'||current.source_sha256!==r.source_sha256||!await isOwner())throw h.err(409,'Elementul sau sesiunea s-a modificat.');
  return new Response(bytes,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="forwarded.eml"','Cache-Control':'private, no-store','Content-Security-Policy':'sandbox','X-Content-Type-Options':'nosniff'}});
 }
 if(action==='discard'&&m==='POST'){
  await h.limit(req,env,'mail-forward-discard-'+ws);
  const b=await readBoundedJSON(req,h.err,1024);h.ok(Object.keys(b).length===1&&b.confirm===true,'Confirmă eliminarea definitivă a originalului neclasificat.');
  if(r.state!=='discarding'){
   const marked=await h.first(env,"UPDATE mail_forward_items SET state='discarding' WHERE id=? AND workspace_id=? AND (state='ready' OR (state='pending' AND unixepoch(created_at)<=unixepoch()-1800)) AND "+ownerSQL+' RETURNING id',id,ws,...sessionArgs);
   if(!marked)throw h.err(409,'Elementul este încă în curs de primire sau sesiunea s-a modificat.');
  }
  if(!await isOwner())throw h.err(403,'Sesiune expirată.');
  try{await env.FILES.delete(keyFor(r))}catch{throw h.err(409,'Eliminarea nu a reușit. Reîncearcă.')}
  const stmt=h.sql(env,"DELETE FROM mail_forward_items WHERE id=? AND workspace_id=? AND state='discarding' AND "+ownerSQL,id,ws,...sessionArgs),audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),ws,u.id,'mail.forward_discarded',id);
  await env.DB.batch([stmt,audit]);if(await h.first(env,'SELECT id FROM mail_forward_items WHERE id=? AND workspace_id=?',id,ws)||!await isOwner())throw h.err(409,'Eliminarea nu a putut fi finalizată. Reîncearcă.');
  return h.json({id,discarded:true});
 }
 throw h.err(405,'Metodă nepermisă.');
}