// Owner-private review of independent historical ledger evidence; no journal postings.
import {projectLedgerMigration} from './ledger-migration-model.js';
import {normalizeClientCui} from './client-import.js';
import {readBoundedJSON} from './request-limits.js';
import {accountingDay} from './workflow.js';

const base='/api/historical-ledger';
export const HISTORICAL_LEDGER_LIMITS=Object.freeze({body:640000,page:25,workspace:200,versions:50});
const kinds=['opening','transactions','closing'],states=['pending','reviewed','acknowledged','rejected'];
const keys=(v,allowed)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===allowed.length&&allowed.every(k=>Object.hasOwn(v,k));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v)&&v.length===36;
const raw=(v,max)=>typeof v==='string'&&v.length<=max&&v.trim().length>0&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v);
const locator=v=>raw(v.file_name,160)&&!/[\\/]/.test(v.file_name)&&raw(v.table_name,100)&&typeof v.file_sha256==='string'&&v.file_sha256.length===64&&/^[0-9a-f]{64}$/.test(v.file_sha256);
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=o.id))";
const select='l.id,l.client_id,c.name AS client_name,l.namespace,l.source,l.period_from AS "from",l.period_to AS "to",l.currency,l.projection_status,l.state,l.revision,l.created_at,l.updated_at';
const join=' FROM historical_ledger l JOIN clients c ON c.id=l.client_id AND c.workspace_id=l.workspace_id';
const audit=(env,h,u,act,id)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,? ,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'historical_ledger.'+act,id);
async function write(env,h,stmts){
 try{return await env.DB.batch(stmts)}catch(e){
  if(/historical_ledger_guard|historical_ledger_immutable|UNIQUE constraint failed: historical_ledger|NOT NULL constraint failed: historical_ledger.workspace_id/.test(String(e.message)))throw h.err(409,'Dovada este duplicată, firma ori sesiunea s-a schimbat sau limita istoricului a fost atinsă.');
  throw e;
 }
}
async function detail(env,h,u,id){
 const r=await h.first(env,'SELECT '+select+',l.owner_json,l.provenance_json,l.projection_json,l.opening,l.transactions,l.closing,l.reason'+join+' WHERE l.workspace_id=? AND l.id=?',u.workspace_id,id);
 if(!r)throw h.err(404,'Verificarea istorică nu există.');
 const {owner_json,provenance_json,projection_json,...row}=r;
 return {...row,owner:JSON.parse(owner_json),provenance:JSON.parse(provenance_json),projection:JSON.parse(projection_json)};
}
const jsonFingerprint=projection=>{
 // Irrespective of CSV row order / quoting, equivalent data has the same
 // canonical fingerprint; record numbers are provenance, not financial identity.
 const e=projection.entries;
 if(!e||!kinds.every(k=>Array.isArray(e[k])))return null;
 return JSON.stringify([projection.source,projection.from,projection.to,projection.currency,...kinds.map(k=>e[k].map(({record,...entry})=>JSON.stringify(Object.entries(entry).sort(([a],[b])=>a<b?-1:a>b?1:0))).sort())]);
};
export async function handleHistoricalLedger(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,queryKeys=[...q.keys()],lim=HISTORICAL_LEDGER_LIMITS;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(await h.first(env,'SELECT 1 FROM team_members WHERE user_id=?',u.id))throw h.err(403,'Verificarea istorică este privată cabinetului.');
 if(p===base&&m==='GET'){
  const client=q.get('client')??'',pageText=q.get('page')??'0',page=Number(pageText);
  h.ok(queryKeys.every(k=>['client','page'].includes(k)&&q.getAll(k).length===1)&&(!client||uuid(client))&&/^\d{1,2}$/.test(pageText)&&page<Math.ceil(lim.workspace/lim.page),'Filtre invalide.');
  if(client)await h.checkClient(env,u,client);
  // Count and paginated result are generated from the same snapshot.
  const r=await h.first(env,"WITH scoped AS (SELECT "+select+join+" WHERE l.workspace_id=? AND (?='' OR l.client_id=?)), page AS (SELECT * FROM scoped ORDER BY \"to\" DESC,id LIMIT ? OFFSET ?) SELECT (SELECT count(*) FROM scoped) matched,(SELECT json_group_array(json_object('id',id,'client_id',client_id,'client_name',client_name,'namespace',namespace,'source',source,'from',\"from\",'to',\"to\",'currency',currency,'projection_status',projection_status,'state',state,'revision',revision,'created_at',created_at,'updated_at',updated_at)) FROM page) rows",u.workspace_id,client,client,lim.page,page*lim.page);
  return h.json({rows:JSON.parse(r.rows),matched:r.matched,page,next:(page+1)*lim.page<r.matched?page+1:null,limits:lim});
 }
 h.ok(queryKeys.length===0,'Parametri nevalizi.');
 const match=p.match(/^\/api\/historical-ledger\/([a-f0-9-]{36})(?:\/(review|history))?$/),id=match?.[1],suffix=match?.[2];
 if(p!==base&&!uuid(id))throw h.err(404,'Operațiune inexistentă.');
 if(id&&m==='GET'&&!suffix)return h.json({row:await detail(env,h,u,id)});
 if(id&&m==='GET'&&suffix==='history'){
  await detail(env,h,u,id);
  const versions=await h.all(env,'SELECT version_no,revision,state,reason,changed_by,changed_at FROM historical_ledger_versions WHERE ledger_id=? ORDER BY version_no DESC LIMIT '+(lim.versions+1),id);
  if(versions.length>lim.versions)throw h.err(409,'Istoric indisponibil.');
  return h.json({versions,limit:lim.versions});
 }
 if(m!=='POST'||(id&&suffix!=='review'))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'historical-ledger-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,p===base?lim.body:4096),sa=[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
 if(p===base){
  h.ok(keys(b,['namespace','client_id','owner','from','to','currency','opening','transactions','closing','provenance','confirm'])&&b.confirm===true&&uuid(b.client_id)&&typeof b.namespace==='string'&&/^[a-z0-9][a-z0-9._-]{0,79}$/.test(b.namespace)&&b.namespace===b.namespace.trim(),'Confirmă firma, spațiul sursă, perioada, moneda și cele trei dovezi independente.');
  const client=await h.checkClient(env,u,b.client_id),o=b.owner,cui=normalizeClientCui(o?.cui);
  h.ok(keys(o,['source_id','file_name','file_sha256','table_name','record','cui'])&&raw(o.source_id,160)&&locator(o)&&Number.isSafeInteger(o.record)&&o.record>0&&o.record<=100000000&&cui!==null&&cui===normalizeClientCui(client.cui),'CUI-ul sursă trebuie să corespundă exact firmei selectate.');
  const matching=(await h.all(env,'SELECT id,cui FROM clients WHERE workspace_id=?',u.workspace_id)).filter(v=>normalizeClientCui(v.cui)===cui);
  h.ok(matching.length===1&&matching[0].id===client.id,'CUI-ul sursă nu identifică unic firma în cabinet.');
  h.ok(keys(b.provenance,kinds)&&kinds.every(k=>keys(b.provenance[k],['file_name','file_sha256','table_name'])&&locator(b.provenance[k])&&typeof b[k]==='string'),'Proveniență incompletă sau invalidă.');
  const hashes=await Promise.all(kinds.map(k=>h.sha(b[k])));
  h.ok(hashes.every((hash,i)=>hash===b.provenance[kinds[i]].file_sha256)&&hashes[1]!==hashes[0]&&hashes[1]!==hashes[2]&&(hashes[0]!==hashes[2]||b.from===b.to&&b.provenance.opening.file_name!==b.provenance.closing.file_name)&&!hashes.includes(o.file_sha256),'Amprentele SHA-256 nu corespund celor trei surse CSV independente.');
  h.ok(typeof b.from==='string'&&typeof b.to==='string'&&b.to<=accountingDay(),'Perioada istorică nu poate include date viitoare.');
  const projection=await projectLedgerMigration({opening:b.opening,transactions:b.transactions,closing:b.closing,source:o.source_id,from:b.from,to:b.to,currency:b.currency});
  h.ok(projection&&['matched','mismatch'].includes(projection.status)&&projection.withheld!==true,'Dovezile nu formează un set istoric valid; corectează sursele înainte de import.');
  h.ok(hashes[0]!==hashes[2]||projection.lines_count===0,'Soldurile sursă identice în aceeași zi sunt acceptate numai fără mișcare.');
  const canonical=jsonFingerprint(projection);
  h.ok(canonical!==null,'Proiecția istorică este incompletă.');
  const fingerprint=await h.sha(canonical),id=h.uuid(),revision=h.uuid();
  // All sources/history are inserted by the native trigger in the same
  // transaction. A lost live session or changed firm aborts the snapshot.
  const stmt=h.sql(env,'INSERT INTO historical_ledger(id,workspace_id,client_id,namespace,source,owner_cui,owner_json,period_from,period_to,currency,opening,transactions,closing,provenance_json,projection_json,projection_status,fingerprint,revision,created_by,changed_by) VALUES(?,CASE WHEN '+ownerGuard+' AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=? AND cui=?) THEN ? ELSE NULL END,'+Array(18).fill('?').join(',')+')',id,...sa,u.workspace_id,client.id,client.cui,u.workspace_id,client.id,b.namespace,o.source_id,cui,JSON.stringify(o),b.from,b.to,b.currency,b.opening,b.transactions,b.closing,JSON.stringify(b.provenance),JSON.stringify(projection),projection.status,fingerprint,revision,u.id,u.id);
  await write(env,h,[stmt,audit(env,h,u,'created',id)]);
  return h.json({row:await detail(env,h,u,id)},201);
 }
 h.ok(keys(b,['revision','state','reason','confirm'])&&b.confirm===true&&uuid(b.revision)&&states.includes(b.state)&&raw(b.reason,180),'Confirmă revizia, starea și motivul.');
 const old=await detail(env,h,u,id);
 if(old.revision!==b.revision||old.state===b.state||old.state!=='pending'&&b.state!=='pending')throw h.err(409,'Revizie depășită, stare neschimbată sau necesită redeschiderea verificării.');
 h.ok((b.state!=='reviewed'||old.projection_status==='matched')&&(b.state!=='acknowledged'||old.projection_status==='mismatch'),'Diferențele pot fi consemnate, dar nu marcate drept reconciliate.');
 const revision=h.uuid(),event=b.state==='pending'?'reopened':b.state;
 const results=await write(env,h,[h.sql(env,'UPDATE historical_ledger SET state=?,reason=?,revision=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND '+ownerGuard+' RETURNING revision',b.state,b.reason,revision,u.id,id,u.workspace_id,b.revision,...sa),audit(env,h,u,event,id)]);
 if(results[0]?.results?.[0]?.revision!==revision)throw h.err(409,'Revizie depășită sau sesiune expirată.');
 return h.json({row:await detail(env,h,u,id)});
}
