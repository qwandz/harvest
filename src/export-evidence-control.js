import {XMLParser} from 'fast-xml-parser';
import {inspectInvoiceXML,XML_LIMITS} from './safe-invoice-xml.js';
import {canonicalRecoveryObjectKey} from './recovery-integrity-model.js';
import {readBoundedJSON} from './request-limits.js';

export const EXPORT_EVIDENCE_LIMITS=Object.freeze({exports:25,documents:100,bytes:XML_LIMITS.bytes,reviews:30,field:240});
const base='/api/export-evidence-control';
const segment=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
const shaOk=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const revOk=v=>v===null||typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const ownerSession="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const states=['matched','missing','rejected','unknown'];
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
const textHash=x=>hash(new TextEncoder().encode(x));
const parser=new XMLParser({ignoreAttributes:false,ignoreDeclaration:true,parseTagValue:false,trimValues:false,maxNestedTags:XML_LIMITS.depth,processEntities:{enabled:true,maxEntitySize:16,maxExpansionDepth:1,maxTotalExpansions:XML_LIMITS.entities,maxExpandedLength:XML_LIMITS.bytes,maxEntityCount:1}});
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const keys=(obj,wanted)=>Object.keys(obj).filter(k=>!(k==='#text'&&typeof obj[k]==='string'&&!obj[k].trim())).every(k=>wanted.includes(k));
const scalar=(v,required=true)=>typeof v==='string'&&v.length<=EXPORT_EVIDENCE_LIMITS.field&&(!required||v.length>0)&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)?v:null;
const identityKeys=['FurnizorCIF','ClientCIF','FacturaNumar','FacturaData','FacturaMoneda'];
const headerKeys=['FurnizorNume','FurnizorCIF','FurnizorAdresa','FurnizorLocalitate','FurnizorJudet','FurnizorTara','ClientNume','ClientCIF','ClientAdresa','ClientLocalitate','ClientJudet','ClientTara','FacturaNumar','FacturaData','FacturaScadenta','FacturaMoneda','FacturaTaxareInversa','FacturaTVAIncasare','FacturaTip','FacturaIndexSPV','FacturaIndexDescarcareSPV'];
const lineKeys=['LinieNrCrt','Descriere','UM','Cantitate','Pret','Valoare','ProcTVA','TVA','Cont','TipDeducere'];
const list=x=>Array.isArray(x)?x:x===undefined?[]:[x];
export function parseExportEvidence(xml){
 const root=inspectInvoiceXML(xml);
 if(root.local!=='Facturi'||root.namespace!=='')throw Error('Structură de export necunoscută.');
 const parsed=parser.parse(xml);
 if(!object(parsed)||!keys(parsed,['Facturi'])||!object(parsed.Facturi)||!keys(parsed.Facturi,['Factura']))throw Error('Structură de export invalidă.');
 const invoices=list(parsed.Facturi.Factura),ids=new Set();
 if(invoices.length<1||invoices.length>EXPORT_EVIDENCE_LIMITS.documents)throw Error('Limită de facturi depășită.');
 return invoices.map(f=>{
  if(!object(f)||!keys(f,['Antet','Detalii','GUID_factura'])||!object(f.Antet)||!keys(f.Antet,headerKeys)||!object(f.Detalii)||!keys(f.Detalii,['Continut'])||!object(f.Detalii.Continut)||!keys(f.Detalii.Continut,['Linie']))throw Error('Structură de factură ambiguă.');
  const id=f.GUID_factura,h=f.Antet,lines=list(f.Detalii.Continut.Linie);if(h.FacturaTip!==undefined&&!['B','C'].includes(h.FacturaTip))throw Error('Tip document XML nesuportat.');
  if(!segment(id)||ids.has(id)||identityKeys.some(k=>scalar(h[k])===null)||!lines.length||lines.length>200||lines.some(l=>!object(l)||!keys(l,lineKeys)||Object.entries(l).some(([k,v])=>k!=='#text'&&typeof v!=='string'))||Object.entries(h).some(([k,v])=>k!=='#text'&&typeof v!=='string'))throw Error('Identitate sau câmp de factură ambiguu.');
  ids.add(id);
  return {document_id:id,number:h.FacturaNumar,date:h.FacturaData,seller_cui:h.FurnizorCIF,buyer_cui:h.ClientCIF,currency:h.FacturaMoneda,line_count:lines.length,...(h.FacturaTip?{receipt_type:h.FacturaTip}:{})};
 });
}
const intendedIds=raw=>{try{const x=JSON.parse(raw);return Array.isArray(x)&&x.length>=1&&x.length<=EXPORT_EVIDENCE_LIMITS.documents&&x.every(segment)&&new Set(x).size===x.length?x:null}catch{return null}};
const sameSet=(ids,invoices)=>ids.length===invoices.length&&ids.every(id=>invoices.some(r=>r.document_id===id));
// Bounds use N+1 to detect rather than silently truncate current metadata.
const field=(column,path)=>`CASE WHEN json_valid(${column}) THEN CASE WHEN json_type(${column},'${path}')='text' THEN CASE WHEN instr(json_extract(${column},'${path}'),char(0))=0 THEN substr(json_extract(${column},'${path}'),1,${EXPORT_EVIDENCE_LIMITS.field+1}) END END END`;
const goodData="CASE WHEN json_valid(d.data) THEN json_type(d.data)='object' ELSE 0 END";
const metadataSQL=`SELECT json_group_array(json(CASE WHEN kind='receipt' THEN json_patch(json_object('document_id',document_id,'found',found,'kind',kind,'status',status,'updated_at',updated_at,'valid_data',valid_data,'number',number,'date',date,'seller_cui',seller_cui,'buyer_cui',buyer_cui,'currency',currency),json_object('receipt_type',receipt_type)) ELSE json_object('document_id',document_id,'found',found,'kind',kind,'status',status,'updated_at',updated_at,'valid_data',valid_data,'number',number,'date',date,'seller_cui',seller_cui,'buyer_cui',buyer_cui,'currency',currency) END)) AS snapshot FROM (
 SELECT j.value AS document_id,d.id IS NOT NULL AS found,d.kind,d.status,substr(d.updated_at,1,81) AS updated_at,${goodData} AS valid_data,${field('d.data','$.number')} AS number,${field('d.data','$.date')} AS date,${field('d.data','$.seller.cui')} AS seller_cui,CASE WHEN d.kind='receipt' THEN ${field('d.data','$.sagaReceipt.buyer_cui')} ELSE ${field('d.data','$.buyer.cui')} END AS buyer_cui,${field('d.data','$.currency')} AS currency,${field('d.data','$.sagaReceipt.classification.type')} AS receipt_type FROM json_each(?) j LEFT JOIN documents d ON d.id=j.value AND d.workspace_id=? AND d.client_id=? ORDER BY j.key)`;
