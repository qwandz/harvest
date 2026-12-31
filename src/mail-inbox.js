import {readBoundedBytes,readBoundedJSON} from './request-limits.js';
import {parseUBL,cui} from './documents.js';
import {validPeriod} from './workflow.js';
import {isPilot} from './plans.js';
import {fetchMailGraphAttachment} from './mail-graph.js';
const base='/api/mail-inbox';
export const MAIL_INBOX_LIMITS=Object.freeze({bytes:5_242_880,formBytes:5_308_416,graphBytes:5_000_000,page:25});
const L=MAIL_INBOX_LIMITS;
const ownerSQL="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const clientId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const providerId=x=>typeof x==='string'&&x.length>=1&&x.length<=512&&/^[A-Za-z0-9_+=\/-]+$/.test(x);
const validKind=k=>['invoice','receipt','z','bank','other'].includes(k);
const mimeMap={pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',xml:'application/xml'};
const validName=n=>typeof n==='string'&&n.length>0&&n.length<=180&&n.trim()===n&&!/[\/\\\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(n)&&n!=='.'&&n!=='..';
const declaredMime=x=>typeof x==='string'&&/^[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+$/.test(x)&&x.length<=100;
export function mailAttachmentMime(bytes,name){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>L.bytes||!validName(name))return null;
 const ext=name.split('.').at(-1).toLowerCase(),m=mimeMap[ext];if(!m)return null;
 const magic=m==='application/pdf'?new TextDecoder().decode(bytes.slice(0,5))==='%PDF-':m==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:m==='image/png'?[137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x):m==='application/xml'?new TextDecoder().decode(bytes.slice(0,200)).trimStart().startsWith('<'):false;
 return magic?m:null;
}
const compatible=(reported,actual)=>declaredMime(reported)&&[actual,'application/octet-stream',...(actual==='application/xml'?['text/xml']:[])].includes(reported.toLowerCase());
async function validateAttachment(h,bytes,name,mime,c,kind){
 const actual=mailAttachmentMime(bytes,name);h.ok(actual&&compatible(mime,actual),'Atașament nesuportat, tip sau semnătură de fișier neconformă.');
 if(actual==='application/xml'){
  h.ok(kind==='invoice','Pentru un original UBL selectează explicit tipul Factură.');
  // The safe UBL parser rejects ambiguous XML, malicious entities, unsupported
  // archives and oversized data. Unknown XML/ZIP remains outside this intake.
  let data;try{data=parseUBL(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw h.err(422,'Originalul XML nu este o factură UBL interpretabilă în siguranță; folosește fluxul obișnuit pentru verificare manuală.')}
  if(!cui(c.cui)||![data.seller?.cui,data.buyer?.cui].some(v=>cui(v)===cui(c.cui)))throw h.err(400,'CUI-ul firmei selectate nu corespunde facturii UBL.');
 }
 return actual;
}
async function emlForm(req,h){
 const ct=req.headers.get('Content-Type')||'';
 if(ct.length>512||!/^multipart\/form-data(?:;|$)/i.test(ct))throw h.err(415,'Formular multipart necesar.');
 const bytes=await readBoundedBytes(req,L.formBytes,h.err);
 let form;try{form=await new Response(bytes,{headers:{'Content-Type':ct}}).formData()}catch{throw h.err(400,'Formular multipart invalid.')}
 const allowed=['attachment','client_id','kind','period','confirm','source_sha256','attachment_sha256','part_index','part_mime','part_encoding'],seen=new Set();
 for(const [k,v] of form){
  h.ok(allowed.includes(k)&&!seen.has(k),'Câmp multipart necunoscut sau repetat.');seen.add(k);
  if(k==='attachment')h.ok(v instanceof File&&v.size>0&&v.size<=L.bytes,'Selectează un singur atașament de maximum 5 MiB.');
  else h.ok(typeof v==='string'&&v.length<=1024,'Câmp multipart invalid.');
 }
 h.ok(seen.size===allowed.length,'Toate metadatele selecției sunt obligatorii.');
 const file=form.get('attachment'),b=Object.fromEntries(form);delete b.attachment;
 h.ok(b.confirm==='on'&&hash(b.source_sha256)&&hash(b.attachment_sha256)&&/^[1-9]\d{0,2}$|^1000$/.test(b.part_index)&&b.part_encoding==='decoded_local'&&declaredMime(b.part_mime),'Confirmă proveniența declarată a atașamentului extras local.');
 h.ok(file.type.toLowerCase()===b.part_mime.toLowerCase()||file.type==='','Tipul fișierului și metadatele selectate diferă.');
 return {b,file};
}
export async function handleMailInbox(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()];
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const token=h.tokenFrom(req);if(!hash(token))throw h.err(401,'Autentificare necesară.');
 const sh=await h.sha(token),ownerArgs=[sh,u.id,u.workspace_id];
 const ownerGuard=()=>({sql:ownerSQL,args:ownerArgs});
 const check=async guard=>{const g=await guard();if(!await h.first(env,'SELECT 1 AS allowed WHERE '+g.sql,...g.args))throw h.err(403,'Sesiunea sau conexiunea nu mai permite accesul.');return g};
 await check(ownerGuard);
 if(p===base&&m==='GET'){
  const client=q.get('client'),after=q.get('after')||'';
  h.ok(keys.every(k=>['client','after'].includes(k)&&q.getAll(k).length===1)&&clientId(client)&&(!after||uuid(after)),'Alege firma și pagina.');await h.checkClient(env,u,client);
  const rows=await h.all(env,`SELECT p.id,p.document_id,p.client_id,p.source_type,p.verification,p.source_sha256,p.message_sha256,p.attachment_sha256,p.source_name_hash,p.part_index,p.part_mime,p.part_encoding,p.created_at,d.intake_period,d.kind,d.status
   FROM mail_intake_provenance p JOIN documents d ON d.id=p.document_id AND d.client_id=p.client_id AND d.workspace_id=p.workspace_id AND d.sha256=p.attachment_sha256
   JOIN clients c ON c.id=p.client_id AND c.workspace_id=p.workspace_id
   WHERE p.workspace_id=? AND p.client_id=? AND p.id>? AND ${ownerSQL} ORDER BY p.id LIMIT 26`,u.workspace_id,client,after,...ownerArgs);
  const repeats=await h.all(env,`SELECT r.document_id,r.source_type,r.verification,r.source_sha256,r.created_at,d.name FROM mail_intake_repeats r JOIN documents d ON d.id=r.document_id
   WHERE r.workspace_id=? AND r.client_id=? AND ${ownerSQL} ORDER BY r.created_at DESC LIMIT 25`,u.workspace_id,client,...ownerArgs);
  await check(ownerGuard);return h.json({rows:rows.slice(0,L.page),repeats,next:rows.length>L.page?rows[L.page-1].id:null});
 }
 h.ok(keys.length===0,'Parametri nevalizi.');
 // What is already in a folder is shown as such in the queue, whichever route brought it.
 if(p===base+'/known'&&m==='POST'){
  const b=await readBoundedJSON(req,h.err,131072),hashes=b.hashes??[],graph=b.graph??[];
  h.ok(Object.keys(b).every(k=>['hashes','graph'].includes(k))&&Array.isArray(hashes)&&Array.isArray(graph)&&hashes.length<=200&&graph.length<=60&&hashes.every(hash)&&graph.every(g=>g&&providerId(g.message_id)&&providerId(g.attachment_id)),'Listă de atașamente nevalidă.');
  const found=hashes.length?await h.all(env,`SELECT d.sha256 AS key,d.id,d.client_id,d.intake_period AS period,c.name AS client FROM documents d JOIN clients c ON c.id=d.client_id WHERE d.workspace_id=? AND d.sha256 IN (SELECT value FROM json_each(?)) AND ${ownerSQL}`,u.workspace_id,JSON.stringify(hashes),...ownerArgs):[];
  const link=graph.length?await h.first(env,'SELECT id FROM mail_graph_connections WHERE workspace_id=? AND owner_id=?',u.workspace_id,u.id):null,refs=new Map();
  if(link)for(const g of graph)refs.set(await h.sha(JSON.stringify(['mail_graph_v1',u.workspace_id,link.id,g.message_id,g.attachment_id])),g);
  const seen=refs.size?await h.all(env,`SELECT x.source_sha256 AS key,d.id,d.client_id,d.intake_period AS period,c.name AS client FROM (SELECT workspace_id,document_id,source_sha256 FROM mail_intake_provenance UNION SELECT workspace_id,document_id,source_sha256 FROM mail_intake_repeats) x
   JOIN documents d ON d.id=x.document_id JOIN clients c ON c.id=d.client_id WHERE x.workspace_id=? AND x.source_sha256 IN (SELECT value FROM json_each(?)) AND ${ownerSQL}`,u.workspace_id,JSON.stringify([...refs.keys()]),...ownerArgs):[];
  await check(ownerGuard);return h.json({hashes:found,graph:seen.map(({key,...r})=>({...r,message_id:refs.get(key).message_id,attachment_id:refs.get(key).attachment_id}))});
 }
 if(m!=='POST'||![base+'/file-eml',base+'/file-graph'].includes(p))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'mail-filing-'+u.workspace_id);
 const scope=async b=>{h.ok(clientId(b.client_id)&&validKind(b.kind)&&validPeriod(b.period),'Selectează explicit firma, tipul și luna dosarului.');return h.checkClient(env,u,b.client_id)};
 let b,c,bytes,name,partMime,provenance,guard=ownerGuard;
 if(p===base+'/file-eml'){
  const selected=await emlForm(req,h);b=selected.b;c=await scope(b);await check(ownerGuard);
  bytes=new Uint8Array(await selected.file.arrayBuffer());name=selected.file.name;partMime=b.part_mime.toLowerCase();
  const attachmentHash=await h.sha(bytes);h.ok(attachmentHash===b.attachment_sha256,'Amprenta atașamentului nu corespunde selecției locale.');
  provenance={id:h.uuid(),source_type:'eml',verification:'declared',source_sha256:b.source_sha256,message_sha256:b.source_sha256,attachment_sha256:attachmentHash,source_name_hash:await h.sha(name),part_index:Number(b.part_index),part_mime:partMime,part_encoding:'decoded_local'};
 }else{
  if(isPilot(u))throw h.err(403,'Conexiunile externe nu sunt disponibile în pilot.');
  b=await readBoundedJSON(req,h.err,4096);
  const allow=['client_id','kind','period','confirm','message_id','attachment_id','connection_revision'];
  h.ok(Object.keys(b).length===allow.length&&Object.keys(b).every(k=>allow.includes(k))&&b.confirm===true&&providerId(b.message_id)&&providerId(b.attachment_id)&&uuid(b.connection_revision),'Confirmă un singur atașament din conexiunea selectată.');
  c=await scope(b);await check(ownerGuard);
  const g=await fetchMailGraphAttachment(req,env,u,h,{message_id:b.message_id,attachment_id:b.attachment_id,connection_revision:b.connection_revision});
  bytes=g.bytes;name=g.name;partMime=String(g.mime||'').toLowerCase();
  if(!(bytes instanceof Uint8Array)||bytes.length>L.graphBytes||bytes.length!==g.size_bytes||g.message_id!==b.message_id||g.attachment_id!==b.attachment_id||g.connection_revision!==b.connection_revision||!uuid(g.connection_id)||typeof g.guard!=='function')throw h.err(409,'Identitatea atașamentului furnizorului nu corespunde selecției.');
  // Graph guard is authored solely by internal connector and rechecked during filing.
  guard=async()=>{const live=await g.guard();return {sql:'('+ownerSQL+') AND ('+live.sql+')',args:[...ownerArgs,...live.args]}};
  const tuple=['mail_graph_v1',u.workspace_id,g.connection_id,g.message_id];
  provenance={id:h.uuid(),source_type:'graph',verification:'provider_observed',source_sha256:await h.sha(JSON.stringify([...tuple,g.attachment_id])),message_sha256:await h.sha(JSON.stringify(tuple)),attachment_sha256:await h.sha(bytes),source_name_hash:await h.sha(name),part_index:null,part_mime:partMime,part_encoding:null};
 }
 provenance.part_mime=await validateAttachment(h,bytes,name,partMime,c,b.kind);
 const g=await check(guard);
 const result=await h.fileMailDocument(env,u,c,{bytes,name,kind:b.kind,intakePeriod:b.period,sourceProvenance:provenance,guard_sql:g.sql,guard_args:g.args,guard});
 await check(guard);
 if(!result||!uuid(result.id)||typeof result.duplicate!=='boolean')throw h.err(409,'Rezultatul depunerii nu poate fi verificat.');
 if(result.duplicate)await h.sql(env,`INSERT INTO mail_intake_repeats(id,workspace_id,client_id,document_id,source_type,verification,source_sha256,attachment_sha256,filed_by) SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM mail_intake_provenance WHERE document_id=? AND source_sha256=?) AND ${ownerSQL} ON CONFLICT(document_id,source_sha256) DO NOTHING`,h.uuid(),u.workspace_id,c.id,result.id,provenance.source_type,provenance.verification,provenance.source_sha256,provenance.attachment_sha256,u.id,result.id,provenance.source_sha256,...ownerArgs).run();
 return h.json({id:result.id,duplicate:result.duplicate},result.duplicate?200:201);
}