// Owner-only lifecycle for independent manual uploads. Archived originals
// stay at the canonical R2 key. Permanent removal is staged and retryable.
import {dropCopy} from './original-copies.js';
import {controlDocumentPeriod} from './control-centre.js';
import {validPeriod} from './workflow.js';
import {canonicalRecoveryObjectKey} from './recovery-integrity-model.js';
import {readBoundedJSON,REQUEST_LIMITS} from './request-limits.js';
export const DOCUMENT_LIFECYCLE_COLUMNS=['id','workspace_id','client_id','uploader','source','kind','name','mime','object_key','sha256','status','data','raw_text','note','duplicate_key','anaf_id','created_at','updated_at','intake_period','bank_revision','client_correction'];
const cols=DOCUMENT_LIFECYCLE_COLUMNS.join(',');
const idOk=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const hashOk=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const exact=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===keys.length&&keys.every(k=>Object.hasOwn(b,k));
const reasons=new Set(['test','mistake','inactive']);
const actorGuard="EXISTS(SELECT 1 FROM sessions s JOIN users a ON a.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND a.workspace_id=? AND a.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=a.id))";
// Same guarded periods as 0109 archival deletion; the 0110 restore trigger
// independently repeats this test at the actual document INSERT.
const closedPeriodProblem='Perioada documentului este deja depusă, sigilată sau dosarul anual este pregătit. Restaurarea este blocată; originalul rămâne în arhivă.';
const closedPeriodSQL="EXISTS(SELECT 1 FROM monthly_packets p WHERE p.workspace_id=a.workspace_id AND p.client_id=a.client_id AND p.status='submitted' AND (p.period=a.intake_period OR p.period=substr(CASE WHEN json_valid(a.data) THEN json_extract(a.data,'$.date') END,1,7) OR (a.intake_period IS NULL AND (NOT json_valid(a.data) OR length(COALESCE(CASE WHEN json_valid(a.data) THEN json_extract(a.data,'$.date') END,''))<>10)))) OR EXISTS(SELECT 1 FROM work_month_seals p WHERE p.workspace_id=a.workspace_id AND p.client_id=a.client_id AND p.state='sealed' AND (p.period=a.intake_period OR p.period=substr(CASE WHEN json_valid(a.data) THEN json_extract(a.data,'$.date') END,1,7) OR (a.intake_period IS NULL AND (NOT json_valid(a.data) OR length(COALESCE(CASE WHEN json_valid(a.data) THEN json_extract(a.data,'$.date') END,''))<>10)))) OR EXISTS(SELECT 1 FROM work_annual_dossiers p WHERE p.workspace_id=a.workspace_id AND p.client_id=a.client_id AND p.state='prepared' AND (p.year=substr(a.intake_period,1,4) OR p.year=substr(CASE WHEN json_valid(a.data) THEN json_extract(a.data,'$.date') END,1,4) OR a.intake_period IS NULL))";
const periodClosed=async(env,h,d)=>!!await h.first(env,'SELECT 1 AS closed FROM archived_documents a WHERE a.id=? AND a.workspace_id=? AND a.client_id=? AND ('+closedPeriodSQL+')',d.id,d.workspace_id,d.client_id);
const journalReferenced=(env,h,row)=>h.first(env,"SELECT 1 AS linked FROM journal_drafts_source_view WHERE workspace_id=? AND client_id=? AND (source_document_id=? OR legacy_source_document_id=?) LIMIT 1",row.workspace_id,row.client_id,row.id,row.id);
const directAllow=r=>r&&r.source==='upload'&&r.anaf_id===null&&['invoice','receipt','z','other'].includes(r.kind)&&['image/jpeg','image/png','image/heic','image/webp','application/pdf'].includes(r.mime)&&['review','rejected','approved'].includes(r.status)&&(r.status!=='approved'||r.kind==='receipt')&&!!r.data&&canonicalRecoveryObjectKey('document',r)===r.object_key&&hashOk(r.sha256);
const purgeAllow=r=>{if(!r||!['test','mistake'].includes(r.archive_reason)||!['review','rejected','approved'].includes(r.status))return false;if(r.status!=='approved')return true;try{const d=JSON.parse(r.data);return r.kind==='receipt'&&(d.total==null||d.total===0);}catch{return false}};
const publicArchive=r=>({id:r.id,client_id:r.client_id,client_name:r.client_name,name:r.name,kind:r.kind,status:r.status,created_at:r.created_at,intake_period:r.intake_period,archived_at:r.archived_at,reason:r.archive_reason,revision:r.archive_revision,state:r.lifecycle_state,can_purge:purgeAllow(r)});
const contentStamp=(h,r)=>h.sha(JSON.stringify(DOCUMENT_LIFECYCLE_COLUMNS.map(k=>r[k])));
const select=table=>'SELECT d.*,c.name AS client_name FROM '+table+' d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.id=? AND d.workspace_id=?';
const monthQuery="SELECT d.*,c.name AS client_name,"+controlDocumentPeriod('d')+" AS work_period FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.id=? AND d.workspace_id=?";
const blockError='Documentul nu poate fi mutat: este protejat, asociat unui flux, unui dosar depus sau unei dovezi, ori s-a modificat. Nu s-a efectuat nicio schimbare.';