const currentState=(v,m)=>{
 if(!m?.found)return 'missing_current';
 if((v.receipt_type?m.kind!=='receipt'||m.receipt_type!==v.receipt_type:m.kind!=='invoice')||!m.valid_data||['number','date','seller_cui','buyer_cui','currency'].some(k=>scalar(m[k])===null))return 'unavailable_current';
 const date=m.date.split('-').reverse().join('.');
 if(v.number!==m.number||v.date!==date||v.seller_cui!==m.seller_cui||v.buyer_cui!==m.buyer_cui||v.currency!==m.currency||m.status!=='exported')return 'differs_current';
 return 'selected_fields_match';
};
// R2 exposes etag, a unique upload version and byte size. Bind the read to
// all three; an equal-byte replacement still has a different upload version.
// D1 and R2 cannot commit atomically, so this is a bounded observation, not
// a proof that bytes remained unchanged after the last successful HEAD.
const storageStamp=(o,key)=>o?.key===key&&typeof o.etag==='string'&&o.etag.length>0&&o.etag.length<=256&&typeof o.version==='string'&&o.version.length>0&&o.version.length<=256&&Number.isSafeInteger(o.size)&&o.size>=0?{etag:o.etag,version:o.version,size:o.size}:null;
const sameStorage=(a,b)=>!!a&&!!b&&a.etag===b.etag&&a.version===b.version&&a.size===b.size;
async function storageStillCurrent(env,key,stamp){
 try{return sameStorage(stamp,storageStamp(await env.FILES.head(key),key))}
 catch{return false}
}
async function assertOriginalCurrent(env,key,stamp,h){
 if(!await storageStillCurrent(env,key,stamp))throw h.err(409,'Originalul s-a modificat sau nu mai poate fi confirmat. Reinspectează lotul.');
}
async function readOriginal(env,key){
 let head;try{head=await env.FILES.head(key)}catch{return {error:'unavailable_original'}}
 if(!head)return {error:'missing_original'};
 const stamp=storageStamp(head,key);
 if(!stamp)return {error:'unavailable_original'};
 if(stamp.size>EXPORT_EVIDENCE_LIMITS.bytes)return {error:'over_limit'};
 let o;try{o=await env.FILES.get(key,{onlyIf:{etagMatches:stamp.etag}})}catch{return {error:await storageStillCurrent(env,key,stamp)?'unavailable_original':'source_changed'}}
 if(!sameStorage(stamp,storageStamp(o,key))||!o?.body?.getReader){await o?.body?.cancel?.().catch(()=>{});return {error:'source_changed'}}
 const reader=o.body.getReader(),buffer=new Uint8Array(stamp.size);let used=0,failed=false,changed=false;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array)||value.length>buffer.length-used){changed=true;try{await reader.cancel()}catch{}break}buffer.set(value,used);used+=value.length}
 }catch{failed=true}finally{reader.releaseLock()}
 if(!await storageStillCurrent(env,key,stamp)||changed||!failed&&used!==stamp.size)return {error:'source_changed'};
 if(failed)return {error:'unavailable_original'};
 const bytes=buffer.subarray(0,used),source_sha256=await hash(bytes);
 try{return {source_sha256,size_bytes:used,invoices:parseExportEvidence(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),storage_stamp:stamp}}
 catch{return {source_sha256,size_bytes:used,error:'invalid_xml',storage_stamp:stamp}}
}
const projection=e=>({id:e.id,client_id:e.client_id,client_name:e.client_name,created_at:e.created_at,saga_state:e.saga_state});
const recentSQL='SELECT id,version_no,revision,source_sha256,manifest_sha256,result_json,created_at FROM export_evidence_reviews WHERE export_id=? AND workspace_id=? AND client_id=? ORDER BY version_no DESC LIMIT 1';
const reviewProjection=r=>r?{id:r.id,version_no:r.version_no,revision:r.revision,source_sha256:r.source_sha256,manifest_sha256:r.manifest_sha256,results:JSON.parse(r.result_json),created_at:r.created_at}:null;
async function disclose(env,h,e){
 const key=canonicalRecoveryObjectKey('export',e),ids=intendedIds(e.document_ids);
 const review=reviewProjection(await h.first(env,recentSQL,e.id,e.workspace_id,e.client_id));
 const info={export:projection(e),observation_scope:'observed_at_read_not_atomic_across_stores',limits:EXPORT_EVIDENCE_LIMITS,review,review_state:review?'unavailable':'none',source_sha256:null,manifest_sha256:null,manifest:null,can_review:false};
 if(!key||key!==e.object_key)return {...info,source_state:'invalid_reference'};
 if(!ids)return {...info,source_state:'invalid_intended_ids'};
 const original=await readOriginal(env,key);
 if(original.error==='source_changed')throw h.err(409,'Originalul s-a modificat în timpul citirii. Reinspectează lotul.');
 if(original.error)return {...info,source_sha256:original.source_sha256??null,size_bytes:original.size_bytes??null,source_state:original.error,_storage_stamp:original.storage_stamp??null};
 const m=await h.first(env,metadataSQL,JSON.stringify(ids),e.workspace_id,e.client_id);
 await assertOriginalCurrent(env,key,original.storage_stamp,h);
 const snapshot=m.snapshot,metadata=JSON.parse(snapshot),source_sha256=original.source_sha256;
 const invoices=original.invoices.map(v=>{
  const cur=metadata.find(r=>r.document_id===v.document_id);
  return {...v,intended:ids.includes(v.document_id),current_state:cur?currentState(v,cur):'not_intended',current_status:cur?.status??null}
 });
 const complete=sameSet(ids,invoices);
 const manifest={identity_set_matches:complete,intended_ids:ids,invoice_count:invoices.length,invoices,missing_intended_ids:ids.filter(id=>!invoices.some(v=>v.document_id===id)),unexpected_ids:invoices.filter(v=>!v.intended).map(v=>v.document_id)};
 // The digest binds the original observed now and selected current metadata.
 // It is not a historical baseline or proof of content/financial correctness.
 const manifest_json=JSON.stringify({source_sha256,storage_observation:original.storage_stamp,manifest,current_metadata:metadata});
 const manifest_sha256=await textHash(manifest_json);
 const review_state=review?(review.source_sha256===source_sha256&&review.manifest_sha256===manifest_sha256?'current':'stale'):'none';
 return {...info,manifest,manifest_sha256,source_sha256,size_bytes:original.size_bytes,source_state:complete?'observed':'identity_mismatch',review_state,can_review:complete&&(review?.version_no??0)<EXPORT_EVIDENCE_LIMITS.reviews,_snapshot:snapshot,_manifest_json:manifest_json,_storage_stamp:original.storage_stamp};
}
const exact=(b,allowed)=>Object.keys(b).length===allowed.length&&allowed.every(k=>Object.hasOwn(b,k));
const clean=x=>typeof x==='string'&&x.length<=EXPORT_EVIDENCE_LIMITS.field&&x===x.trim()&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x);
export async function handleExportEvidenceControl(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const sessionArgs=()=>[hashToken,u.id,h.now(),u.workspace_id],hashToken=await h.sha(h.tokenFrom(req));
 const isOwner=()=>h.first(env,'SELECT 1 AS allowed WHERE '+ownerSession,...sessionArgs());
 if(!await isOwner())throw h.err(403,'Sesiune de cabinet indisponibilă.');
 if(p===base&&m==='GET'){
  const client=q.get('client'),after=q.get('after')||'';
  h.ok(segment(client)&&(!after||segment(after))&&[...q.keys()].every(k=>['client','after'].includes(k)&&q.getAll(k).length===1),'Alege o firmă și o pagină validă.');
  await h.checkClient(env,u,client);
  const rows=await h.all(env,`SELECT e.id,e.client_id,substr(c.name,1,160) AS client_name,e.created_at,e.saga_state FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id WHERE e.workspace_id=? AND e.client_id=? AND e.id>? AND ${ownerSession} ORDER BY e.id LIMIT ${EXPORT_EVIDENCE_LIMITS.exports+1}`,u.workspace_id,client,after,...sessionArgs());
  if(!await isOwner())throw h.err(403,'Sesiune indisponibilă.');
  return h.json({exports:rows.slice(0,EXPORT_EVIDENCE_LIMITS.exports).map(projection),next:rows.length>EXPORT_EVIDENCE_LIMITS.exports?rows[EXPORT_EVIDENCE_LIMITS.exports-1].id:null,limits:EXPORT_EVIDENCE_LIMITS});
 }
 const match=p.match(/^\/api\/export-evidence-control\/([A-Za-z0-9_-]{1,80})(?:\/(history))?$/);
 if(!match)throw h.err(p===base?405:404,'Operațiune inexistentă.');
 const [,id,suffix]=match;
 h.ok([...q.keys()].length===0,'Parametri nevalizi.');
 const lookup=()=>h.first(env,`SELECT e.id,e.workspace_id,e.client_id,substr(c.name,1,160) AS client_name,e.created_at,e.saga_state,CASE WHEN typeof(e.object_key)='text' AND instr(e.object_key,char(0))=0 AND length(e.object_key)<=256 THEN e.object_key END AS object_key,CASE WHEN typeof(e.document_ids)='text' AND instr(e.document_ids,char(0))=0 AND length(e.document_ids)<=10000 THEN e.document_ids END AS document_ids FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id WHERE e.id=? AND e.workspace_id=? AND ${ownerSession}`,id,u.workspace_id,...sessionArgs());
 const e=await lookup();if(!e)throw h.err(404,'Export inexistent.');
 if(suffix==='history'&&m==='GET'){
  const rows=await h.all(env,"SELECT id,version_no,revision,source_sha256,manifest_sha256,result_json,created_at FROM export_evidence_reviews WHERE export_id=? AND workspace_id=? AND client_id=? ORDER BY version_no DESC LIMIT "+(EXPORT_EVIDENCE_LIMITS.reviews+1),id,u.workspace_id,e.client_id);
  if(rows.length>EXPORT_EVIDENCE_LIMITS.reviews)throw h.err(409,'Istoric indisponibil.');
  if(!await isOwner())throw h.err(403,'Sesiune indisponibilă.');
  return h.json({versions:rows.map(reviewProjection),limit:EXPORT_EVIDENCE_LIMITS.reviews});
 }
 if(suffix||!['GET','POST'].includes(m))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'export-evidence-'+u.id);
 let b=null;
 if(m==='POST'){
  b=await readBoundedJSON(req,h.err,60000);
  h.ok(exact(b,['source_sha256','manifest_sha256','revision','results','confirm'])&&shaOk(b.source_sha256)&&shaOk(b.manifest_sha256)&&revOk(b.revision)&&b.confirm===true&&Array.isArray(b.results)&&b.results.length>0&&b.results.length<=EXPORT_EVIDENCE_LIMITS.documents&&b.results.every(r=>object(r)&&exact(r,['document_id','state','reference','note'])&&segment(r.document_id)&&states.includes(r.state)&&clean(r.reference)&&clean(r.note)&&(!['matched','rejected'].includes(r.state)||r.reference.length>0))&&new Set(b.results.map(x=>x.document_id)).size===b.results.length,'Confirmă rezultatul manual pentru fiecare identitate, fără dubluri; referința este obligatorie pentru regăsit sau respins.');
 }
 const d=await disclose(env,h,e);
 const latest=await lookup();
 if(!latest||latest.object_key!==e.object_key||latest.client_id!==e.client_id||latest.document_ids!==e.document_ids)throw h.err(409,'Metadatele lotului s-au schimbat.');
 if(!await isOwner())throw h.err(403,'Sesiune indisponibilă.');
 if(m==='GET'){
  if(d._storage_stamp)await assertOriginalCurrent(env,e.object_key,d._storage_stamp,h);
  if(!await isOwner())throw h.err(403,'Sesiune indisponibilă.');
  const {_snapshot,_manifest_json,_storage_stamp,...out}=d;return h.json(out)
 }
 if(!d.can_review||d.source_sha256!==b.source_sha256||d.manifest_sha256!==b.manifest_sha256||(d.review?.revision??null)!==b.revision)throw h.err(409,'Sursa, revizia sau limita de verificare s-a modificat. Reinspectează lotul.');
 h.ok(sameSet(d.manifest.intended_ids,b.results),'Rezultatul trebuie să conțină exact toate identitățile exportate.');
 const ordered=d.manifest.invoices.map(v=>b.results.find(r=>r.document_id===v.document_id)),result_json=JSON.stringify(ordered);
 const revision=h.uuid(),target=h.uuid(),version=(d.review?.version_no??0)+1;
 // This final HEAD narrows, but cannot remove, the non-atomic R2/D1 window.
 await assertOriginalCurrent(env,e.object_key,d._storage_stamp,h);
 const stmt=h.sql(env,`INSERT INTO export_evidence_reviews(id,workspace_id,client_id,export_id,version_no,revision,previous_revision,source_sha256,manifest_sha256,manifest_json,result_json,created_by)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${ownerSession}
 AND EXISTS(SELECT 1 FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id WHERE e.id=? AND e.workspace_id=? AND e.client_id=? AND e.object_key=? AND e.document_ids=?)
 AND (SELECT revision FROM export_evidence_reviews WHERE export_id=? AND workspace_id=? AND client_id=? ORDER BY version_no DESC LIMIT 1) IS ?
 AND (${metadataSQL})=?`,target,u.workspace_id,e.client_id,id,version,revision,b.revision,d.source_sha256,d.manifest_sha256,d._manifest_json,result_json,u.id,...sessionArgs(),id,u.workspace_id,e.client_id,e.object_key,e.document_ids,id,u.workspace_id,e.client_id,b.revision,JSON.stringify(d.manifest.intended_ids),u.workspace_id,e.client_id,d._snapshot);
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'export_evidence.review_saved',id);
 try{await env.DB.batch([stmt,audit])}catch(err){if(/export_evidence_|constraint failed/i.test(String(err.message)))throw h.err(409,'Revizia nu mai este disponibilă. Reinspectează lotul.');throw err}
 const saved=await h.first(env,'SELECT revision FROM export_evidence_reviews WHERE id=? AND workspace_id=? AND export_id=?',target,u.workspace_id,id);
 if(!saved||saved.revision!==revision)throw h.err(409,'Datele, revizia sau sesiunea s-au modificat.');
 return h.json({revision,version_no:version},201);
}
