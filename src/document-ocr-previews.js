import {readBoundedJSON} from './request-limits.js';
export const OCR_PREVIEW_ENGINE='local-neural-v1';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const prefix='/api/accountant/ocr-previews';
const leaseSeconds=600;
const media="d.mime IN ('application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif')";
const eligible=`d.source='upload' AND d.status='review' AND d.kind IN ('invoice','receipt','z') AND ${media}
 AND CASE WHEN json_valid(d.data) THEN (json_type(d.data)='object' AND (COALESCE(d.raw_text,'')='' OR COALESCE(json_extract(d.data,'$.number'),'')='' OR COALESCE(json_extract(d.data,'$.date'),'')='' OR json_extract(d.data,'$.total') IS NULL OR json_extract(d.data,'$.total')=0)) ELSE 0 END`;
const sameSource='p.workspace_id=d.workspace_id AND p.client_id=d.client_id AND p.source_sha=d.sha256 AND p.kind=d.kind AND p.engine=?';
const guard=`EXISTS(SELECT 1 FROM sessions s JOIN users a ON a.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND a.workspace_id=? AND a.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=a.id))`;
export async function handleDocumentOcrPreviews(req,env,u,h){
 const url=new URL(req.url),p=url.pathname;if(p!==prefix+'/claim'&&p!==prefix+'/result'&&!p.startsWith(prefix+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);h.ok(!url.search,'Filtre nepermise.');
 const token=h.tokenFrom(req);if(!token)throw h.err(401,'Sesiune invalidă.');const session=await h.sha(token),stamp=h.now(),args=[session,u.id,stamp,u.workspace_id];
 if(p===prefix+'/claim'&&req.method==='POST'){
  const b=await readBoundedJSON(req,h.err,2048);h.ok(b&&Object.keys(b).length===0,'Cerere invalidă.');
  const lease=h.uuid();
  // Atomic claim: one live job per cabinet, no duplicate active recognitions.
  // An expired lease can be recovered up to three times; results are bound to
  // the original immutable hash and the exact live accountant session.
  const result=await h.first(env,`INSERT INTO document_ocr_previews(document_id,workspace_id,client_id,source_sha,kind,engine,state,attempts,lease,lease_actor,lease_session,lease_until)
   SELECT d.id,d.workspace_id,d.client_id,d.sha256,d.kind,?,'processing',1,?,?,?,? FROM documents d
   LEFT JOIN document_ocr_previews p ON p.document_id=d.id
   WHERE d.workspace_id=? AND ${eligible} AND ${guard}
   AND NOT EXISTS(SELECT 1 FROM document_ocr_previews busy JOIN documents bd ON bd.id=busy.document_id AND bd.workspace_id=busy.workspace_id
     WHERE busy.workspace_id=d.workspace_id AND busy.state='processing' AND busy.lease_until>? AND bd.status='review')
   AND (p.document_id IS NULL OR NOT(${sameSource}) OR (p.state='processing' AND p.lease_until<=? AND p.attempts<3))
   ORDER BY d.created_at DESC,d.rowid DESC LIMIT 1
   ON CONFLICT(document_id) DO UPDATE SET workspace_id=excluded.workspace_id,client_id=excluded.client_id,source_sha=excluded.source_sha,kind=excluded.kind,engine=excluded.engine,
   attempts=CASE WHEN document_ocr_previews.source_sha=excluded.source_sha AND document_ocr_previews.kind=excluded.kind AND document_ocr_previews.engine=excluded.engine THEN document_ocr_previews.attempts+1 ELSE 1 END,
   state='processing',lease=excluded.lease,lease_actor=excluded.lease_actor,lease_session=excluded.lease_session,lease_until=excluded.lease_until,raw_text=NULL,finished_at=NULL
   RETURNING document_id`,OCR_PREVIEW_ENGINE,lease,u.id,session,stamp+leaseSeconds,u.workspace_id,...args,stamp,OCR_PREVIEW_ENGINE,stamp);
  if(!result)return h.json({job:null});
  const d=await h.first(env,`SELECT d.id,d.kind,d.name FROM documents d JOIN document_ocr_previews p ON p.document_id=d.id AND ${sameSource} WHERE p.lease=? AND p.lease_session=? AND d.workspace_id=? AND d.status='review'`,OCR_PREVIEW_ENGINE,lease,session,u.workspace_id);
  return h.json({job:d?{...d,lease}:null});
 }
 if(p===prefix+'/result'&&req.method==='POST'){
  const b=await readBoundedJSON(req,h.err,420000);
  h.ok(b&&uuid(b.document_id)&&uuid(b.lease)&&['ready','unreadable','retry'].includes(b.state)&&Object.keys(b).every(k=>['document_id','lease','state','text'].includes(k))&&(b.state==='ready'?typeof b.text==='string'&&b.text.trim().length>0&&b.text.length<=100000:b.text===undefined),'Rezultat OCR invalid.');
  const set=b.state==='retry'?'lease_until=?':'state=?,raw_text=?,finished_at=CURRENT_TIMESTAMP,lease=NULL,lease_actor=NULL,lease_session=NULL,lease_until=NULL';
  const values=b.state==='retry'?[stamp-1]:[b.state,b.state==='ready'?b.text:null];
  const r=await h.first(env,`UPDATE document_ocr_previews SET ${set}
    WHERE document_id=? AND workspace_id=? AND lease=? AND lease_actor=? AND lease_session=? AND lease_until>? AND state='processing' AND engine=?
    AND ${guard} AND EXISTS(SELECT 1 FROM documents d WHERE d.id=document_ocr_previews.document_id AND d.workspace_id=document_ocr_previews.workspace_id AND d.client_id=document_ocr_previews.client_id AND d.sha256=document_ocr_previews.source_sha AND d.kind=document_ocr_previews.kind AND d.status='review')
    RETURNING document_id`,...values,b.document_id,u.workspace_id,b.lease,u.id,session,stamp,OCR_PREVIEW_ENGINE,...args);
  if(!r)throw h.err(409,'Documentul, sesiunea sau citirea s-au modificat.');return h.json({ok:true});
 }
 const id=p.slice(prefix.length+1);
 if(req.method==='GET'&&uuid(id)){
  const row=await h.first(env,`SELECT d.status,p.state,p.raw_text,p.lease_until,p.attempts FROM documents d LEFT JOIN document_ocr_previews p ON p.document_id=d.id AND ${sameSource} WHERE d.id=? AND d.workspace_id=? AND ${guard}`,OCR_PREVIEW_ENGINE,id,u.workspace_id,...args);
  if(!row)throw h.err(404,'Document indisponibil.');
  if(row.status!=='review')return h.json({state:'unavailable'});
  if(row.state==='ready')return h.json({state:'ready',text:row.raw_text});
  // Interrupted attempts say nothing about the photo; only a finished reading may call it unreadable.
  return h.json({state:row.state==='unreadable'?'unreadable':row.state==='processing'&&row.lease_until>stamp?'processing':'pending'});
 }
 return h.json({error:'Metodă nepermisă.'},405);
}
