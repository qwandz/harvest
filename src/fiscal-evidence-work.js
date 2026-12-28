import {readBoundedBytes,readBoundedJSON} from './request-limits.js';
import {parseUBL,decodeInvoiceZip,cui} from './documents.js';
import {XML_LIMITS} from './safe-invoice-xml.js';
import {ZIP_LIMITS} from './safe-invoice-zip.js';
import {documentData} from './document-integrity.js';
import {validPeriod} from './workflow.js';
const base='/api/fiscal-evidence-work';
export const FISCAL_EVIDENCE_LIMITS=Object.freeze({page:25,items:12,bytes:20000000,itemBytes:10000000,reviews:200,reviewBytes:1250000});
const L=FISCAL_EVIDENCE_LIMITS,uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x),segment=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x),hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
const confirmed=(b,keys)=>b&&b.confirm===true&&Object.keys(b).every(k=>keys.includes(k)||k==='confirm');
const periodCol="CASE WHEN d.intake_period IS NOT NULL THEN d.intake_period WHEN json_valid(d.data) THEN substr(json_extract(d.data,'$.date'),1,7) END";
const clean=(v,max=400)=>typeof v==='string'&&v.trim()&&v.length<=max&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(v);
const sourceToken=x=>typeof x==='string'&&/^(document|report):[a-f0-9-]{36}$/.test(x)&&uuid(x.split(':')[1]);
const selectionOk=x=>Array.isArray(x)&&x.length>0&&x.length<=L.items&&new Set(x).size===x.length&&x.every(sourceToken);
const cols="token,family,id,name,kind,state,mime,object_key,sha256,size_bytes,period_basis,period,source";
const union=`SELECT 'document:'||d.id AS token,'document' AS family,d.id,d.name,d.kind,d.status AS state,d.mime,d.object_key,d.sha256,NULL AS size_bytes,CASE WHEN d.intake_period IS NOT NULL THEN 'intake' ELSE 'reviewed_date' END AS period_basis,${periodCol} AS period,d.source
 FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND d.client_id=? AND ${periodCol}=?
 UNION ALL SELECT 'report:'||r.id,'report',r.id,r.name,r.kind,r.state,'application/pdf',r.object_key,r.sha256,r.size_bytes,'report_period',r.period,'hub'
 FROM hub_reports r JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id WHERE r.workspace_id=? AND r.client_id=? AND r.period=?`;
