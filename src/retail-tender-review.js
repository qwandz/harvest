import {readBoundedJSON} from './request-limits.js';
import {validDueDate} from './workflow.js';
import {summarizeZEvidence} from './z-evidence.js';
import {exactGross} from './counterparty-register.js';

const base='/api/retail-tender-review', PAGE=25, SOURCE_LIMIT=100, RECORD_LIMIT=500, VERSION_LIMIT=100, DATA_LIMIT=16384;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const version=v=>Number.isSafeInteger(v)&&v>=1&&v<VERSION_LIMIT;
const shape=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v)?v.trim():null;
const tenderKeys=['cash','card','other'];
export function retailTenderCents(v){
 // An empty field is unknown, not an assertion of zero. Explicit zero is allowed.
 if(v===null||v==='')return null;
 if(typeof v!=='string'||!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(v))throw Error('Suma trebuie declarată exact, cu maximum două zecimale sau lăsată necompletată.');
 const value=exactGross(v,'RON');if(value.issue||value.cents>100000000000)throw Error('Sumă în afara limitei.');return value.cents;
}
function amount(v){const x=exactGross(v,'RON');return typeof v==='number'&&!x.issue?x.cents:null}
function total(values){return values.every(v=>v!==null)?values.reduce((n,v)=>n+v,0):null}
function difference(a,b){return a===null||b===null?null:a-b}

