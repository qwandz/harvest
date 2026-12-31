// Finds document rows whose original is missing or altered in storage, keeps the
// incident visible and accepts only the byte-identical file as a repair.
import {canonicalRecoveryObjectKey} from './recovery-integrity-model.js';
import {copyStatus} from './original-copies.js';
import {controlDocumentPeriod} from './control-centre.js';
import {readBoundedJSON,REQUEST_LIMITS} from './request-limits.js';
export const CHECK_PAGE=40;
const idOk=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const openIncident=(h,env,d,kind)=>h.sql(env,`INSERT INTO original_incidents(document_id,workspace_id,client_id,kind,name,period) SELECT d.id,d.workspace_id,d.client_id,?,d.name,${controlDocumentPeriod('d')} FROM documents d WHERE d.id=? AND d.workspace_id=?
 ON CONFLICT(document_id) DO UPDATE SET kind=excluded.kind,period=excluded.period,detected_at=CASE WHEN resolved_at IS NULL THEN detected_at ELSE CURRENT_TIMESTAMP END,resolved_at=NULL,resolved_by=NULL,resolution=NULL`,kind,d.id,d.workspace_id);
/** Called when a download finds nothing. A failure here must not mask the 404. */
export async function reportMissingOriginal(env,h,d){try{await openIncident(h,env,d,'missing').run()}catch{}}
const incidents=(h,env,w,client='')=>h.all(env,"SELECT EXISTS(SELECT 1 FROM original_copies x WHERE x.object_key=d.object_key AND x.state='copied') AS copy,i.document_id,i.client_id,c.name AS client_name,i.kind,i.name,i.period,i.detected_at FROM original_incidents i JOIN clients c ON c.id=i.client_id JOIN documents d ON d.id=i.document_id WHERE i.workspace_id=? AND (?='' OR i.client_id=?) AND i.resolved_at IS NULL ORDER BY i.detected_at DESC LIMIT 100",w,client,client);
export async function handleOriginalsCheck(req,env,u,h){
 const url=new URL(req.url),p=url.pathname;if(!p.startsWith('/api/originals'))return null;
 h.accountant(u);const w=u.workspace_id;
 if(p==='/api/originals'&&req.method==='GET'){
  const client=url.searchParams.get('client')||'';if(client)await h.checkClient(env,u,client);
  return h.json({copy:await copyStatus(env,h,w),incidents:await incidents(h,env,w,client),checks:await h.all(env,"SELECT client_id,checked,missing,complete,checked_at FROM original_checks WHERE workspace_id=? AND (?='' OR client_id=?)",w,client,client)});
 }
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 if(p==='/api/originals/check'){
  await h.limit(req,env,'originals-check-'+w,60);
  const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.auth),after=b.after??'';h.ok(b.confirm===true&&(after===''||idOk(after)),'Confirmă verificarea.');
  const c=await h.checkClient(env,u,b.client_id),rows=await h.all(env,'SELECT id,workspace_id,client_id,object_key FROM documents WHERE workspace_id=? AND client_id=? AND id>? ORDER BY id LIMIT ?',w,c.id,after,CHECK_PAGE+1);
  const page=rows.slice(0,CHECK_PAGE),statements=[];let missing=0;
  const heads=await Promise.all(page.map(d=>{const key=canonicalRecoveryObjectKey('document',d);return key&&key===d.object_key?env.FILES.head(key):null}));
  page.forEach((d,i)=>{
   if(heads[i]?.size>0)statements.push(h.sql(env,"UPDATE original_incidents SET resolved_at=CURRENT_TIMESTAMP,resolved_by=?,resolution='found' WHERE document_id=? AND workspace_id=? AND kind IN ('missing','size') AND resolved_at IS NULL",u.id,d.id,w));
   else{missing++;statements.push(openIncident(h,env,d,heads[i]?'size':'missing'))}
  });
  const next=rows.length>CHECK_PAGE?page.at(-1).id:null;
  statements.push(h.sql(env,'INSERT INTO original_checks(workspace_id,client_id,checked,missing,complete) VALUES(?,?,?,?,?) ON CONFLICT(client_id) DO UPDATE SET checked=excluded.checked+(CASE WHEN ? THEN checked ELSE 0 END),missing=excluded.missing+(CASE WHEN ? THEN missing ELSE 0 END),complete=excluded.complete,checked_at=CURRENT_TIMESTAMP',w,c.id,page.length,missing,next?0:1,after?1:0,after?1:0));
  if(!next)statements.push(h.audit(env,u,'originals.checked',c.id));
  await env.DB.batch(statements);
  return h.json({client_id:c.id,checked:page.length,missing,next,incidents:await incidents(h,env,w,c.id)});
 }
 // Writes the original back only if its bytes match the fingerprint taken when it was received.
 const putBack=async(id,bytes,problem,how)=>{
  const d=await h.first(env,"SELECT d.id,d.workspace_id,d.client_id,d.object_key,d.sha256,d.mime FROM documents d JOIN original_incidents i ON i.document_id=d.id AND i.resolved_at IS NULL WHERE d.id=? AND d.workspace_id=?",id,w);
  if(!d)throw h.err(404,'Incidentul nu mai este deschis.');
  const key=canonicalRecoveryObjectKey('document',d);if(!key||key!==d.object_key)throw h.err(409,'Referința originalului este nevalidă.');
  bytes=await bytes(key);if(!bytes||await h.sha(bytes)!==d.sha256)throw h.err(409,problem);
  await env.FILES.put(key,bytes,{httpMetadata:{contentType:d.mime}});
  if((await env.FILES.head(key))?.size!==bytes.length)throw h.err(503,'Stocarea nu a confirmat fișierul. Reîncearcă.');
  await env.DB.batch([h.sql(env,"UPDATE original_incidents SET resolved_at=CURRENT_TIMESTAMP,resolved_by=?,resolution='restored' WHERE document_id=? AND workspace_id=? AND resolved_at IS NULL",u.id,id,w),h.audit(env,u,'originals.restored',id,how)]);
  return h.json({ok:true});
 };
 if(p==='/api/originals/from-copy'){
  await h.limit(req,env,'originals-restore-'+w,60);const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.auth);h.ok(idOk(b.document_id)&&b.confirm===true,'Confirmă recuperarea.');
  return putBack(b.document_id,async key=>{const o=await env.COPIES?.get(key);if(o&&o.size>10_200_000){await o.body.cancel();return null}return o?new Uint8Array(await o.arrayBuffer()):null},'Copia nu există sau nu este identică cu originalul primit. Încarcă fișierul original.','copy');
 }
 if(p==='/api/originals/restore'){
  await h.limit(req,env,'originals-restore-'+w);
  const length=Number(req.headers.get('content-length')||0);if(length>10_200_000)throw h.err(413,'Fișier maxim 10 MB.');
  let f;try{f=await req.formData()}catch{throw h.err(400,'Fișier invalid.')}
  const id=String(f.get('document_id')||''),file=f.get('file');h.ok(idOk(id)&&file instanceof File&&file.size>0&&file.size<=10_000_000&&f.get('confirm')==='true','Alege fișierul original și confirmă.');
  return putBack(id,async()=>new Uint8Array(await file.arrayBuffer()),'Fișierul nu este identic cu originalul primit. Caută copia exactă; o fotografie nouă se încarcă drept document separat.','file');
 }
 throw h.err(404,'Rută indisponibilă.');
}
