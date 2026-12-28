import {normalizeClientCui} from './client-import.js';
import {readBoundedJSON} from './request-limits.js';
import {accountingDay,validDueDate} from './workflow.js';

export const HISTORICAL_LIMITS=Object.freeze({batch:50,page:25,workspace:2000,versions:50});
export const HISTORICAL_CURRENCIES=Object.freeze(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
const KINDS=['expense','invoice','payment'],STATES=['pending','reviewed','rejected'],base='/api/historical-staging';
const uuid=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const fields=(v,allowed)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k));
const raw=(v,max)=>typeof v==='string'&&v.length<=max&&v.trim().length>0&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v);
const cui=normalizeClientCui;
const loc=v=>raw(v.file_name,160)&&raw(v.table_name,100)&&typeof v.file_sha256==='string'&&v.file_sha256.length===64&&/^[0-9a-f]{64}$/i.test(v.file_sha256)&&Number.isSafeInteger(v.record)&&v.record>0&&v.record<=100000000;
export function historicalMinor(v){
 if(typeof v!=='string')return null;
 const m=/^([+-]?)(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(v);
 if(!m||m[0]!==v)return null;const value=Number(m[2])*100+Number((m[3]??'').padEnd(2,'0'));
 return m[1]==='-'&&value!==0?-value:value;
}
const projection='r.id,r.client_id,c.name AS client_name,r.namespace,r.kind,r.source_id,r.owner_ref,r.owner_file_name,r.owner_file_sha256,r.owner_table_name,r.owner_record,r.owner_cui,r.file_name,r.file_sha256,r.table_name,r.record,r.source_date,r.amount_text,r.amount_minor,r.currency,r.reference,r.invoice_ref,r.state,r.revision,r.created_at,r.updated_at';
const from=' FROM historical_staging r JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id';
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
async function write(env,h,stmts){
 try{return await env.DB.batch(stmts)}catch(e){
  if(/historical_guard|historical_immutable|UNIQUE constraint failed: historical_|NOT NULL constraint failed: historical_staging.workspace_id/.test(String(e.message)))throw h.err(409,'Sursa este duplicată, legătura nu este disponibilă, sesiunea sau revizia s-a schimbat ori limita a fost atinsă.');
  throw e;
 }
}
const audit=(env,h,u,action,id)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,? ,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,id);
async function row(env,h,u,id){
 const r=await h.first(env,'SELECT '+projection+from+' WHERE r.workspace_id=? AND r.id=?',u.workspace_id,id);
 if(!r)throw h.err(404,'Rând istoric inexistent.');return r;
}
export async function handleHistoricalStaging(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()],lim=HISTORICAL_LIMITS,today=accountingDay();
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(p===base&&m==='GET'){
  const client=q.get('client')??'',kind=q.get('kind')??'',state=q.get('state')??'',pageText=q.get('page')??'0',page=Number(pageText);
  h.ok(keys.every(k=>['client','kind','state','page'].includes(k)&&q.getAll(k).length===1)&&(!client||uuid(client))&&(!kind||KINDS.includes(kind))&&(!state||STATES.includes(state))&&/^\d{1,2}$/.test(pageText)&&page<Math.ceil(lim.workspace/lim.page),'Filtre invalide.');
  if(client)await h.checkClient(env,u,client);
  // All counts and the current page are from one native snapshot.
  const r=await h.first(env,"WITH scoped AS (SELECT "+projection+from+" WHERE r.workspace_id=? AND (?='' OR r.client_id=?) AND (?='' OR r.kind=?)), matched AS (SELECT * FROM scoped WHERE ?='' OR state=?), page AS (SELECT * FROM matched ORDER BY source_date DESC,id LIMIT ? OFFSET ?) SELECT (SELECT count(*) FROM scoped WHERE state='pending') pending,(SELECT count(*) FROM scoped WHERE state='reviewed') reviewed,(SELECT count(*) FROM scoped WHERE state='rejected') rejected,(SELECT count(*) FROM matched) matched,(SELECT json_group_array(json_object("+projection.split(',').map(x=>{const k=x.includes(' AS ')?x.split(' AS ')[1]:x.split('.')[1];return "'"+k+"',"+k}).join(',')+")) FROM page) rows",u.workspace_id,client,client,kind,kind,state,state,lim.page,page*lim.page);
  const counts={pending:r.pending,reviewed:r.reviewed,rejected:r.rejected};
  return h.json({today,rows:JSON.parse(r.rows),counts,filtered:counts.pending+counts.reviewed+counts.rejected,matched:r.matched,page,next:(page+1)*lim.page<r.matched?page+1:null,limits:lim,currencies:HISTORICAL_CURRENCIES});
 }
 h.ok(keys.length===0,'Parametri nevalizi.');
 const match=p.match(/^\/api\/historical-staging\/([a-f0-9-]{36})\/(review|history)$/),id=match?.[1],suffix=match?.[2];
 if(p!==base&&(!uuid(id)||!suffix))throw h.err(404,'Operațiune inexistentă.');
 if(suffix==='history'&&m==='GET'){
  await row(env,h,u,id);
  const versions=await h.all(env,'SELECT version_no,revision,state,reason,changed_at FROM historical_staging_versions WHERE staging_id=? ORDER BY version_no DESC LIMIT '+(lim.versions+1),id);
  if(versions.length>lim.versions)throw h.err(409,'Istoric indisponibil.');
  return h.json({versions,limit:lim.versions});
 }
 if(m!=='POST'||suffix==='history')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'historical-staging-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,p===base?64000:4096),sa=[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
 if(p===base){
  h.ok(fields(b,['namespace','client_id','owner','rows','confirm'])&&b.confirm===true&&typeof b.namespace==='string'&&/^[a-z0-9][a-z0-9._-]{0,79}$/.test(b.namespace)&&b.namespace===b.namespace.trim()&&uuid(b.client_id)&&Array.isArray(b.rows)&&b.rows.length>=1&&b.rows.length<=lim.batch,'Confirmă importul istoric, firma, spațiul sursă și 1–50 rânduri.');
  const client=await h.checkClient(env,u,b.client_id),o=b.owner;
  h.ok(fields(o,['source_id','file_name','file_sha256','table_name','record','cui'])&&raw(o.source_id,160)&&loc(o)&&cui(o.cui)!==null&&cui(o.cui)===cui(client.cui),'Dovada firmei sursă trebuie să corespundă exact CUI-ului firmei selectate.');
  const matching=(await h.all(env,'SELECT id,cui FROM clients WHERE workspace_id=?',u.workspace_id)).filter(v=>cui(v.cui)===cui(o.cui));
  h.ok(matching.length===1&&matching[0].id===client.id,'CUI-ul sursă corespunde mai multor firme din cabinet sau nu poate fi identificat unic.');
  const inputs=b.rows.map(v=>{
   h.ok(fields(v,['kind','source_id','owner_ref','file_name','file_sha256','table_name','record','source_date','amount_text','currency','reference','invoice_ref'])&&KINDS.includes(v.kind)&&raw(v.source_id,160)&&v.owner_ref===o.source_id&&loc(v)&&validDueDate(v.source_date)&&v.source_date<=today&&historicalMinor(v.amount_text)!==null&&HISTORICAL_CURRENCIES.includes(v.currency)&&(!Object.hasOwn(v,'reference')||v.reference===''||raw(v.reference,160))&&(v.kind==='payment'?raw(v.invoice_ref,160):!Object.hasOwn(v,'invoice_ref')),'Rând sursă invalid: identificator, proveniență, dată, sumă, monedă sau legătură.');
   return {...v,id:h.uuid(),revision:h.uuid(),amount_minor:historicalMinor(v.amount_text)};
  });
  const stmts=[];
  // Insert invoices before payments; trigger validates the live scoped link,
  // including an invoice just inserted inside this same transaction.
  for(const v of [...inputs].sort((a,b)=>(a.kind==='payment')-(b.kind==='payment'))){
   const cols='id,workspace_id,client_id,namespace,kind,source_id,owner_ref,owner_file_name,owner_file_sha256,owner_table_name,owner_record,owner_cui,file_name,file_sha256,table_name,record,source_date,amount_text,amount_minor,currency,reference,invoice_ref,created_by,changed_by,revision';
   // Failed live owner or firm guard yields NOT NULL abort, never a silent
   // dropped row in a batch. The unique constraints also abort all rows.
   stmts.push(h.sql(env,'INSERT INTO historical_staging('+cols+') VALUES(?,CASE WHEN '+session+' AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=? AND cui=?) THEN ? ELSE NULL END,'+Array(23).fill('?').join(',')+')',v.id,...sa,u.workspace_id,client.id,client.cui,u.workspace_id,client.id,b.namespace,v.kind,v.source_id,o.source_id,o.file_name,o.file_sha256.toLowerCase(),o.table_name,o.record,cui(o.cui),v.file_name,v.file_sha256.toLowerCase(),v.table_name,v.record,v.source_date,v.amount_text,v.amount_minor,v.currency,v.reference??'',v.invoice_ref??null,u.id,u.id,v.revision));
   stmts.push(audit(env,h,u,'historical_staging.created',v.id));
  }
  await write(env,h,stmts);
  const rows=await h.all(env,'SELECT '+projection+from+' WHERE r.workspace_id=? AND r.id IN (SELECT value FROM json_each(?))',u.workspace_id,JSON.stringify(inputs.map(v=>v.id)));
  const byId=new Map(rows.map(v=>[v.id,v]));return h.json({rows:inputs.map(v=>byId.get(v.id))},201);
 }
 h.ok(fields(b,['revision','state','reason','confirm'])&&b.confirm===true&&uuid(b.revision)&&STATES.includes(b.state)&&raw(b.reason,180),'Confirmă revizia, starea și motivul.');
 const old=await row(env,h,u,id);
 if(old.revision!==b.revision||old.state===b.state)throw h.err(409,'Revizie depășită sau stare neschimbată.');
 const revision=h.uuid(),event={pending:'reopened',reviewed:'reviewed',rejected:'rejected'}[b.state];
 const results=await write(env,h,[h.sql(env,'UPDATE historical_staging SET state=?,reason=?,revision=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND '+session+' RETURNING revision',b.state,b.reason,revision,u.id,id,u.workspace_id,b.revision,...sa),audit(env,h,u,'historical_staging.'+event,id)]);
 if(results[0]?.results?.[0]?.revision!==revision)throw h.err(409,'Revizie depășită sau sesiune expirată.');
 return h.json({row:await row(env,h,u,id)});
}
