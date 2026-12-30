// Explicit, owner-only change of the type of an untouched scan. The actual
// original R2 key, hash, firm, receipt date, uploader and note are preserved.
import {DOCUMENT_LIFECYCLE_COLUMNS} from './document-lifecycle.js';
import {documentData} from './document-integrity.js';
import {extractText,duplicateKey,blankDocument} from './documents.js';
import {canonicalRecoveryObjectKey} from './recovery-integrity-model.js';
import {readBoundedJSON} from './request-limits.js';

const kindSet=new Set(['receipt','invoice','z','other']),mimeSet=new Set(['image/jpeg','image/png','image/heic','image/webp','application/pdf']);
const actorGuard="EXISTS(SELECT 1 FROM sessions s JOIN users a ON a.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND a.workspace_id=? AND a.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=a.id))";
const candidate=d=>d.source==='upload'&&!d.anaf_id&&d.status==='review'&&kindSet.has(d.kind)&&mimeSet.has(d.mime)&&!!documentData(d.data)&&canonicalRecoveryObjectKey('document',d)===d.object_key&&/^[a-f0-9]{64}$/.test(d.sha256);
const changed='Documentul este deja modificat, aprobat, asociat cu un flux sau protejat. Tipul nu a fost schimbat. Verifică originalul și solicită o corectură.';
const priorEdit="EXISTS(SELECT 1 FROM audit a WHERE a.workspace_id=d.workspace_id AND a.target=d.id AND a.action IN ('document.edited','document.approved','document.rejected'))";
const getDoc='SELECT d.*,c.name AS client_name,'+priorEdit+' AS edited FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.id=? AND d.workspace_id=? AND '+actorGuard;
const stamp=(d,h)=>h.sha(JSON.stringify(DOCUMENT_LIFECYCLE_COLUMNS.map(k=>d[k])));
export async function handleDocumentKindReview(req,env,u,h){
 const url=new URL(req.url);
 if(!url.pathname.startsWith('/api/document-kind-review/'))return null;
 const m=url.pathname.match(/^\/api\/document-kind-review\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/);
 if(!m||url.search)throw h.err(404,'Document indisponibil.');
 if(!u)throw h.err(401,'Autentificare necesară.');
 h.accountant(u);const token=h.tokenFrom(req);if(!token)throw h.err(401,'Sesiune invalidă.');
 const session=await h.sha(token),actorArgs=()=>[session,u.id,h.now(),u.workspace_id];
 const d=await h.first(env,getDoc,m[1],u.workspace_id,...actorArgs());if(!d)throw h.err(404,'Document inexistent.');
 if(req.method==='GET')return h.json({eligible:candidate(d)&&!d.edited,revision:await stamp(d,h),kind:d.kind});
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,420000);
 h.ok(b&&Object.keys(b).length===4&&['kind','revision','raw_text','confirm'].every(k=>Object.hasOwn(b,k))&&kindSet.has(b.kind)&&b.kind!==d.kind&&b.confirm===true&&typeof b.raw_text==='string'&&b.raw_text.length<=100000&&typeof b.revision==='string'&&/^[a-f0-9]{64}$/.test(b.revision),'Confirmă tipul documentului.');
 if(!candidate(d)||d.edited||await stamp(d,h)!==b.revision)throw h.err(409,changed);
 // Original is private and immutable; never create a new upload or remove it.
 const o=await env.FILES.get(d.object_key);if(!o)throw h.err(409,'Original indisponibil.');
 const bytes=new Uint8Array(await o.arrayBuffer());if(!bytes.length||bytes.length>10_000_000||await h.sha(bytes)!==d.sha256)throw h.err(409,'Originalul nu poate fi verificat.');
 const text=b.raw_text.trim()?b.raw_text:(d.raw_text||'');
 const data=text&&b.kind!=='other'?extractText(text,b.kind,null):blankDocument(b.kind,null);
 h.ok(JSON.stringify(data).length<180000,'Citirea este prea mare; originalul rămâne păstrat.');
 const audit=h.uuid();
 try{
  await env.DB.batch([
   h.sql(env,'UPDATE documents AS d SET kind=?,data=?,raw_text=?,duplicate_key=?,updated_at=CURRENT_TIMESTAMP WHERE '+DOCUMENT_LIFECYCLE_COLUMNS.map(k=>'d.'+k+' IS ?').join(' AND ')+' AND NOT '+priorEdit+' AND '+actorGuard,b.kind,JSON.stringify(data),text,duplicateKey(data),...DOCUMENT_LIFECYCLE_COLUMNS.map(k=>d[k]),...actorArgs()),
   h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE changes()=1",audit,u.workspace_id,u.id,'document.reclassified',d.id,d.kind+' → '+b.kind),
   h.sql(env,'DELETE FROM document_ocr_previews WHERE document_id=? AND workspace_id=? AND EXISTS(SELECT 1 FROM audit WHERE id=? AND workspace_id=? AND target=?)',d.id,u.workspace_id,audit,u.workspace_id,d.id)
  ]);
 }catch{throw h.err(409,changed);}
 if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND target=?',audit,u.workspace_id,d.id))throw h.err(409,changed);
 return h.json({ok:true,kind:b.kind});
}
