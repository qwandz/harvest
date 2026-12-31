// Private owner-only grant preparation. No external fetch, file reads, submission or funding decision.
import {GRANT_PACK_MAX_FILES,GRANT_PACK_MAX_BYTES,grantPackPath,grantPackEtag,grantPackSize} from './grant-pack-common.js';
import {assessGrantMatch} from './grant-match-evidence.js';
import {readBoundedJSON} from './request-limits.js';
import {accountingDay,validDueDate} from './workflow.js';
import {validateGrantStudio,calculateGrantStudio,grantStudioEvidenceIds} from './grant-studio-model.js';
const BASE='/api/grant-studio';
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
const activeReview="EXISTS(SELECT 1 FROM grant_reviews r JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id WHERE r.id=? AND r.workspace_id=? AND r.client_id=? AND r.revision=? AND r.archived_at IS NULL)";
const eligibleDoc="d.status IN ('review','approved','exported','rejected') AND d.kind IN ('invoice','receipt','z','bank','other') AND d.object_key=d.workspace_id||'/'||d.client_id||'/'||d.id AND length(d.sha256)=64 AND d.sha256 NOT GLOB '*[^a-f0-9]*'";
// Actual stored original metadata drives freshness, including bank_revision for same-second edits.
// Owner-only file index shows the original filename; stamps, object keys, raw data and contents never leave this API. Frozen export omits filenames.
const stamp="json_array(d.id,d.workspace_id,d.client_id,d.uploader,d.source,d.kind,d.name,d.mime,d.object_key,d.sha256,d.status,d.note,d.duplicate_key,d.anaf_id,d.created_at,d.updated_at,d.bank_revision,d.intake_period,d.client_correction)";
const sourceCols="d.id AS document_id,d.name,d.mime,d.object_key,d.kind,d.status,d.sha256 AS source_hash,"+stamp+" AS source_stamp";
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const segment=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===keys.length&&keys.every(k=>Object.hasOwn(b,k));
const scopeCols='review_id,workspace_id,client_id,review_revision,revision,data,evidence,frozen,created_at,updated_at';
const publicSource=async(h,d)=>({document_id:d.document_id,name:String(d.name||'Document '+d.document_id.slice(0,8)).slice(0,240),kind:d.kind,status:d.status,source_hash:d.source_hash,source_version:await h.sha(d.source_stamp)});
const toRecord=r=>r?{review_revision:r.review_revision,revision:r.revision,data:JSON.parse(r.data),evidence:JSON.parse(r.evidence),frozen:r.frozen===null?null:JSON.parse(r.frozen),created_at:r.created_at,updated_at:r.updated_at}:null;
const label='Dosar de pregătire internă; nu este decizie de eligibilitate, cerere depusă, promisiune de finanțare sau validare oficială.';
const evidenceShape=e=>Array.isArray(e)&&e.length<=40&&e.every(x=>exact(x,['document_id','source_hash','source_version'])&&uuid(x.document_id)&&hash(x.source_hash)&&hash(x.source_version))&&new Set(e.map(x=>x.document_id)).size===e.length;
const refsMatch=(data,evidence)=>{const ids=grantStudioEvidenceIds(data);return ids.length===evidence.length&&ids.every(id=>evidence.some(e=>e.document_id===id));};
// A single bound JSON value supplies the per-document stamp. This avoids D1 parameter limits,
// and the statement checks *all* original metadata at the very instant of the CAS write.
const documentGuard="NOT EXISTS(SELECT 1 FROM json_each(?) e WHERE NOT EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=json_extract(e.value,'$.document_id') AND d.sha256=json_extract(e.value,'$.source_hash') AND "+eligibleDoc+" AND "+stamp+"=json_extract(e.value,'$.source_stamp')))";
export async function handleGrantStudio(req,env,u,h){
 const {pathname:p,searchParams:q}=new URL(req.url),m=req.method;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const sessionHash=await h.sha(h.tokenFrom(req)),sa=()=>[sessionHash,u.id,h.now(),u.workspace_id];
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS active WHERE '+ownerGuard,...sa()))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');};
 const reply=async(value,status=200,headers={})=>{await live();return h.json(value,status,headers)};
 const strict=keys=>h.ok([...q.keys()].every(k=>keys.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
 async function scoped(client,review){
  h.ok(segment(client)&&uuid(review),'Alege firma și fișa existentă.');
  await h.checkClient(env,u,client);
  const scope=[review,u.workspace_id,client];
  const row=await h.first(env,'SELECT id,revision,title,source_url,deadline,archived_at,checklist FROM grant_reviews WHERE id=? AND workspace_id=? AND client_id=?',...scope);
  if(!row)throw h.err(404,'Fișă inexistentă.');
  const stored=await h.first(env,'SELECT '+scopeCols+' FROM grant_studio WHERE review_id=? AND workspace_id=? AND client_id=?',...scope);
  const match=await h.first(env,'SELECT revision,review_revision,data FROM grant_match_evidence WHERE review_id=? AND workspace_id=? AND client_id=?',...scope);
  return {scope,review:row,match,stored,record:toRecord(stored)};
 }
 async function evidenceRows(client,evidence){
  if(!evidence.length)return [];
  const ids=JSON.stringify(evidence.map(e=>e.document_id));
  return h.all(env,'SELECT '+sourceCols+" FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND "+eligibleDoc+" AND d.id IN (SELECT value FROM json_each(?))",u.workspace_id,client,ids);
 }
 async function evidenceCheck(client,evidence){
  const rows=await evidenceRows(client,evidence),stamps=[],sources=[],stale=[];
  for(const item of evidence){
   const row=rows.find(r=>r.document_id===item.document_id);
   if(!row||row.source_hash!==item.source_hash||await h.sha(row.source_stamp)!==item.source_version){stale.push(item.document_id);continue;}
   stamps.push({document_id:row.document_id,source_hash:row.source_hash,source_stamp:row.source_stamp,object_key:row.object_key});
   sources.push(await publicSource(h,row));
  }
  return {stamps,sources,stale};
 }
 function matchGate(data,review,match){
  const assessment=assessGrantMatch(review,match);
  if(assessment.status!=='recommend_prepare')return false;
  try{const d=JSON.parse(match.data),g=data.budget.guide;return d.guide_url===g.url&&d.guide_version===g.version&&d.source_checked_on===g.reviewedDate;}catch{return false}
 }
 function assessed(record,review,match,stale){
  if(!record)return null;
  if(record.frozen)return record.frozen.readiness;
  const readiness=calculateGrantStudio(record.data);
  const readinessIssues=[...readiness.readinessIssues];
  if(review.archived_at||review.revision!==record.review_revision)readinessIssues.push('Fișa de analiză a fost modificată sau arhivată.');
  if(!matchGate(record.data,review,match))readinessIssues.push('Potrivirea documentată trebuie să fie actuală și să aibă același ghid, versiune și dată.');
  if(stale.length)readinessIssues.push('Metadatele dovezilor s-au modificat; selectează din nou.');
  return {...readiness,readyToFreeze:readiness.readyToFreeze&&!review.archived_at&&review.revision===record.review_revision&&!stale.length&&matchGate(record.data,review,match),readinessIssues};
 }
 async function view(s){
  const evidence_stale=s.record?(await evidenceCheck(s.scope[2],s.record.evidence)).stale:[];
  const {checklist,...publicReview}=s.review;
  const submissions=s.record?.frozen?await h.all(env,'SELECT submitted_on,place,number,created_at FROM grant_submissions WHERE review_id=? AND workspace_id=? AND client_id=? ORDER BY created_at,id',...s.scope):[];
  return {review:publicReview,record:s.record,submissions,readiness:assessed(s.record,s.review,s.match,evidence_stale),evidence_stale,review_stale:!!s.record&&(s.review.revision!==s.record.review_revision||!!s.review.archived_at||!!s.record.frozen&&(s.record.frozen.match_revision!==s.match?.revision||!matchGate(s.record.data,s.review,s.match))),notice:label};
 }
 // The packet is never written to R2. Its preview and each original are
 // independently revalidated against the immutable frozen scope and current evidence.
 function packGate(s,revision){
  const f=s.record?.frozen;
  if(!f||!uuid(revision)||s.record.revision!==revision||f.frozen_revision!==revision||
     s.review.archived_at||s.review.revision!==s.record.review_revision||
     f.review?.revision!==s.review.revision||f.match_revision!==s.match?.revision||
     !f.readiness?.readyToFreeze||!matchGate(s.record.data,s.review,s.match))
   throw h.err(409,'Pachetul actual nu este disponibil: revizia, apelul sau potrivirea s-a modificat. Manifestul istoric rămâne disponibil; creează o fișă nouă dacă ghidul s-a schimbat.');
  const e=s.record.evidence;
  if(!evidenceShape(e)||!refsMatch(s.record.data,e)||!Array.isArray(f.evidence)||f.evidence.length!==e.length||
     !e.every(x=>f.evidence.some(y=>x.document_id===y.document_id&&x.source_hash===y.source_hash&&x.source_version===y.source_version)))
   throw h.err(409,'Dovezile sigilate sunt incomplete sau nevalide.');
  return e;
 }
 async function packRows(s,revision){
  const e=packGate(s,revision);
  if(!e.length||e.length>GRANT_PACK_MAX_FILES)throw h.err(413,'Pachetul local este limitat la 20 de originale și 20 MiB. Descarcă manifestul istoric și consultă originalele individual.');
  const rows=await evidenceRows(s.scope[2],e);
  if(rows.length!==e.length)throw h.err(409,'Un original sigilat nu mai este disponibil.');
  for(const x of e){
   const row=rows.find(y=>y.document_id===x.document_id);
   if(!row||row.source_hash!==x.source_hash||await h.sha(row.source_stamp)!==x.source_version)
    throw h.err(409,'Metadatele unui original sigilat s-au modificat. Nu se creează pachetul.');
  }
  return rows.sort((a,b)=>a.document_id.localeCompare(b.document_id));
 }
 async function packPreview(s,revision){
  const rows=await packRows(s,revision),files=[];
  let total=0;
  // Stay below the six simultaneously waiting connection limit.
  for(let i=0;i<rows.length;i+=4){
   const group=rows.slice(i,i+4),heads=await Promise.all(group.map(x=>env.FILES.head(x.object_key)));
   for(let j=0;j<group.length;j++){
    const row=group[j],o=heads[j];
    if(!o)throw h.err(409,'Un original sigilat lipsește din stocarea privată.');
    if(!grantPackSize(o.size)||!grantPackEtag(o.etag))throw h.err(413,'Un original depășește limita locală sau are metadate de stocare indisponibile.');
    total+=o.size;
    if(total>GRANT_PACK_MAX_BYTES)throw h.err(413,'Pachetul depășește 20 MiB. Descarcă manifestul istoric și consultă originalele individual.');
    files.push({...await publicSource(h,row),mime:row.mime,path:grantPackPath(row.document_id,row.mime),size:o.size,etag:o.etag});
   }
  }
  // Check the same immutable review, match and metadata after asynchronous HEADs.
  const fresh=await scoped(s.scope[2],s.scope[0]);await packRows(fresh,revision);
  const firm=await h.first(env,'SELECT id,name,cui FROM clients WHERE id=? AND workspace_id=?',fresh.scope[2],u.workspace_id);
  if(!firm)throw h.err(409,'Firma nu mai este disponibilă.');
  return {schema:1,revision,firm:{id:firm.id,name:String(firm.name),cui:String(firm.cui)},manifest:fresh.record.frozen,match:JSON.parse(fresh.match.data),legacy_checklist:JSON.parse(fresh.review.checklist),files,total_bytes:total,max_files:GRANT_PACK_MAX_FILES,max_bytes:GRANT_PACK_MAX_BYTES};
 }
 await live();
 if(p===BASE+'/pack-preview'){
  if(m!=='GET')throw h.err(405,'Metodă nepermisă.');
  strict(['client','review','revision']);await h.limit(req,env,'grant-pack-preview-'+u.workspace_id);
  const s=await scoped(q.get('client'),q.get('review'));
  return reply(await packPreview(s,q.get('revision')));
 }
 if(p===BASE+'/pack-file'){
  if(m!=='POST')throw h.err(405,'Metodă nepermisă.');
  strict([]);await h.limit(req,env,'grant-pack-file-'+u.workspace_id);
  const b=await readBoundedJSON(req,h.err,4000);
  h.ok(exact(b,['client','review','revision','document_id','etag','size','confirm'])&&b.confirm===true&&uuid(b.document_id)&&grantPackEtag(b.etag)&&grantPackSize(b.size),'Confirmă originalul și previzualizarea pachetului.');
  const s=await scoped(b.client,b.review),rows=await packRows(s,b.revision),row=rows.find(x=>x.document_id===b.document_id);
  if(!row)throw h.err(404,'Originalul nu aparține pachetului sigilat.');
  const o=await env.FILES.get(row.object_key,{onlyIf:{etagMatches:b.etag}});
  if(!o||!o.body||o.etag!==b.etag||o.size!==b.size){await o?.body?.cancel();throw h.err(409,'Originalul s-a modificat după previzualizare.');}
  // Revalidate after obtaining the conditional R2 body before exposing bytes.
  try{const fresh=await scoped(b.client,b.review);await packRows(fresh,b.revision);await live();}
  catch(e){await o.body.cancel();throw e;}
  return new Response(o.body,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(o.size),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'attachment; filename="'+grantPackPath(row.document_id,row.mime).split('/')[1]+'"'}});
 }
 if(m==='GET'){
  strict(p===BASE+'/documents'?['client','review','offset']:['client','review']);
  if(![BASE,BASE+'/documents',BASE+'/export'].includes(p))throw h.err(404,'Acțiune inexistentă.');
  const s=await scoped(q.get('client'),q.get('review'));
  if(p===BASE)return reply(await view(s));
  if(p===BASE+'/documents'){
   const offset=q.get('offset')??'0';h.ok(/^\d{1,6}$/.test(offset)&&Number(offset)<=100000,'Pagină nevalidă.');
   const rows=await h.all(env,'SELECT '+sourceCols+' FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND '+eligibleDoc+' ORDER BY d.id LIMIT 26 OFFSET ?',u.workspace_id,s.scope[2],Number(offset));
   return reply({documents:await Promise.all(rows.slice(0,25).map(r=>publicSource(h,r))),next:rows.length>25?Number(offset)+25:null});
  }
  if(!s.record?.frozen)throw h.err(409,'Finalizează și fixează mai întâi instantaneul intern.');
  // Export only the frozen private JSON, without original contents, names or paths;
  // no unsafe spreadsheet formulas, HTML, executable content, or submission functionality.
  return reply(s.record.frozen,200,{'Content-Disposition':'attachment; filename="harvest-grant-studio.json"','X-Content-Type-Options':'nosniff'});
 }
 // Filing happens in the authority's portal. Here only the firm's own confirmation of it is kept.
 if(p===BASE+'/submission'&&m==='POST'){
  strict([]);await h.limit(req,env,'grant-studio-'+u.workspace_id);const b=await readBoundedJSON(req,h.err,4000),line=(v,max)=>typeof v==='string'&&v.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():'';
  h.ok(exact(b,['client','review','revision','submitted_on','place','number','confirm'])&&b.confirm===true&&uuid(b.revision),'Confirmă depunerea.');const place=line(b.place,200),number=line(b.number,120);
  h.ok(validDueDate(b.submitted_on)&&b.submitted_on<=accountingDay()&&place.length>1&&number,'Completează data, portalul și numărul de înregistrare primit.');
  const s=await scoped(b.client,b.review);if(!s.record?.frozen||s.record.revision!==b.revision)throw h.err(409,'Dosarul nu este pregătit sau s-a schimbat. Reîncarcă pagina.');await live();
  try{await env.DB.batch([h.sql(env,'INSERT INTO grant_submissions(id,workspace_id,client_id,review_id,studio_revision,submitted_on,place,number,created_by) SELECT ?,?,?,?,?,?,?,?,? WHERE '+ownerGuard,h.uuid(),u.workspace_id,s.scope[2],b.review,b.revision,b.submitted_on,place,number,u.id,...sa()),h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'grant.submission_confirmed',b.review)])}
  catch(e){if(/UNIQUE/.test(String(e.message)))throw h.err(409,'Numărul acesta este deja consemnat.');if(/grant_submission_scope/.test(String(e.message)))throw h.err(409,'Dosarul s-a schimbat. Reîncarcă pagina.');throw e}
  return reply(await view(await scoped(b.client,b.review)),201);
 }
 if(m!=='POST'||![BASE+'/save',BASE+'/freeze'].includes(p))throw h.err(405,'Metodă nepermisă.');
 strict([]);await h.limit(req,env,'grant-studio-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,160000),saving=p===BASE+'/save';
 h.ok(exact(b,saving?['client','review','review_revision','revision','data','evidence','confirm']:['client','review','review_revision','revision','confirm'])&&b.confirm===true&&uuid(b.review_revision)&&(uuid(b.revision)||(saving&&b.revision===null)),'Confirmă operațiunea și reviziile.');
 const s=await scoped(b.client,b.review);
 if(s.review.archived_at||s.review.revision!==b.review_revision||s.record?.frozen||(s.record?.revision??null)!==b.revision)throw h.err(409,'Revizia fișei ori studioului s-a modificat sau instantaneul este fixat.');
 if(!saving&&!s.record)throw h.err(409,'Salvează mai întâi studioul.');
 let data,evidence;
 if(saving){
  try{data=validateGrantStudio(b.data)}catch(e){throw h.err(400,e.message)}
  h.ok(evidenceShape(b.evidence)&&refsMatch(data,b.evidence),'Alege exact documentele referite, cu metadatele originale curente.');
  evidence=b.evidence.slice().sort((a,b)=>a.document_id.localeCompare(b.document_id));
 }else{
  if(s.record.review_revision!==b.review_revision)throw h.err(409,'Actualizează studioul după modificarea fișei.');
  data=s.record.data;evidence=s.record.evidence;
  h.ok(evidenceShape(evidence)&&refsMatch(data,evidence),'Dovezi nevalide.');
 }
 const checked=await evidenceCheck(b.client,evidence);
 if(checked.stale.length)throw h.err(409,'Metadatele dovezilor s-au modificat sau nu aparțin firmei.');
 const readiness=calculateGrantStudio(data);
 if(!saving){
  if(!readiness.readyToFreeze||!matchGate(data,s.review,s.match))throw h.err(409,'Completează și reverifică potrivirea actuală și condițiile înainte de fixare.');
  // Presence check only, not a rehash or certification of the original.
  for(let i=0;i<checked.stamps.length;i+=8){
   const heads=await Promise.all(checked.stamps.slice(i,i+8).map(x=>env.FILES.head(x.object_key)));
   if(heads.some(x=>!x))throw h.err(409,'Cel puțin un original nu este disponibil în stocarea privată.');
  }
 }
 const revision=h.uuid(),dataJSON=JSON.stringify(data),evidenceJSON=JSON.stringify(evidence);
 h.ok(dataJSON.length<=120000&&evidenceJSON.length<=30000,'Dosarul depășește limita.');
 const guard=ownerGuard+' AND '+activeReview+' AND '+documentGuard,guardArgs=[...sa(),...s.scope,b.review_revision,JSON.stringify(checked.stamps),u.workspace_id,b.client];
 let stmt,event;
 if(saving&&!s.record){
  stmt=h.sql(env,'INSERT INTO grant_studio(review_id,workspace_id,client_id,review_revision,revision,data,evidence,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,? WHERE '+guard+' AND NOT EXISTS(SELECT 1 FROM grant_studio WHERE review_id=?)',...s.scope,b.review_revision,revision,dataJSON,evidenceJSON,u.id,u.id,...guardArgs,b.review);
  event='grant_studio.created';
 }else if(saving){
  stmt=h.sql(env,'UPDATE grant_studio SET review_revision=?,revision=?,data=?,evidence=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE review_id=? AND workspace_id=? AND client_id=? AND revision=? AND frozen IS NULL AND '+guard,b.review_revision,revision,dataJSON,evidenceJSON,u.id,...s.scope,b.revision,...guardArgs);
  event='grant_studio.revised';
 }else{
  const frozen=JSON.stringify({schema:1,notice:label,review:{id:s.review.id,revision:s.review.revision,title:s.review.title,source_url:s.review.source_url,deadline:s.review.deadline},studio_revision:b.revision,frozen_revision:revision,frozen_at:new Date().toISOString(),data,match_revision:s.match.revision,evidence:checked.sources.map(({name,...x})=>x),original_presence_checked:true,readiness});
  h.ok(frozen.length<=200000,'Instantaneul depășește limita.');
  stmt=h.sql(env,'UPDATE grant_studio SET revision=?,frozen=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE review_id=? AND workspace_id=? AND client_id=? AND revision=? AND review_revision=? AND frozen IS NULL AND '+guard+' AND EXISTS(SELECT 1 FROM grant_match_evidence m WHERE m.review_id=? AND m.workspace_id=? AND m.client_id=? AND m.revision=? AND m.review_revision=?)',revision,frozen,u.id,...s.scope,b.revision,b.review_revision,...guardArgs,...s.scope,s.match.revision,b.review_revision);
  event='grant_studio.frozen';
 }
 try{
  await env.DB.batch([stmt,h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,b.review)]);
 }catch(e){if(/grant_studio_guard|UNIQUE constraint failed/.test(String(e.message)))throw h.err(409,'Sursa, sesiunea ori revizia s-a modificat.');throw e}
 const result=await scoped(b.client,b.review);
 if(result.record?.revision!==revision)throw h.err(409,'Sursa, sesiunea ori revizia s-a modificat.');
 return reply(await view(result),201);
}