// Reuse the existing Z evidence's validation, strict gross and workspace/client-scoped
// duplicate rules, with the additional retail-only and exact-day restrictions.
export function retailZSource(row,day){
 if(!row||!validDueDate(day)||typeof row.data!=='string'||new TextEncoder().encode(row.data).length>DATA_LIMIT)return null;
 let data;try{data=JSON.parse(row.data)}catch{return null}
 if(!data||typeof data!=='object'||Array.isArray(data)||data.zMode!=='standard'||data.date!==day||row.kind!=='z')return null;
 let report;try{report=summarizeZEvidence([{...row,data}],day.slice(0,7)).sources[0]}catch{return null}
 if(report?.cents==null||report.flags.some(f=>f!=='dossier_mismatch'))return null;
 const cash_cents=amount(data.cash),card_cents=amount(data.card),other_cents=amount(data.other);
 const breakdown_complete=total([cash_cents,card_cents,other_cents])===report.cents;
 return {id:row.id,name:report.name,device:report.device,number:report.number,status:row.status,day,total_cents:report.cents,cash_cents,card_cents,other_cents,breakdown_complete};
}
export function retailTenderSnapshot(source,data){
 if(!source||source.day!==data.day)throw Error('Raport Z eligibil în ziua declarată obligatoriu.');
 const reference=clean(data.observed_reference,180);
 if(!reference)throw Error('Declară o referință independentă pentru observații.');
 const observed={reference};
 for(const k of tenderKeys)observed[k+'_cents']=retailTenderCents(data[k]);
 observed.total_cents=total(tenderKeys.map(k=>observed[k+'_cents']));
 // No partial breakout or total difference from an inconsistent fiscal source.
 const complete=source.breakdown_complete&&observed.total_cents!==null;
 const comparison={state:complete?'complete':'incomplete'};
 for(const k of [...tenderKeys,'total'])comparison[k+'_difference_cents']=complete?difference(observed[k+'_cents'],source[k+'_cents']):null;
 let settlement=null;
 if(data.settlement!==undefined||data.fee!==undefined||data.settlement_reference!==undefined){
  const settlement_cents=retailTenderCents(data.settlement??null),fee_cents=retailTenderCents(data.fee??null),reference=clean(data.settlement_reference,180);
  if(settlement_cents!==null||fee_cents!==null||data.settlement_reference){
   if(!reference)throw Error('Declară o referință separată pentru decontarea cardului.');
   if(!reference||reference===observed.reference)throw Error('Referința decontării trebuie să fie distinctă.');
   settlement={reference,settlement_cents,fee_cents,difference_cents:settlement_cents!==null&&fee_cents!==null&&observed.card_cents!==null?settlement_cents+fee_cents-observed.card_cents:null};
  }
 }
 return {source,observed,comparison,settlement};
}
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const clientGuard="EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?)";
async function authArgs(req,u,h){return [await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id]}
async function assertOwner(req,env,u,h){if(!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...await authArgs(req,u,h)))throw h.err(403,'Sesiunea proprietarului nu mai este activă.')}
const zCols="d.id,d.kind,d.status,substr(d.name,1,120) AS name, d.intake_period,d.duplicate_key,d.sha256,d.updated_at,CASE WHEN length(CAST(d.data AS BLOB))<=16384 THEN d.data END AS data,(SELECT count(*) FROM documents x WHERE x.workspace_id=d.workspace_id AND x.client_id=d.client_id AND x.kind='z' AND x.duplicate_key=d.duplicate_key) AS identity_count";
const dateExpr="CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'$.date')='text' THEN json_extract(d.data,'$.date') END END";
async function liveDocument(env,h,s,id){return h.first(env,'SELECT '+zCols+" FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.kind='z'",...s,id)}
async function liveHash(row,h){return h.sha(JSON.stringify([row.id,row.kind,row.status,row.name,row.intake_period,row.duplicate_key,row.sha256,row.updated_at,row.data,row.identity_count]))}
const sourceGuard="EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.kind='z' AND d.status=? AND substr(d.name,1,120)=? AND d.intake_period IS ? AND d.duplicate_key=? AND d.sha256=? AND d.updated_at=? AND d.data=? AND (SELECT count(*) FROM documents x WHERE x.workspace_id=d.workspace_id AND x.client_id=d.client_id AND x.kind='z' AND x.duplicate_key=d.duplicate_key)=1)";
const sourceArgs=(s,row)=>[...s,row.id,row.status,row.name,row.intake_period,row.duplicate_key,row.sha256,row.updated_at,row.data];
const project=row=>row&&({...row,snapshot:JSON.parse(row.snapshot)});
async function stored(env,h,s,id){return h.first(env,'SELECT * FROM retail_tender_reviews WHERE workspace_id=? AND client_id=? AND id=?',...s,id)}
async function staleRow(row,env,h,s){if(!row)return null;const doc=await liveDocument(env,h,s,row.document_id),source=retailZSource(doc,row.day);return {...project(row),stale:!source||await liveHash(doc,h)!==row.source_hash}}
function validQuery(q,keys){return [...q.keys()].every(k=>keys.includes(k)&&q.getAll(k).length===1)}
export async function handleRetailTenderReview(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const match=p.match(/^\/api\/retail-tender-review\/([a-f0-9-]{36})\/(history|review)$/),id=match?.[1],suffix=match?.[2];
 if(p!==base&&p!==base+'/source'&&!uuid(id))throw h.err(404,'Fișă inexistentă.');
 await assertOwner(req,env,u,h);await h.limit(req,env,'retail-tender-'+u.workspace_id);
 const reply=async (value,status=200)=>{await assertOwner(req,env,u,h);return h.json(value,status)};
 if(m==='GET'){
  const client=q.get('client'),day=q.get('day');
  h.ok(uuid(client),'Alege firma.');await h.checkClient(env,u,client);const s=[u.workspace_id,client];
  if(suffix==='history'){
   h.ok(validQuery(q,['client']),'Filtre nevalide.');
   const row=await stored(env,h,s,id);if(!row)throw h.err(404,'Fișă inexistentă.');
   const versions=await h.all(env,'SELECT v.* FROM retail_tender_versions v JOIN retail_tender_reviews r ON r.id=v.review_id WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY v.version DESC LIMIT 101',...s,id);
   if(versions.length>VERSION_LIMIT)throw h.err(409,'Istoricul depășește limita.');
   return reply({row:await staleRow(row,env,h,s),versions:versions.map(project)});
  }
  if(p===base+'/source'){
   const document=q.get('document');h.ok(validQuery(q,['client','day','document'])&&uuid(document)&&validDueDate(day),'Alege ziua exactă și raportul Z.');
   const doc=await liveDocument(env,h,s,document),control=await h.first(env,'SELECT * FROM retail_tender_reviews WHERE workspace_id=? AND client_id=? AND document_id=? AND day=?',...s,document,day);
   if(!doc&&!control)throw h.err(404,'Raport Z inexistent.');
   const source=retailZSource(doc,day),source_hash=source?await liveHash(doc,h):null;
   const stale=!!control&&(!source||source_hash!==control.source_hash);
   return reply({source,source_hash,source_valid:!!source,control:control?{...project(control),stale}:null,stale});
  }
  if(p!==base)throw h.err(405,'Metodă nepermisă.');
  const pageText=q.get('page')??'0',page=Number(pageText);
  h.ok(validQuery(q,['client','day','page'])&&validDueDate(day)&&/^\d{1,2}$/.test(pageText)&&page<20,'Alege ziua și pagina.');
  const documents=await h.all(env,'SELECT '+zCols+" FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='z' AND d.status IN ('approved','exported') AND ("+dateExpr+")=? ORDER BY d.id LIMIT 101",...s,day);
  if(documents.length>SOURCE_LIMIT)throw h.err(409,'Peste 100 de rapoarte pentru ziua aleasă. Nu se afișează o listă incompletă.');
  const sources=[],hashes=new Map();
  for(const doc of documents){const source=retailZSource(doc,day);if(source){const source_hash=await liveHash(doc,h);sources.push({...source,source_hash});hashes.set(doc.id,source_hash)}}
  const records=await h.all(env,'SELECT * FROM retail_tender_reviews WHERE workspace_id=? AND client_id=? AND day=? ORDER BY created_at DESC,id LIMIT 26 OFFSET ?',...s,day,page*PAGE);
  if(page===19&&records.length>PAGE)throw h.err(409,'Peste 500 de fișe pentru ziua aleasă.');
  return reply({rows:records.slice(0,PAGE).map(r=>({...project(r),stale:hashes.get(r.document_id)!==r.source_hash})),sources,source_limit:SOURCE_LIMIT,page,next:records.length>PAGE?page+1:null});
 }
 if(m!=='POST'||p===base+'/source'||suffix==='history')throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,8192);
 h.ok(validQuery(q,[])&&uuid(b?.client)&&b.confirm===true,'Confirmă explicit firma și datele.');
 await h.checkClient(env,u,b.client);const s=[u.workspace_id,b.client],sa=await authArgs(req,u,h);
 let stmt,action,expected,newId=id;
 if(suffix==='review'){
  h.ok(shape(b,['client','version','state','reason','confirm'])&&version(b.version)&&['pending','reviewed','cancelled'].includes(b.state)&&clean(b.reason,180),'Confirmă starea, versiunea și motivul.');
  const old=await stored(env,h,s,id);if(!old)throw h.err(404,'Fișă inexistentă.');
  if(old.version!==b.version||old.state==='cancelled'||old.state===b.state)throw h.err(409,'Versiune sau stare depășită.');
  let guard='',ga=[];
  if(b.state!=='cancelled'){
   const doc=await liveDocument(env,h,s,old.document_id);
   if(!retailZSource(doc,old.day)||await liveHash(doc,h)!==old.source_hash)throw h.err(409,'Sursa Z s-a schimbat; corectează fișa înainte de revizuire.');
   guard=' AND '+sourceGuard;ga=sourceArgs(s,doc);
  }
  stmt=h.sql(env,'UPDATE retail_tender_reviews SET state=?,reason=?,version=version+1,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state<>\'cancelled\' AND '+owner+' AND '+clientGuard+guard,b.state,b.reason.trim(),u.id,...s,id,b.version,...sa,...s,...ga);
  action='retail_tender.'+({pending:'reopened',reviewed:'reviewed',cancelled:'cancelled'}[b.state]);expected=b.version+1;
 }else{
  h.ok(p===base&&shape(b,['client','id','version','document_id','source_hash','day','observed_reference','cash','card','other','settlement','fee','settlement_reference','confirm'])&&uuid(b.document_id)&&hash(b.source_hash)&&validDueDate(b.day),'Alege raportul Z și ziua exactă.');
  const create=b.id===undefined;h.ok(create?b.version===undefined:uuid(b.id)&&version(b.version),'Identificator sau versiune nevalidă.');
  const doc=await liveDocument(env,h,s,b.document_id);if(!doc)throw h.err(404,'Raport Z inexistent.');
  const source=retailZSource(doc,b.day);
  if(!source||await liveHash(doc,h)!==b.source_hash)throw h.err(409,'Sursa Z nu este eligibilă sau s-a schimbat.');
  let snapshot;try{snapshot=retailTenderSnapshot(source,b)}catch(e){throw h.err(400,e.message)}
  newId=create?h.uuid():b.id;
  if(create){
   stmt=h.sql(env,'INSERT INTO retail_tender_reviews(id,workspace_id,client_id,document_id,source_identity,day,source_hash,snapshot,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+clientGuard+' AND '+sourceGuard+' AND (SELECT count(*) FROM retail_tender_reviews WHERE workspace_id=? AND client_id=? AND day=?)<500 AND NOT EXISTS(SELECT 1 FROM retail_tender_reviews WHERE workspace_id=? AND client_id=? AND (document_id=? OR source_identity=?))',newId,...s,b.document_id,doc.duplicate_key,b.day,b.source_hash,JSON.stringify(snapshot),u.id,u.id,...sa,...s,...sourceArgs(s,doc),...s,b.day,...s,b.document_id,doc.duplicate_key);
   expected=1;action='retail_tender.created';
  }else{
   const old=await stored(env,h,s,newId);if(!old)throw h.err(404,'Fișă inexistentă.');
   if(old.day!==b.day||old.document_id!==b.document_id||old.source_identity!==doc.duplicate_key||old.version!==b.version||old.state==='cancelled')throw h.err(409,'Identitatea, ziua, versiunea sau starea nu permit corectura.');
   stmt=h.sql(env,"UPDATE retail_tender_reviews SET source_hash=?,snapshot=?,state='pending',reason='Corectură declarată',changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND document_id=? AND source_identity=? AND day=? AND id=? AND version=? AND state<>'cancelled' AND "+owner+' AND '+clientGuard+' AND '+sourceGuard,b.source_hash,JSON.stringify(snapshot),u.id,...s,b.document_id,doc.duplicate_key,b.day,newId,b.version,...sa,...s,...sourceArgs(s,doc));
   expected=b.version+1;action='retail_tender.corrected';
  }
 }
 const auditId=h.uuid(),audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",auditId,u.workspace_id,u.id,action,newId);
 await env.DB.batch([stmt,audit]);
 if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND user_id=? AND action=? AND target=?',auditId,u.workspace_id,u.id,action,newId))throw h.err(409,'Sursa, sesiunea, limita sau versiunea s-a modificat.');
 const row=await stored(env,h,s,newId);
 if(!row||row.version!==expected)throw h.err(409,'Versiunea s-a modificat; reîncarcă.');
 return reply({row:await staleRow(row,env,h,s)},expected===1?201:200);
}
