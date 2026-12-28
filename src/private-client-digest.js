// Owner-only manual digest of selected published-report metadata and declared obligations.
// Sources (concept only): https://econtalink.ro/clientii-tai/
// https://econtalink.ro/obligatii-de-plata-automatizare/
// https://blog.smartbill.ro/raportari-lunare-clienti-managerconta/
// BookStack MIT history concept: https://www.bookstackapp.com/docs/admin/other-config/
// No external code, AI, file read, fiscal interpretation, publish, ACK or payment actions.
import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate} from './workflow.js';
const BASE='/api/private-client-digest';
export const PRIVATE_CLIENT_DIGEST_LIMITS=Object.freeze({page:25,records:200,revisions:50,selection:20,bullets:8,note:300});
const L=PRIVATE_CLIENT_DIGEST_LIMITS;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const segment=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const controls=/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
// Safety screening is deliberately conservative, not a promise of PII detection.
// User must use opaque local aliases and synthetic/anonymized notes.
const sensitive=/@|https?:|www\.|\b\d{13}\b|\b07\d{8}\b|(?:\+40)\s*\d|\b(?:bearer\s+|sk_live_|sk_test_|ghp_|github_pat_|eyJ[a-zA-Z0-9_-]+\.)|\b(?:password|parola|parolă|token|secret|pin|cnp)\s*[:=]/iu;

const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";