const unionArgs=(ws,client,period)=>[ws,client,period,ws,client,period];
const selectedSQL=`SELECT coalesce(json_group_array(json_object('token',token,'family',family,'id',id,'name',name,'kind',kind,'state',state,'mime',mime,'object_key',object_key,'sha256',sha256,'size_bytes',size_bytes,'period_basis',period_basis,'period',period,'source',source)),'[]') AS rows_json FROM (SELECT ${cols} FROM (${union}) WHERE token IN (SELECT value FROM json_each(?)) ORDER BY token)`;
const maxDisplay=x=>typeof x==='string'?x.slice(0,250):typeof x==='number'&&Number.isFinite(x)?x:null;
const field=(v,path)=>path.split('.').reduce((a,p)=>a&&typeof a==='object'?a[p]:undefined,v);
const comparable=(x,type)=>type==='number'?(typeof x==='number'&&Number.isFinite(x)?x:null):typeof x==='string'&&x.trim()?type==='cui'?cui(x):x.trim():null;
export function compareInvoiceEvidence(source,reviewed){
 const results=[];
 const compare=(key,a,b,type='text')=>{const x=comparable(a,type),y=comparable(b,type);let state=x===null||y===null?'not_comparable':x===y?'match':'different';results.push({field:key,state,original:maxDisplay(a),reviewed:maxDisplay(b)})};
 for(const k of ['number','date','due','currency','seller.name','seller.cui','buyer.name','buyer.cui','net','vat','total','payable'])compare(k,field(source,k),field(reviewed,k),['net','vat','total','payable'].includes(k)?'number':k.endsWith('.cui')?'cui':'text');
 const a=Array.isArray(source.lines)?source.lines:[],b=Array.isArray(reviewed.lines)?reviewed.lines:[];
 compare('lines.count',a.length,Array.isArray(reviewed.lines)?b.length:null,'number');
 // Position comparison is diagnostic only; no inferred pairing. Unit is excluded
 // because parseUBL defaults an absent unitCode to BUC. Derived VAT,
 // accounting accounts, deduction, tax flags and exchange rates are excluded.
 if(a.length===b.length&&a.length<=200&&Array.isArray(reviewed.lines))for(let i=0;i<a.length;i++)for(const k of ['description','quantity','unitPrice','net','vatRate'])compare('line.'+(i+1)+'.'+k,a[i]?.[k],b[i]?.[k],k==='description'?'text':'number');
 const counts={match:0,different:0,not_comparable:0};for(const r of results)counts[r.state]++;
 return {fields:results,counts,comparison:'parsed_header_and_ordered_line_fields',excluded_fields:['unit','derived_line_vat','account','deduction','tax_flags'],official_validation:'not_run'};
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const metadata=(o,mime)=>o?.httpMetadata?.contentType===mime&&!o.httpMetadata.contentEncoding;
const fingerprintHead=o=>o?{etag:o.etag??null,version:o.version??null,size:o.size??null,mime:o.httpMetadata?.contentType??null,encoding:o.httpMetadata?.contentEncoding??null}:null;
const cancel=async o=>{try{await o?.body?.cancel()}catch{}};
async function head(env,key){try{return await env.FILES.head(key)||null}catch{return null}}
async function readOriginal(env,h,key,row,max,budget){
 // Exact key only. Caller derives it from the authenticated scope, not from input.
 if(row.object_key!==key||!hash(row.sha256))return {issue:'identity',head:null,bytes:null};
 const pre=await head(env,key),fp=fingerprintHead(pre);
 if(!pre)return {issue:'missing',head:fp,bytes:null};
 if(!metadata(pre,row.mime)||typeof pre.etag!=='string'||!pre.etag||typeof pre.version!=='string'||!pre.version)return {issue:'metadata',head:fp,bytes:null};
 if(!Number.isSafeInteger(pre.size)||pre.size<1||pre.size>max||row.size_bytes!=null&&row.size_bytes!==pre.size)return {issue:'size',head:fp,bytes:null};
 if(pre.size>budget.remaining)return {issue:'budget',head:fp,bytes:null};budget.remaining-=pre.size;
 let obj;try{obj=await env.FILES.get(key,{onlyIf:{etagMatches:pre.etag},range:{offset:0,length:pre.size}})}catch{return {issue:'missing',head:fp,bytes:null}};
 if(!obj?.body||!same(fingerprintHead(obj),fp)){await cancel(obj);return {issue:'changed',head:fp,bytes:null}}
 let bytes;
 try{bytes=await readBoundedBytes({headers:new Headers({'Content-Length':String(pre.size)}),body:obj.body},pre.size,h.err)}catch{return {issue:'read',head:fp,bytes:null}}
 if(bytes.length!==pre.size||await h.sha(bytes)!==row.sha256)return {issue:'hash',head:fp,bytes:null};
 if(!same(fingerprintHead(await head(env,key)),fp))return {issue:'changed',head:fp,bytes:null};
 return {issue:null,head:fp,bytes};
}
function keyFor(ws,client,r){return ws+'/'+client+'/'+(r.family==='report'?'reports/':'')+r.id}
function publicRow(r){const {object_key,...rest}=r;return rest}
async function packageSnapshot(env,u,h,client,period,selection,sessionArgs){
 const ws=u.workspace_id,ordered=[...selection].sort(),args=[...unionArgs(ws,client,period),JSON.stringify(ordered)],read=()=>h.first(env,selectedSQL,...args);
 const row=await read(),rows=JSON.parse(row.rows_json);
 if(rows.length!==ordered.length)throw h.err(404,'Un artefact selectat nu există în firma și luna aleasă.');
 if(rows.some(r=>!uuid(r.id)||!sourceToken(r.token)||typeof r.name!=='string'||r.name.length>240))throw h.err(409,'Metadatele selecției sunt nevalide.');
 const budget={remaining:L.bytes},items=[],observed=[];
 for(const r of rows){
  const key=keyFor(ws,client,r),read=await readOriginal(env,h,key,r,L.itemBytes,budget),issues=[];
  if(r.family==='document'&&!['approved','exported'].includes(r.state))issues.push('document_not_reviewed');
  if(r.family==='report'&&r.state!=='published')issues.push('report_not_available');
  if(read.issue)issues.push(read.issue);
  if(r.family==='report'&&read.bytes&&new TextDecoder().decode(read.bytes.slice(0,5))!=='%PDF-')issues.push('not_pdf');
  items.push({...publicRow(r),bytes:read.bytes?.length??null,object_version:read.head?.version??null,object_etag:read.head?.etag??null,issues});
  if(r.object_key===key&&hash(r.sha256))observed.push({key,fp:read.head});
 }
 const snapshot={model:'fiscal_package_v1',client,period,selection:ordered,items,ready:items.every(x=>x.issues.length===0),byte_limit:L.bytes,scope:'selected_artifacts_only',published:false};
 const fingerprint=await h.sha(JSON.stringify(snapshot));
 // Recheck every eligible object after the hash and all sequential reads. No file is written.
 for(const x of observed)if(!same(fingerprintHead(await head(env,x.key)),x.fp))throw h.err(409,'Un artefact s-a schimbat în timpul verificării. Reîncarcă.');
 if((await read()).rows_json!==row.rows_json||!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...sessionArgs()))throw h.err(409,'Selecția sau sesiunea s-a modificat.');
 return {snapshot,fingerprint,rowsJson:row.rows_json,args};
}
export async function handleFiscalEvidenceWork(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()];
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const token=h.tokenFrom(req);if(!hash(token)||!segment(u.workspace_id))throw h.err(401,'Autentificare necesară.');
 const sessionHash=await h.sha(token),sessionArgs=()=>[sessionHash,u.id,h.now(),u.workspace_id],isOwner=()=>h.first(env,'SELECT 1 AS allowed WHERE '+owner,...sessionArgs());
 if(!await isOwner())throw h.err(403,'Doar titularul cabinetului.');
 const ws=u.workspace_id,only=(...allow)=>keys.every(k=>allow.includes(k)&&q.getAll(k).length===1);
 async function scope(client,period){h.ok(segment(client)&&validPeriod(period),'Alege firma și luna.');await h.checkClient(env,u,client)}
 if(m==='GET'&&p===base){
  const client=q.get('client'),period=q.get('period'),mode=q.get('mode'),after=q.get('after')||'';
  h.ok(only('client','period','mode','after')&&['efactura','package'].includes(mode)&&(!after||sourceToken(after)),'Selecție sau cursor nevalid.');await scope(client,period);
  const rows=await h.all(env,`SELECT ${cols} FROM (${union}) WHERE token>? ${mode==='efactura'?"AND family='document' AND kind='invoice' AND state IN ('approved','exported') AND mime IN ('application/xml','application/zip')":''} ORDER BY token LIMIT 26`,...unionArgs(ws,client,period),after);
  if(!await isOwner())throw h.err(403,'Sesiune expirată.');
  return h.json({client,period,mode,rows:rows.slice(0,L.page).map(publicRow),next:rows.length>L.page?rows[L.page-1].token:null,limits:L});
 }
 if(m==='GET'&&p===base+'/reviews'){
  const client=q.get('client'),period=q.get('period'),after=q.get('after')||'';h.ok(only('client','period','after')&&(!after||uuid(after)),'Cursor nevalid.');await scope(client,period);
  const rows=await h.all(env,'SELECT id,fingerprint,note,created_at,json_extract(snapshot,\'$.ready\') AS ready FROM fiscal_package_reviews WHERE workspace_id=? AND client_id=? AND period=? AND id>? ORDER BY id LIMIT 26',ws,client,period,after);
  if(!await isOwner())throw h.err(403,'Sesiune expirată.');
  return h.json({rows:rows.slice(0,L.page),next:rows.length>L.page?rows[L.page-1].id:null});
 }
 h.ok(only(),'Parametri nevalizi.');
 const check=p.match(/^\/api\/fiscal-evidence-work\/review\/([a-f0-9-]{36})\/check$/);
 if(m!=='POST'||![base+'/inspect',base+'/preview',base+'/review'].includes(p)&&!(check&&uuid(check[1])))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'fiscal-evidence-'+ws);
 const b=await readBoundedJSON(req,h.err,8192);
 if(p===base+'/inspect'){
  h.ok(confirmed(b,['client','period','document'])&&uuid(b.document),'Confirmă documentul pentru comparație.');await scope(b.client,b.period);
  const get=()=>h.first(env,`SELECT d.id,d.client_id,d.kind,d.status,d.source,d.mime,d.object_key,d.sha256,CASE WHEN length(CAST(d.data AS BLOB))<=${L.reviewBytes} THEN d.data END AS data,${periodCol} AS period,c.cui AS client_cui
  FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.id=? AND d.client_id=? AND d.workspace_id=? AND ${periodCol}=? AND ${owner}`,b.document,b.client,ws,b.period,...sessionArgs());
  const r=await get();if(!r)throw h.err(404,'Document inexistent.');
  if(r.kind!=='invoice'||!['approved','exported'].includes(r.status)||!['application/xml','application/zip'].includes(r.mime))throw h.err(409,'Este necesară o factură XML/ZIP aprobată sau exportată.');
  const reviewed=documentData(r.data??'');if(!reviewed||!Array.isArray(reviewed.lines)||reviewed.lines.length>200)throw h.err(409,'Date revizuite indisponibile.');
  const key=ws+'/'+b.client+'/'+r.id,max=r.mime==='application/xml'?XML_LIMITS.bytes:ZIP_LIMITS.compressed,original=await readOriginal(env,h,key,r,max,{remaining:max});
  if(original.issue)throw h.err(409,'Originalul nu poate fi verificat: '+original.issue);
  let parsed;try{parsed=r.mime==='application/xml'?parseUBL(new TextDecoder('utf-8',{fatal:true}).decode(original.bytes)):(await decodeInvoiceZip(original.bytes)).data}catch{throw h.err(422,'Originalul UBL nu poate fi interpretat în siguranță; verifică manual.')}
  const comparison=compareInvoiceEvidence(parsed,reviewed),reviewedSha=await h.sha(r.data);
  if(!same(original.head,fingerprintHead(await head(env,key)))||!same(r,await get()))throw h.err(409,'Originalul sau revizia s-a schimbat.');
  if(!await isOwner())throw h.err(403,'Sesiune expirată.');
  return h.json({client:b.client,period:b.period,document:r.id,source:r.source,original_sha256:r.sha256,reviewed_sha256:reviewedSha,original_mime:r.mime,client_cui_match:[parsed.seller?.cui,parsed.buyer?.cui].some(v=>cui(v)===cui(r.client_cui)),...comparison});
 }
 if(check){
  h.ok(confirmed(b,['client','period']),'Confirmă reverificarea.');await scope(b.client,b.period);
  const saved=await h.first(env,'SELECT id,selection,snapshot,fingerprint,created_at,note FROM fiscal_package_reviews WHERE workspace_id=? AND client_id=? AND period=? AND id=?',ws,b.client,b.period,check[1]);
  if(!saved)throw h.err(404,'Revizuire inexistentă.');
  try{const current=await packageSnapshot(env,u,h,b.client,b.period,JSON.parse(saved.selection),sessionArgs);if(!await isOwner())throw h.err(403,'Sesiune expirată.');return h.json({id:saved.id,stale:current.fingerprint!==saved.fingerprint,saved:{...saved,selection:JSON.parse(saved.selection),snapshot:JSON.parse(saved.snapshot)},current:current.snapshot,current_fingerprint:current.fingerprint})}
  catch(e){if(e.status===404){if(!await isOwner())throw h.err(403,'Sesiune expirată.');return h.json({id:saved.id,stale:true,reason:'source_outside_scope'})}throw e}
 }
 const saving=p===base+'/review';
 h.ok(confirmed(b,saving?['client','period','selection','fingerprint','note']:['client','period','selection'])&&selectionOk(b.selection)&&(!saving||hash(b.fingerprint)&&clean(b.note)),'Confirmă 1–12 artefacte distincte, iar pentru revizuire amprenta și nota.');await scope(b.client,b.period);
 const result=await packageSnapshot(env,u,h,b.client,b.period,b.selection,sessionArgs);
 if(!saving){if(!await isOwner())throw h.err(403,'Sesiune expirată.');return h.json({snapshot:result.snapshot,fingerprint:result.fingerprint})}
 if(b.fingerprint!==result.fingerprint)throw h.err(409,'Selecția a devenit diferită. Generează o previzualizare nouă.');
 const id=h.uuid(),stmt=h.sql(env,`INSERT INTO fiscal_package_reviews(id,workspace_id,client_id,period,fingerprint,selection,snapshot,note,reviewed_by)
 SELECT ?,?,?,?,?,?,?,?,? WHERE ${owner} AND (SELECT rows_json FROM (${selectedSQL}))=? AND (SELECT count(*) FROM fiscal_package_reviews WHERE workspace_id=? AND client_id=? AND period=?)<${L.reviews}`,id,ws,b.client,b.period,result.fingerprint,JSON.stringify(result.snapshot.selection),JSON.stringify(result.snapshot),b.note.trim(),u.id,...sessionArgs(),...result.args,result.rowsJson,ws,b.client,b.period);
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),ws,u.id,'fiscal.package_reviewed',id);
 try{await env.DB.batch([stmt,audit])}catch(e){if(/UNIQUE constraint failed: fiscal_package_reviews/.test(String(e.message)))throw h.err(409,'Această amprentă a fost deja revizuită.');throw e}
 if(!await h.first(env,'SELECT id FROM fiscal_package_reviews WHERE id=? AND workspace_id=?',id,ws))throw h.err(409,'Selecția, sesiunea sau limita s-a modificat.');
 if(!await isOwner())throw h.err(403,'Sesiune expirată.');
 return h.json({id,fingerprint:result.fingerprint,snapshot:result.snapshot},201);
}