// Owner-only, read-only D1 metadata inventory. No R2 access of any kind,
// backup execution, restore action, object existence or integrity claim.
import {buildRecoveryManifestPreview,RecoveryIntegrityError,RECOVERY_INTEGRITY_LIMITS} from './recovery-integrity-model.js';

const families=['document','export','report'];
const segment=x=>typeof x==='string'&&x.length>=1&&x.length<=RECOVERY_INTEGRITY_LIMITS.segmentChars&&/^[A-Za-z0-9_-]+$/.test(x)&&!/\s/.test(x);
const tokenOk=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]{64}$/.test(x);
const ownerSession="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const pageSize=RECOVERY_INTEGRITY_LIMITS.rows,fieldLimit=RECOVERY_INTEGRITY_LIMITS.segmentChars+1,keyLimit=fieldLimit*3+16;
// SQLite text substr() can stop at embedded NUL. Never let a truncated
// corrupt value look canonical, hash-shaped or like a different identifier.
const bounded=(column,limit)=>"CASE WHEN typeof("+column+")='text' AND instr("+column+",char(0))=0 THEN substr("+column+",1,"+limit+") WHEN "+column+" IS NULL THEN NULL ELSE '[invalid]' END";
const familyState=(f,s)=>f==='document'&&['review','approved','exported','rejected','archived','deleting'].includes(s)||f==='report'&&['published','revoked'].includes(s)||f==='export'&&s==='recorded'?s:'unknown';

function parseCursor(client,value){
 if(value===null)return {family:-1,id:''};
 if(value.length>fieldLimit*2+16)return null;
 const parts=value.split(':');
 if(parts.length!==3||parts[0]!==client||!families.includes(parts[1])||!segment(parts[2]))return null;
 return {family:families.indexOf(parts[1]),id:parts[2]};
}
// Count exact metadata in the selected scope, independent of the cursor. The
// page and counts are obtained by one SQL SELECT (one database read snapshot).
// Take at most N+1 from each ordered family before merging, so we never transfer
// or materialize an unbounded result in the Worker. Existing indexes constrain
// document/report scope; exact counts necessarily inspect matching metadata.
const pageCTE=(name,table,alias,ordinal,hash,size,state)=>name+" AS (SELECT "+ordinal+" AS family_order,'"+families[ordinal]+"' AS family,"+alias+".id AS sort_id,"+bounded(alias+".id",fieldLimit)+" AS id,"+alias+".workspace_id,"+alias+".client_id,"+bounded(alias+".object_key",keyLimit)+" AS object_key,"+hash+" AS sha256,"+size+" AS size_bytes,"+state+" AS record_state FROM "+table+" "+alias+" JOIN scope c ON c.id="+alias+".client_id AND c.workspace_id="+alias+".workspace_id CROSS JOIN cursor k WHERE k.family_order<"+ordinal+" OR (k.family_order="+ordinal+" AND "+alias+".id COLLATE BINARY>k.id COLLATE BINARY) ORDER BY "+alias+".id COLLATE BINARY LIMIT "+(pageSize+1)+")";
const inventoryQuery="WITH scope AS (SELECT c.id,c.workspace_id FROM clients c WHERE c.id=? AND c.workspace_id=? AND "+ownerSession+"), cursor AS (SELECT ? AS family_order,? AS id), doc_sources AS (SELECT id,workspace_id,client_id,object_key,sha256,status FROM documents UNION ALL SELECT id,workspace_id,client_id,object_key,sha256,lifecycle_state AS status FROM archived_documents), counts AS (SELECT "+
 "(SELECT COUNT(*) FROM doc_sources d WHERE d.workspace_id=c.workspace_id AND d.client_id=c.id) AS document_count,"+
 "(SELECT COUNT(*) FROM exports e WHERE e.workspace_id=c.workspace_id AND e.client_id=c.id) AS export_count,"+
 "(SELECT COUNT(*) FROM hub_reports r WHERE r.workspace_id=c.workspace_id AND r.client_id=c.id) AS report_count FROM scope c), "+
 pageCTE('doc_page','doc_sources','d',0,bounded('d.sha256',65),'NULL','d.status')+', '+
 pageCTE('export_page','exports','e',1,'NULL','NULL',"'recorded'")+', '+
 pageCTE('report_page','hub_reports','r',2,bounded('r.sha256',65),'r.size_bytes','r.state')+
 ", page AS (SELECT * FROM (SELECT * FROM doc_page UNION ALL SELECT * FROM export_page UNION ALL SELECT * FROM report_page) ORDER BY family_order,sort_id COLLATE BINARY LIMIT "+(pageSize+1)+") "+
 "SELECT counts.*,page.family_order,page.family,page.id,page.workspace_id,page.client_id,page.object_key,page.sha256,page.size_bytes,page.record_state FROM counts LEFT JOIN page ON 1=1 ORDER BY family_order,sort_id COLLATE BINARY";

export async function handleRecoveryIntegrity(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/recovery-integrity')return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const token=h.tokenFrom(req);if(!tokenOk(token))throw h.err(401,'Autentificare necesară.');
 const hash=await h.sha(token),sessionArgs=()=>[hash,u.id,h.now(),u.workspace_id];
 const isOwner=()=>h.first(env,'SELECT 1 AS allowed WHERE '+ownerSession,...sessionArgs());
 if(!await isOwner())throw h.err(403,'Doar proprietarul cabinetului are acces.');
 const q=url.searchParams,client=q.get('client'),keys=[...q.keys()],cursor=parseCursor(client,q.get('after'));
 h.ok(keys.every(k=>['client','after'].includes(k)&&q.getAll(k).length===1)&&segment(client)&&segment(u.workspace_id)&&cursor,'Alege o singură firmă și o pagină validă.');
 const rows=await h.all(env,inventoryQuery,client,u.workspace_id,...sessionArgs(),cursor.family,cursor.id);
 if(!await isOwner())throw h.err(403,'Sesiunea nu mai permite accesul.');
 if(!rows.length)throw h.err(404,'Firmă inexistentă.');
 const {document_count,export_count,report_count}=rows[0];
 const matched_by_family={document:document_count,export:export_count,report:report_count},matched=document_count+export_count+report_count;
 if(!Object.values(matched_by_family).every(v=>Number.isSafeInteger(v)&&v>=0)||!Number.isSafeInteger(matched))throw h.err(409,'Numărul exact de referințe nu a putut fi stabilit.');
 const available=rows.filter(r=>r.family!==null),has_more=available.length>pageSize,selected=available.slice(0,pageSize);
 let projection;
 try{projection=buildRecoveryManifestPreview(selected.map(({family,id,workspace_id,client_id,object_key,sha256,size_bytes})=>({family,id,workspace_id,client_id,object_key,sha256,size_bytes})),{workspaceId:u.workspace_id,clientId:client});}
 catch(e){
  if(e instanceof RecoveryIntegrityError)throw h.err(409,'Metadate de inventar invalide sau ambigue. Lista nu a fost afișată parțial.');
  throw e;
 }
 const items=projection.items.map((r,i)=>({...r,record_state:familyState(r.family,selected[i].record_state)}));
 const last=items.at(-1),next_cursor=has_more?client+':'+last.family+':'+last.id:null;
 // Summary represents only this page. The separate matched values are exact
 // counts at the instant of the SQL read, not a frozen multi-page snapshot.
 return h.json({...projection,items,client,matched,matched_by_family,returned:items.length,has_more,next_cursor,snapshot:'per_request',summary_scope:'page',page_limit:pageSize});
}