async function original(env,h,row,{allowMissing=false}={}){
 const key=canonicalRecoveryObjectKey('document',row);
 if(!key||key!==row.object_key||!hashOk(row.sha256))throw h.err(409,'Referința originalului este nevalidă.');
 const o=await env.FILES.get(key);
 if(!o){if(allowMissing)return null;throw h.err(409,'Original indisponibil. Nu se modifică documentul.');}
 const bytes=new Uint8Array(await o.arrayBuffer());
 if(!bytes.length||bytes.length>10_000_000||await h.sha(bytes)!==row.sha256)throw h.err(409,'Originalul nu poate fi verificat. Nu se modifică documentul.');
 return {key,bytes};
}
export async function handleDocumentLifecycle(req,env,u,h){
 const url=new URL(req.url),p=url.pathname;if(!p.startsWith('/api/document-lifecycle'))return null;
 const route=p.match(/^\/api\/document-lifecycle(?:\/([a-f0-9-]+)(?:\/(preview|archive|restore|purge|file|month))?)?$/);
 if(!route||(route[1]&&!idOk(route[1])))throw h.err(404,'Rută indisponibilă.');
 h.accountant(u);const token=h.tokenFrom(req);if(!token)throw h.err(401,'Sesiune invalidă.');
 const session=await h.sha(token);let operationTime=h.now();const actorArgs=()=>[session,u.id,operationTime,u.workspace_id];
 const owner=async()=>{if(!await h.first(env,'SELECT 1 AS allowed WHERE '+actorGuard,...actorArgs()))throw h.err(403,'Doar proprietarul cabinetului are acces.');};
 await owner();const [_,id,op]=route,m=req.method;
 if(!id){
  if(m!=='GET')throw h.err(405,'Metodă nepermisă.');
  const q=url.searchParams,client=q.get('client')??'',before=q.get('before')??'',beforeId=q.get('before_id')??'';
  h.ok([...q.keys()].every(k=>['client','before','before_id'].includes(k)&&q.getAll(k).length===1)&&(!client||idOk(client))&&(!before&&!beforeId||/^20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(before)&&idOk(beforeId)),'Filtru nevalid.');
  if(client)await h.checkClient(env,u,client);
  const rows=await h.all(env,"SELECT d.id,d.client_id,d.name,d.kind,d.status,d.created_at,d.intake_period,d.archived_at,d.archive_reason,d.archive_revision,d.lifecycle_state,CASE WHEN json_valid(d.data) THEN json_object('total',json_extract(d.data,'$.total')) ELSE NULL END AS data,c.name AS client_name FROM archived_documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND "+actorGuard+(client?' AND d.client_id=?':'')+(before?' AND (d.archived_at<? OR (d.archived_at=? AND d.id<?))':'')+' ORDER BY d.archived_at DESC,d.id DESC LIMIT 51',u.workspace_id,...actorArgs(),...(client?[client]:[]),...(before?[before,before,beforeId]:[]));
  const page=rows.slice(0,50),last=page.at(-1);return h.json({documents:page.map(publicArchive),next:rows.length>50?{before:last.archived_at,before_id:last.id}:null});
 }
 if(url.search)throw h.err(400,'Parametri nevalizi.');
 if(op==='preview'){
  if(m!=='GET')throw h.err(405,'Metodă nepermisă.');
  const d=await h.first(env,select('documents')+' AND '+actorGuard,id,u.workspace_id,...actorArgs());if(!d)throw h.err(404,'Document inexistent.');
  return h.json({id:d.id,name:d.name,client_id:d.client_id,client_name:d.client_name,kind:d.kind,status:d.status,eligible:directAllow(d)&&!await journalReferenced(env,h,d),revision:await contentStamp(h,d)});
 }
 if(op==='month'&&m==='GET'){
  const d=await h.first(env,monthQuery+' AND '+actorGuard,id,u.workspace_id,...actorArgs());
  if(!d)throw h.err(404,'Document inexistent.');
  if(!directAllow(d)||d.status!=='review'||await journalReferenced(env,h,d))throw h.err(409,blockError);
  return h.json({name:d.name,client_id:d.client_id,client_name:d.client_name,work_period:d.work_period,revision:await contentStamp(h,d)});
 }
 if(op==='month'){
  if(m!=='POST')throw h.err(405,'Metodă nepermisă.');
  const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.json);
  h.ok(exact(b,['revision','period','reason','confirm'])&&hashOk(b.revision)&&validPeriod(b.period)&&b.confirm===true&&
   ['wrong_month','late_delivery','missing_month'].includes(b.reason),'Confirmă luna, motivul și versiunea actului.');
  const d=await h.first(env,monthQuery+' AND '+actorGuard,id,u.workspace_id,...actorArgs());
  if(!d)throw h.err(404,'Document inexistent.');
  if(!directAllow(d)||d.status!=='review'||b.period===d.work_period||b.revision!==await contentStamp(h,d))throw h.err(409,blockError);
  await original(env,h,d);operationTime=h.now();
  const guard=DOCUMENT_LIFECYCLE_COLUMNS.map(k=>k+' IS ?').join(' AND ');
  try{
   const result=await env.DB.batch([
    h.sql(env,"UPDATE documents SET intake_period=?,updated_at=CURRENT_TIMESTAMP WHERE "+guard+' AND '+actorGuard,b.period,...DOCUMENT_LIFECYCLE_COLUMNS.map(k=>d[k]),...actorArgs()),
    h.sql(env,`INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'document.month_changed',?,? WHERE changes()=1`,
     h.uuid(),u.workspace_id,u.id,id,JSON.stringify({from:d.work_period,to:b.period,reason:b.reason}))
   ]);
   if(!result[0].meta.changes)throw h.err(409,blockError);
  }catch(error){if(/document_month_protected|constraint failed/i.test(error.message))throw h.err(409,blockError);throw error}
  return h.json({id,period:b.period});
 }
 if(op==='archive'){
  if(m!=='POST')throw h.err(405,'Metodă nepermisă.');
  const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.json);
  h.ok(exact(b,['revision','reason','confirm'])&&hashOk(b.revision)&&reasons.has(b.reason)&&b.confirm===true,'Confirmă motivul și versiunea documentului.');
  const d=await h.first(env,select('documents')+' AND '+actorGuard,id,u.workspace_id,...actorArgs());if(!d)throw h.err(404,'Document inexistent.');
  if(!directAllow(d)||await journalReferenced(env,h,d)||await contentStamp(h,d)!==b.revision)throw h.err(409,blockError);
  await original(env,h,d);operationTime=h.now();
  const revision=h.uuid(),auditId=h.uuid(),snapshot=DOCUMENT_LIFECYCLE_COLUMNS.map(k=>d[k]);
  try{await env.DB.batch([
    h.sql(env,'INSERT INTO archived_documents('+cols+',archive_actor,archive_reason,archive_revision,seen_json) SELECT '+DOCUMENT_LIFECYCLE_COLUMNS.map(k=>'d.'+k).join(',')+",?,?,?,COALESCE((SELECT json_group_array(json_object('workspace_id',r.workspace_id,'user_id',r.user_id,'seen_at',r.seen_at)) FROM client_activity_document_reads r WHERE r.document_id=d.id),'[]') FROM documents d WHERE "+DOCUMENT_LIFECYCLE_COLUMNS.map(k=>'d.'+k+' IS ?').join(' AND ')+' AND '+actorGuard,u.id,b.reason,revision,...snapshot,...actorArgs()),
    h.sql(env,"DELETE FROM documents WHERE id=? AND workspace_id=? AND EXISTS(SELECT 1 FROM archived_documents a WHERE a.id=documents.id AND a.workspace_id=documents.workspace_id AND a.archive_revision=?) AND "+actorGuard,id,u.workspace_id,revision,...actorArgs()),
    h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM archived_documents a WHERE a.id=? AND a.workspace_id=? AND a.archive_revision=?) AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=? AND d.workspace_id=?)",auditId,u.workspace_id,u.id,'document.archived',id,b.reason,id,u.workspace_id,revision,id,u.workspace_id)
  ]);}catch{throw h.err(409,blockError);}
  if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND target=?',auditId,u.workspace_id,id))throw h.err(409,blockError);
  return h.json({ok:true,state:'archived'});
 }
 const d=await h.first(env,select('archived_documents')+' AND '+actorGuard,id,u.workspace_id,...actorArgs());if(!d)throw h.err(404,'Document inexistent în arhivă.');
 if(!op){if(m!=='GET')throw h.err(405,'Metodă nepermisă.');return h.json({document:publicArchive(d)});}
 if(op==='file'){
  if(m!=='GET')throw h.err(405,'Metodă nepermisă.');if(d.lifecycle_state!=='archived')throw h.err(409,'Ștergere în curs. Originalul nu mai este disponibil.');
  const o=await original(env,h,d);operationTime=h.now();await owner();
  if(!await h.first(env,"SELECT id FROM archived_documents WHERE id=? AND workspace_id=? AND archive_revision=? AND lifecycle_state='archived'",id,u.workspace_id,d.archive_revision))throw h.err(409,'Documentul s-a modificat.');
  return new Response(o.bytes,{headers:{'Content-Type':d.mime,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(d.name),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.json);
 if(op==='restore'){
  h.ok(exact(b,['revision','confirm'])&&idOk(b.revision)&&b.confirm===true,'Confirmă restaurarea.');
  if(d.lifecycle_state!=='archived'||d.archive_revision!==b.revision)throw h.err(409,'Documentul s-a modificat.');
  if(await periodClosed(env,h,d))throw h.err(409,closedPeriodProblem);
  await original(env,h,d);operationTime=h.now();
  const exactArchive="a.id=? AND a.workspace_id=? AND a.archive_revision=? AND a.lifecycle_state='archived'",args=[id,u.workspace_id,b.revision],auditId=h.uuid();
  try{await env.DB.batch([
   h.sql(env,'INSERT INTO documents('+cols+') SELECT '+DOCUMENT_LIFECYCLE_COLUMNS.map(k=>'a.'+k).join(',')+' FROM archived_documents a WHERE '+exactArchive+' AND '+actorGuard+" AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=a.id OR (d.client_id=a.client_id AND (d.sha256=a.sha256 OR (a.duplicate_key IS NOT NULL AND d.duplicate_key=a.duplicate_key AND d.kind=a.kind AND d.status IN ('approved','exported') AND a.status='approved'))))",...args,...actorArgs()),
   h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",auditId,u.workspace_id,u.id,'document.restored',id),
   h.sql(env,"INSERT INTO client_activity_document_reads(workspace_id,user_id,document_id,seen_at) SELECT a.workspace_id,json_extract(j.value,'$.user_id'),a.id,json_extract(j.value,'$.seen_at') FROM archived_documents a JOIN documents d ON d.id=a.id AND d.workspace_id=a.workspace_id JOIN json_each(a.seen_json) j JOIN users v ON v.id=json_extract(j.value,'$.user_id') AND v.workspace_id=a.workspace_id WHERE "+exactArchive+" AND EXISTS(SELECT 1 FROM audit WHERE id=? AND workspace_id=a.workspace_id AND target=a.id) AND json_extract(j.value,'$.workspace_id')=a.workspace_id",...args,auditId),
   h.sql(env,"DELETE FROM archived_documents WHERE id=? AND workspace_id=? AND archive_revision=? AND lifecycle_state='archived' AND EXISTS(SELECT 1 FROM audit WHERE id=? AND workspace_id=archived_documents.workspace_id AND target=archived_documents.id) AND "+actorGuard,...args,auditId,...actorArgs())
  ]);}catch(e){if(String(e.message).includes('document_lifecycle_restore_period_closed'))throw h.err(409,closedPeriodProblem);throw h.err(409,'Restaurarea nu este posibilă: originalul sau referințele se suprapun cu un act existent. Arhiva este păstrată.');}
  if(!await h.first(env,"SELECT id FROM audit WHERE id=? AND workspace_id=? AND target=? AND NOT EXISTS(SELECT 1 FROM archived_documents a WHERE a.id=? AND a.workspace_id=? AND a.archive_revision=?)",auditId,u.workspace_id,id,id,u.workspace_id,b.revision))throw h.err(409,'Un document identic există deja sau actul s-a modificat. Arhiva este păstrată.');
  return h.json({ok:true,state:'active'});
 }
 if(op==='purge'){
  h.ok(exact(b,['revision','confirm','typed'])&&idOk(b.revision)&&b.confirm===true&&b.typed==='STERGE DEFINITIV','Confirmă expres ștergerea definitivă.');
  if(!purgeAllow(d)||d.archive_revision!==b.revision)throw h.err(409,'Doar actele de test sau încărcate din greșeală, fără date contabile aprobate, se pot șterge definitiv.');
  const item=await original(env,h,d,{allowMissing:d.lifecycle_state==='deleting'}),key=canonicalRecoveryObjectKey('document',d);operationTime=h.now();
  if(d.lifecycle_state==='archived'){
   const r=await h.first(env,"UPDATE archived_documents SET lifecycle_state='deleting' WHERE id=? AND workspace_id=? AND archive_revision=? AND lifecycle_state='archived' AND "+actorGuard+' RETURNING id',id,u.workspace_id,b.revision,...actorArgs());
   if(!r)throw h.err(409,'Documentul s-a modificat. Începe din nou.');
  }
  operationTime=h.now();await owner();
  // Staged state is durable before R2 removal, so failure is explicitly
  // retryable and restore/download cannot race with irreversible deletion.
  try{if(item)await env.FILES.delete(key);if(await env.FILES.get(key))throw Error('still present');await dropCopy(env,h,key);}
  catch{throw h.err(503,'Ștergerea originalului nu a putut fi confirmată. Actul este marcat „Ștergere în curs”; reîncearcă explicit din arhivă.');}
  try{operationTime=h.now();const auditId=h.uuid();await env.DB.batch([
    h.sql(env,"INSERT INTO document_purge_tombstones(id,workspace_id,client_id,actor) SELECT id,workspace_id,client_id,? FROM archived_documents WHERE id=? AND workspace_id=? AND archive_revision=? AND lifecycle_state='deleting' AND "+actorGuard+' ON CONFLICT(id) DO NOTHING',u.id,id,u.workspace_id,b.revision,...actorArgs()),
    h.sql(env,"DELETE FROM archived_documents WHERE id=? AND workspace_id=? AND archive_revision=? AND lifecycle_state='deleting' AND EXISTS(SELECT 1 FROM document_purge_tombstones t WHERE t.id=archived_documents.id AND t.workspace_id=archived_documents.workspace_id) AND "+actorGuard,id,u.workspace_id,b.revision,...actorArgs()),
    h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",auditId,u.workspace_id,u.id,'document.purged',id)
   ]);if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND target=?',auditId,u.workspace_id,id))throw Error('staged');}
  catch{throw h.err(503,'Originalul nu mai este disponibil, dar finalizarea registrului nu a fost confirmată. Reîncearcă explicit din arhivă.');}
  return h.json({ok:true,state:'purged'});
 }
 throw h.err(404,'Rută indisponibilă.');
}