const types=['obligation','report'];
const note=(x,required=false)=>{if(typeof x!=='string'||x.trim().length>L.note||required&&!x.trim()||controls.test(x)||sensitive.test(x))throw Error('Folosește numai note anonimizate, fără URL-uri, date personale ori credențiale.');return x.trim().normalize('NFC');};
export function digestSelection(period,selection){
 if(!validPeriod(period)||!Array.isArray(selection)||selection.length<1||selection.length>L.selection||selection.some(s=>!exact(s,['type','id'])||!types.includes(s.type)||!uuid(s.id)))throw Error('Alege luna și 1–20 referințe distincte.');
 const ordered=selection.map(s=>({type:s.type,id:s.id})).sort((a,b)=>a.type<b.type?-1:a.type>b.type?1:a.id<b.id?-1:a.id>b.id?1:0);
 if(new Set(ordered.map(s=>s.type+':'+s.id)).size!==ordered.length)throw Error('Referințele trebuie să fie distincte.');
 return ordered;
}
export function digestNotes(bullets,n,revision=false){
 if(!Array.isArray(bullets)||bullets.length<1||bullets.length>L.bullets)throw Error('Introdu 1–8 observații manuale.');
 return {bullets:bullets.map(x=>note(x,true)),note:note(n,revision)};
}
// Raw stamps are ephemeral SQL compare operands only, never persisted or returned.
// Original arbitrary titles/category/reference/names/keys and actor IDs are not projected.
const reportStamp="json_array(r.id,r.workspace_id,r.client_id,r.period,r.title,r.kind,r.name,r.object_key,r.sha256,r.size_bytes,r.state,r.published_by,r.created_at,r.revoked_at)";
const obligationStamp="json_array(o.id,o.workspace_id,o.client_id,o.period,o.title,o.category,o.due_date,o.amount_cents,o.state,o.reference,o.created_by,o.created_at,o.confirmed_at,o.acknowledged_at,o.acknowledged_by,o.updated_at)";
const reportProjection="json_object('type','report','id',r.id,'kind',r.kind,'state',r.state,'sha256',r.sha256,'size_bytes',r.size_bytes,'created_at',r.created_at)";
const obligationProjection="json_object('type','obligation','id',o.id,'category','obligation','due_date',o.due_date,'amount_cents',o.amount_cents,'state',o.state,'confirmed_at',o.confirmed_at,'acknowledged_at',o.acknowledged_at,'created_at',o.created_at)";
const reportEligible="r.state='published' AND r.revoked_at IS NULL AND r.object_key=r.workspace_id||'/'||r.client_id||'/reports/'||r.id";
const obligationEligible="o.state IN ('open','paid')";
const selectionCTE="WITH wanted AS (SELECT json_extract(value,'$.type') AS type,json_extract(value,'$.id') AS id,json_extract(value,'$.stamp') AS stamp FROM json_each(?)), current_sources AS (SELECT 'report' AS type,r.id,"+reportStamp+" AS stamp,"+reportProjection+" AS projection FROM wanted w JOIN hub_reports r ON w.type='report' AND r.id=w.id WHERE r.workspace_id=? AND r.client_id=? AND r.period=? AND "+reportEligible+" UNION ALL SELECT 'obligation',o.id,"+obligationStamp+","+obligationProjection+" FROM wanted w JOIN hub_obligations o ON w.type='obligation' AND o.id=w.id WHERE o.workspace_id=? AND o.client_id=? AND o.period=? AND "+obligationEligible+") ";
const timestamp=x=>typeof x==='string'&&/^20\d{2}-\d{2}-\d{2}(?: \d{2}:\d{2}:\d{2}|T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)$/.test(x)&&validDueDate(x.slice(0,10))&&Number.isFinite(Date.parse(x.replace(' ','T')+(x.includes(' ')?'Z':'')));
function safeSource(s){
 if(!s||!uuid(s.id)||!timestamp(s.created_at))return false;
 if(s.type==='report')return exact(s,['type','id','kind','state','sha256','size_bytes','created_at'])&&['balanta','jurnal','declaratie','recipisa','situatie','altul'].includes(s.kind)&&s.state==='published'&&hash(s.sha256)&&Number.isSafeInteger(s.size_bytes)&&s.size_bytes>0&&s.size_bytes<=10000000;
 return exact(s,['type','id','category','due_date','amount_cents','state','confirmed_at','acknowledged_at','created_at'])&&s.type==='obligation'&&s.category==='obligation'&&validDueDate(s.due_date)&&Number.isSafeInteger(s.amount_cents)&&s.amount_cents>0&&s.amount_cents<=999999999999&&['open','paid'].includes(s.state)&&(s.state==='paid'?timestamp(s.confirmed_at):s.confirmed_at===null)&&(s.acknowledged_at===null||timestamp(s.acknowledged_at));
}
export function digestSnapshot(items){
 const reports=[],obligations=[];let open_cents=0,paid_cents=0;
 for(const s of items){
  if(!safeSource(s))throw Error('Metadate sursă nevalide.');
  if(s.type==='report')reports.push(s);else{obligations.push(s);if(s.state==='open')open_cents+=s.amount_cents;else paid_cents+=s.amount_cents;}
 }
 return {reports,obligations,totals:{open_cents,paid_cents}};
}
async function selectionState(env,h,scope,period,selection){
 const rows=await h.all(env,selectionCTE+'SELECT type,id,stamp,projection FROM current_sources ORDER BY type,id',JSON.stringify(selection),...scope,period,...scope,period);
 if(rows.length!==selection.length||rows.some((r,i)=>r.type!==selection[i].type||r.id!==selection[i].id))return null;
 let snapshot;try{snapshot=digestSnapshot(rows.map(r=>JSON.parse(r.projection)))}catch{return null}
 const guards=rows.map(r=>({type:r.type,id:r.id,stamp:r.stamp}));
 const source_hash=await h.sha(JSON.stringify([scope,period,guards]));
 return {snapshot,source_hash,guards};
}
const newest="NOT EXISTS(SELECT 1 FROM private_client_digest n WHERE n.id=d.id AND n.revision>d.revision)";
const recordCols="d.id,d.revision,d.period,d.selection_json,d.snapshot_json,d.source_hash,d.bullets_json,d.note,d.created_at";
const offset=(q,h)=>{const x=q.get('offset')??'0';h.ok(/^\d{1,5}$/.test(x)&&Number(x)<=10000,'Pagină nevalidă.');return Number(x)};
const strict=(q,h,ks)=>h.ok([...q.keys()].every(k=>ks.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
async function publicRecord(env,h,scope,r){
 const selection=JSON.parse(r.selection_json),state=await selectionState(env,h,scope,r.period,selection);
 return {id:r.id,revision:r.revision,period:r.period,selection,snapshot:JSON.parse(r.snapshot_json),source_hash:r.source_hash,source_stale:!state||state.source_hash!==r.source_hash,bullets:JSON.parse(r.bullets_json),note:r.note,created_at:r.created_at};
}
async function recordPage(env,h,scope,rows,off){
 const result=[];for(let i=0;i<Math.min(rows.length,L.page);i+=5)result.push(...await Promise.all(rows.slice(i,Math.min(i+5,L.page)).map(r=>publicRecord(env,h,scope,r))));
 return {result,next:rows.length>L.page?off+L.page:null};
}
export async function handlePrivateClientDigest(req,env,u,h){
 const {pathname:p,searchParams:q}=new URL(req.url),m=req.method;if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const sessionHash=await h.sha(h.tokenFrom(req)),sa=()=>[sessionHash,u.id,h.now(),u.workspace_id];
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS active WHERE '+ownerGuard,...sa()))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');};
 const reply=async(value,status=200)=>{await live();return h.json(value,status)};
 async function scoped(client){h.ok(segment(client),'Alege firma.');await h.checkClient(env,u,client);return [u.workspace_id,client]}
 async function current(scope,id){const r=await h.first(env,'SELECT '+recordCols+' FROM private_client_digest d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND '+newest,...scope,id);if(!r)throw h.err(404,'Fișă inexistentă.');return r}
 function selection(period,s){try{return digestSelection(period,s)}catch(e){throw h.err(400,e.message)}}
 async function selected(scope,period,refs){const state=await selectionState(env,h,scope,period,refs);if(!state)throw h.err(409,'Datele selectate nu mai sunt disponibile sau sunt nevalide.');return state}
 await live();
 if(m==='GET'){
  strict(q,h,p===BASE+'/sources'?['client','period','type','offset']:['client','offset']);
  const scope=await scoped(q.get('client')),off=offset(q,h);
  if(p===BASE){const pg=await recordPage(env,h,scope,await h.all(env,'SELECT '+recordCols+' FROM private_client_digest d WHERE d.workspace_id=? AND d.client_id=? AND '+newest+' ORDER BY d.period DESC,d.id LIMIT ? OFFSET ?',...scope,L.page+1,off),off);return reply({records:pg.result,next:pg.next,limits:L})}
  if(p===BASE+'/sources'){
   const period=q.get('period'),type=q.get('type');h.ok(validPeriod(period)&&types.includes(type),'Alege luna și tipul sursei.');
   const query=type==='report'?'SELECT '+reportProjection+' AS projection FROM hub_reports r WHERE r.workspace_id=? AND r.client_id=? AND r.period=? AND '+reportEligible+' ORDER BY r.id LIMIT ? OFFSET ?':'SELECT '+obligationProjection+' AS projection FROM hub_obligations o WHERE o.workspace_id=? AND o.client_id=? AND o.period=? AND '+obligationEligible+' ORDER BY o.id LIMIT ? OFFSET ?';
   const rows=await h.all(env,query,...scope,period,L.page+1,off);
   const sources=rows.slice(0,L.page).map(r=>JSON.parse(r.projection));if(sources.some(s=>!safeSource(s)))throw h.err(409,'Metadate sursă nevalide.');
   return reply({sources,next:rows.length>L.page?off+L.page:null});
  }
  const [id,action,...rest]=p.slice(BASE.length+1).split('/');h.ok(uuid(id)&&!rest.length&&(!action||action==='history'),'Fișă nevalidă.');
  const r=await current(scope,id);if(!action)return reply({record:await publicRecord(env,h,scope,r)});
  const pg=await recordPage(env,h,scope,await h.all(env,'SELECT '+recordCols+' FROM private_client_digest d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? ORDER BY d.revision DESC LIMIT ? OFFSET ?',...scope,id,L.page+1,off),off);return reply({history:pg.result,next:pg.next});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');strict(q,h,[]);
 const b=await readBoundedJSON(req,h.err,8192);
 if(p===BASE+'/preview'){
  h.ok(exact(b,['client','period','selection']),'Alege referințele explicite.');const scope=await scoped(b.client),refs=selection(b.period,b.selection),s=await selected(scope,b.period,refs);
  return reply({period:b.period,selection:refs,snapshot:s.snapshot,source_hash:s.source_hash});
 }
 await h.limit(req,env,'private-client-digest-'+u.workspace_id);
 const create=p===BASE,match=p.match(/^\/api\/private-client-digest\/([a-f0-9-]{36})\/revision$/),fields=['client','period','selection','source_hash','bullets','note','confirm'];
 h.ok((create||match&&uuid(match[1]))&&exact(b,create?fields:[...fields,'revision'])&&b.confirm===true&&hash(b.source_hash),'Confirmă instantaneul previzualizat.');
 const scope=await scoped(b.client),id=create?h.uuid():match[1],prior=create?null:await current(scope,id),revision=create?0:b.revision;
 h.ok(Number.isSafeInteger(revision)&&revision>=0&&revision<L.revisions,'Revizie nevalidă.');
 if(prior&&(prior.revision!==revision||prior.period!==b.period))throw h.err(409,'Luna este fixă sau revizia s-a modificat.');
 const refs=selection(b.period,b.selection);let notes;try{notes=digestNotes(b.bullets,b.note,!create)}catch(e){throw h.err(400,e.message)}
 const s=await selected(scope,b.period,refs);if(s.source_hash!==b.source_hash)throw h.err(409,'Sursele s-au modificat. Refă previzualizarea.');
 const cap=create?" AND (SELECT COUNT(*) FROM private_client_digest d WHERE d.workspace_id=? AND d.client_id=? AND d.revision=1)<?":"";
 const query=selectionCTE+"INSERT INTO private_client_digest(id,revision,workspace_id,client_id,period,selection_json,snapshot_json,source_hash,bullets_json,note,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE "+ownerGuard+" AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?) AND COALESCE((SELECT MAX(d.revision) FROM private_client_digest d WHERE d.id=? AND d.workspace_id=? AND d.client_id=?),0)=?"+cap+" AND (SELECT COUNT(*) FROM current_sources)=? AND NOT EXISTS(SELECT 1 FROM current_sources c JOIN wanted w ON c.type=w.type AND c.id=w.id WHERE c.stamp IS NOT w.stamp) RETURNING id,revision";
 let result;try{result=await env.DB.batch([h.sql(env,query,JSON.stringify(s.guards),...scope,b.period,...scope,b.period,id,revision+1,...scope,b.period,JSON.stringify(refs),JSON.stringify(s.snapshot),s.source_hash,JSON.stringify(notes.bullets),notes.note,u.id,...sa(),...scope,id,...scope,revision,...(create?[...scope,L.records]:[]),refs.length),
  h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,create?'private_client_digest.created':'private_client_digest.revised',id)]);
 }catch(e){if(/private_client_digest_guard|UNIQUE constraint failed/.test(String(e.message)))throw h.err(409,'Sinteză existentă, sursă sau revizie modificată.');throw e}
 if(!result[0]?.results?.[0])throw h.err(409,'Sursele, sesiunea, revizia ori limita s-au modificat. Refă previzualizarea.');
 const inserted=await h.first(env,'SELECT '+recordCols+' FROM private_client_digest d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.revision=?',...scope,id,revision+1);
 if(!inserted)throw h.err(409,'Revizia nu mai este disponibilă.');
 return reply({record:await publicRecord(env,h,scope,inserted)},201);
}
