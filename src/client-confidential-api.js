import {isPilot} from './plans.js';
import {validateConfidentialBundle,validateSecretFields} from './client-confidential.js';
import {readBoundedJSON} from './request-limits.js';
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const b64=buf=>{const a=new Uint8Array(buf);let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)};
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const ownerCondition="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const deriveKey=async secret=>crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('harvest-client-confidential-v1:'+secret)),{name:'AES-GCM'},false,['encrypt','decrypt']);
const keyFor=async env=>Object.assign(await deriveKey(env.TOKEN_ENCRYPTION_KEY),{previous:env.TOKEN_ENCRYPTION_KEY_PREVIOUS?.length>=32?await deriveKey(env.TOKEN_ENCRYPTION_KEY_PREVIOUS):null});
const context=(w,id,rev,kind)=>enc.encode(JSON.stringify(['harvest-client-confidential-v1',w,id,rev,kind]));
async function seal(key,w,id,rev,kind,data){const iv=crypto.getRandomValues(new Uint8Array(12));const c=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:context(w,id,rev,kind)},key,enc.encode(JSON.stringify(data)));return JSON.stringify({v:1,iv:b64(iv),c:b64(c)})}
async function open(key,w,id,rev,kind,sealed){const x=JSON.parse(sealed);if(x.v!==1)throw Error('format');const read=async k=>JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(x.iv),additionalData:context(w,id,rev,kind)},k,bytes(x.c))));try{return await read(key)}catch(e){if(key.previous)return read(key.previous);throw e}}
const digest=async arr=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',arr)),x=>x.toString(16).padStart(2,'0')).join('');
export async function handleClientConfidential(req,env,u,h){
 const path=new URL(req.url).pathname,base='/api/client-confidential';
 if(![base,base+'/import',base+'/reveal',base+'/edit',base+'/source'].includes(path))return null;
 h.accountant(u);if(isPilot(u))throw h.err(403,'Datele confidențiale sunt disponibile numai cabinetelor autorizate.');
 const w=u.workspace_id,ready=typeof env.TOKEN_ENCRYPTION_KEY==='string'&&env.TOKEN_ENCRYPTION_KEY.length>=32;
 if(path===base&&req.method==='GET')return h.json({ready,records:await h.all(env,'SELECT client_id,cnp_count,iban_count,phone_count,line_count,revision,source_id FROM client_confidential WHERE workspace_id=?',w),sources:await h.all(env,'SELECT id,filename,sha256,line_count,client_count,created_at FROM client_source_bundles WHERE workspace_id=? ORDER BY created_at DESC',w)});
 if(req.method!=='POST'||path===base)return h.json({error:'Metodă neacceptată.'},405);
 if(!ready)throw h.err(503,'Criptarea cabinetului nu este configurată. Nicio dată nu a fost salvată.');
 await h.limit(req,env,'client-confidential-'+w);const b=await readBoundedJSON(req,h.err,420000),s=[await h.sha(h.tokenFrom(req)),u.id,h.now(),w];
 h.ok(b.confirm===true,'Confirmare necesară.');const key=await keyFor(env);
 const validate=(f,fn)=>{try{return fn(f)}catch(e){throw h.err(400,e.message)}};
 if(path.endsWith('/import')){
  h.ok(Object.keys(b).every(k=>['confirm','bundle'].includes(k)),'Cerere invalidă.');
  const pack=validate(b.bundle,validateConfidentialBundle),original=bytes(pack.source.base64);
  h.ok(original.length>=4&&original.length<=200000&&original[0]===80&&original[1]===75&&original[2]===3&&original[3]===4&&await digest(original)===pack.source.sha256,'Originalul DOCX nu corespunde amprentei.');
  const clients=await h.all(env,'SELECT id,name,cui FROM clients WHERE workspace_id=?',w),by=new Map(clients.map(c=>[c.cui,c]));
  const matched=pack.rows.map(r=>{const c=by.get(r.cui);if(!c||c.name!==r.name)throw h.err(409,'O firmă nu corespunde exact denumirii și CUI. Nicio dată salvată.');return {...r,id:c.id,revision:h.uuid()}});
  const sourceId=h.uuid(),sourceEncrypted=await seal(key,w,sourceId,pack.source.sha256,'source',pack.source);
  const encrypted=await Promise.all(matched.map(async r=>({id:r.id,name:r.name,cui:r.cui,revision:r.revision,cnp:r.fields.cnps.length,iban:r.fields.ibans.length,phone:r.fields.phones.length,lines:r.lines.length,encrypted:await seal(key,w,r.id,r.revision,'client',{fields:r.fields,lines:r.lines})})));
  const payload=JSON.stringify(encrypted);
  const match="json_each(?) j JOIN clients c ON c.workspace_id=? AND c.id=json_extract(j.value,'$.id') AND c.cui=json_extract(j.value,'$.cui') AND c.name=json_extract(j.value,'$.name') LEFT JOIN client_confidential p ON p.workspace_id=c.workspace_id AND p.client_id=c.id WHERE p.client_id IS NULL";
  const insertSource="INSERT INTO client_source_bundles(workspace_id,id,sha256,filename,line_count,client_count,encrypted) SELECT ?,?,?,?,?,?,? WHERE "+ownerCondition+" AND (SELECT count(*) FROM "+match+")=? AND NOT EXISTS(SELECT 1 FROM client_source_bundles WHERE workspace_id=? AND sha256=?)";
  const insertRows="INSERT INTO client_confidential(workspace_id,client_id,source_id,revision,cnp_count,iban_count,phone_count,line_count,encrypted) SELECT ?,json_extract(j.value,'$.id'),?,json_extract(j.value,'$.revision'),json_extract(j.value,'$.cnp'),json_extract(j.value,'$.iban'),json_extract(j.value,'$.phone'),json_extract(j.value,'$.lines'),json_extract(j.value,'$.encrypted') FROM json_each(?) j WHERE EXISTS(SELECT 1 FROM client_source_bundles WHERE workspace_id=? AND id=?)";
  try{await env.DB.batch([h.sql(env,insertSource,w,sourceId,pack.source.sha256,pack.source.filename,pack.source.paragraph_count,matched.length,sourceEncrypted,...s,payload,w,matched.length,w,pack.source.sha256),h.sql(env,insertRows,w,sourceId,payload,w,sourceId),h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'client_confidential.imported',?,? WHERE EXISTS(SELECT 1 FROM client_source_bundles WHERE workspace_id=? AND id=?)",h.uuid(),w,u.id,sourceId,String(matched.length),w,sourceId)])}catch{throw h.err(409,'Import refuzat. Nicio înlocuire a datelor existente.')}
  const result=await h.first(env,'SELECT count(*) n FROM client_confidential WHERE workspace_id=? AND source_id=?',w,sourceId);
  if(result?.n!==matched.length)throw h.err(409,'Importul nu a fost salvat. Verifică profilurile existente și sursa duplicată.');
  return h.json({imported:matched.length,paragraph_count:pack.source.paragraph_count,source_id:sourceId,cnps:encrypted.reduce((a,r)=>a+r.cnp,0),ibans:encrypted.reduce((a,r)=>a+r.iban,0)},201);
 }
 if(path.endsWith('/source')){
  h.ok(Object.keys(b).every(k=>['source_id','confirm'].includes(k))&&typeof b.source_id==='string'&&b.source_id.length<=100,'Sursă invalidă.');
  const r=await h.first(env,'SELECT * FROM client_source_bundles WHERE workspace_id=? AND id=? AND '+ownerCondition,w,b.source_id,...s);if(!r)throw h.err(404,'Sursă indisponibilă.');
  let source;try{source=await open(key,w,r.id,r.sha256,'source',r.encrypted)}catch{throw h.err(409,'Sursa nu poate fi decriptată.')}
  await env.DB.batch([h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,'client_confidential.source_viewed',?,'')",h.uuid(),w,u.id,r.id)]);
  return h.json({source});
 }
 h.ok(typeof b.client_id==='string'&&b.client_id.length<=100,'Firmă invalidă.');
 const client=await h.first(env,'SELECT id FROM clients WHERE workspace_id=? AND id=? AND '+ownerCondition,w,b.client_id,...s);if(!client)throw h.err(404,'Firmă indisponibilă.');
 const r=await h.first(env,'SELECT * FROM client_confidential WHERE workspace_id=? AND client_id=?',w,client.id);
 let data={fields:{cnps:[],ibans:[],phones:[],notes:''},lines:[]};
 if(r){try{data=await open(key,w,client.id,r.revision,'client',r.encrypted)}catch{throw h.err(409,'Fișa nu poate fi decriptată.')}}
 if(path.endsWith('/reveal')){
  h.ok(Object.keys(b).every(k=>['confirm','client_id'].includes(k)),'Cerere invalidă.');
  await env.DB.batch([h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,'client_confidential.viewed',?,'')",h.uuid(),w,u.id,client.id)]);
  return h.json({revision:r?.revision??null,data});
 }
 h.ok(Object.keys(b).every(k=>['client_id','confirm','revision','fields'].includes(k))&&b.revision===(r?.revision??null),'Revizie modificată. Reîncarcă fișa.');
 const fields=validate(b.fields,validateSecretFields),revision=h.uuid(),cipher=await seal(key,w,client.id,revision,'client',{fields,lines:data.lines}),args=[revision,fields.cnps.length,fields.ibans.length,fields.phones.length,cipher];
 const stmt=r?h.sql(env,'UPDATE client_confidential SET revision=?,cnp_count=?,iban_count=?,phone_count=?,encrypted=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND revision=? AND '+ownerCondition,...args,w,client.id,r.revision,...s):h.sql(env,'INSERT INTO client_confidential(workspace_id,client_id,revision,cnp_count,iban_count,phone_count,encrypted) SELECT ?,?,?,?,?,?,? WHERE '+ownerCondition+' AND NOT EXISTS(SELECT 1 FROM client_confidential WHERE workspace_id=? AND client_id=?)',w,client.id,...args,...s,w,client.id);
 try{await env.DB.batch([stmt,h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'client_confidential.saved',?,'' WHERE EXISTS(SELECT 1 FROM client_confidential WHERE workspace_id=? AND client_id=? AND revision=?)",h.uuid(),w,u.id,client.id,w,client.id,revision)])}catch{throw h.err(409,'Fișa s-a modificat. Reîncarcă.')}
 if(!await h.first(env,'SELECT 1 ok FROM client_confidential WHERE workspace_id=? AND client_id=? AND revision=?',w,client.id,revision))throw h.err(409,'Fișa s-a modificat. Reîncarcă.');
 return h.json({ok:true,revision});
}
