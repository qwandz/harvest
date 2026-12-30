// Manual D406 validator evidence: owner-private annotation only. The underlying
// documents retain normal Documente visibility; no parsing or fiscal validation.
import {readBoundedJSON} from './request-limits.js';
import {accountingDay,validDueDate} from './workflow.js';

const base='/api/saft-validation-evidence';
const limits=Object.freeze({page:25,record:30,workspace:1000});
const outcomes=['no_errors_reported','warnings_reported','errors_reported'];
const uuid=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const hash=v=>typeof v==='string'&&v.length===64&&/^[a-f0-9]{64}$/.test(v);
const clean=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=n&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v)?v.trim():null;
const matches=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const session="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=o.id))";
const recordScope="r.id=? AND r.workspace_id=? AND r.client_id=? AND r.form_code='D406'";
const currentRecord="SELECT r.id,r.client_id,r.report_period,r.variant,r.work_month,r.state,r.revision,r.declaration_doc,r.receipt_doc,r.index_ref,d.sha256 declaration_sha256,d.name declaration_name,z.sha256 receipt_sha256,z.name receipt_name FROM declaration_work r LEFT JOIN documents d ON d.id=r.declaration_doc AND d.workspace_id=r.workspace_id AND d.client_id=r.client_id AND d.kind='other' AND d.mime='application/xml' AND d.status<>'rejected' LEFT JOIN documents z ON z.id=r.receipt_doc AND z.workspace_id=r.workspace_id AND z.client_id=r.client_id AND z.kind='other' AND z.status<>'rejected' WHERE "+recordScope;
const eligibleDocs="SELECT v.id,v.name,v.mime,v.sha256 FROM documents v JOIN declaration_work r ON r.workspace_id=v.workspace_id AND r.client_id=v.client_id AND "+recordScope+" WHERE v.uploader=? AND v.source='upload' AND v.kind='other' AND v.mime IN ('application/pdf','application/xml') AND v.status<>'rejected' AND (r.declaration_doc IS NULL OR v.id<>r.declaration_doc) AND (r.receipt_doc IS NULL OR v.id<>r.receipt_doc)";
const evidenceQuery="SELECT e.id,e.client_id,e.record_id,e.declaration_revision,e.declaration_doc,e.declaration_sha256,e.validator_doc,e.validator_sha256,e.validator_name,e.validator_version,e.report_version,e.issue_location,e.observed_date,e.reported_status,e.note,e.created_at,CASE WHEN r.revision=e.declaration_revision AND r.declaration_doc=e.declaration_doc AND (r.receipt_doc IS NULL OR r.receipt_doc<>e.validator_doc) AND r.state IN ('prepared','submitted','accepted','rejected') AND d.sha256=e.declaration_sha256 AND v.sha256=e.validator_sha256 THEN 0 ELSE 1 END stale FROM saft_validation_evidence e JOIN declaration_work r ON r.id=e.record_id AND r.workspace_id=e.workspace_id AND r.client_id=e.client_id AND r.form_code='D406' LEFT JOIN documents d ON d.id=e.declaration_doc AND d.workspace_id=e.workspace_id AND d.client_id=e.client_id AND d.kind='other' AND d.mime='application/xml' AND d.status<>'rejected' LEFT JOIN documents v ON v.id=e.validator_doc AND v.workspace_id=e.workspace_id AND v.client_id=e.client_id AND v.uploader=e.created_by AND v.source='upload' AND v.kind='other' AND v.mime IN ('application/pdf','application/xml') AND v.status<>'rejected' WHERE e.workspace_id=? AND e.client_id=? AND e.record_id=?";
const formatEvidence=r=>({...r,stale:!!r.stale});
export async function handleSaftValidationEvidence(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,query=[...q.keys()];
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');
 h.accountant(u);
 if(await h.first(env,'SELECT 1 FROM team_members WHERE user_id=?',u.id))throw h.err(403,'Dovada de validare este privată cabinetului.');
 if(p!==base||!['GET','POST'].includes(m))throw h.err(405,'Metodă nepermisă.');
 if(m==='GET'){
  const client=q.get('client'),record=q.get('record'),pageText=q.get('page')??'0',page=Number(pageText);
  h.ok(query.every(k=>['client','record','page'].includes(k)&&q.getAll(k).length===1)&&uuid(client)&&uuid(record)&&/^\d{1,4}$/.test(pageText),'Alege explicit firma și dosarul D406.');
  await h.checkClient(env,u,client);
  // All GET outputs belong to one transactional native D1 snapshot.
  const args=[record,u.workspace_id,client],results=await env.DB.batch([
   h.sql(env,currentRecord,...args),
   h.sql(env,"WITH scoped AS ("+eligibleDocs+"), page AS (SELECT * FROM scoped ORDER BY name,id LIMIT ? OFFSET ?) SELECT (SELECT count(*) FROM scoped) matched,(SELECT json_group_array(json_object('id',id,'name',name,'mime',mime,'sha256',sha256)) FROM page) documents",...args,u.id,limits.page,page*limits.page),
   h.sql(env,evidenceQuery+' ORDER BY e.created_at DESC,e.id DESC LIMIT '+(limits.record+1),u.workspace_id,client,record)
  ]);
  const row=results[0]?.results?.[0];if(!row)throw h.err(404,'Dosar D406 inexistent.');
  const docs=results[1].results[0],evidence=results[2].results;
  if(evidence.length>limits.record)throw h.err(409,'Limita dovezilor istorice a fost depășită.');
  return h.json({record:row,documents:JSON.parse(docs.documents),evidence:evidence.map(formatEvidence),limits,page,next:(page+1)*limits.page<docs.matched?page+1:null,matched:docs.matched});
 }
 h.ok(query.length===0,'Parametri nevalizi.');
 await h.limit(req,env,'saft-validation-evidence-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096);
 h.ok(matches(b,['client_id','record_id','declaration_revision','declaration_doc','declaration_sha256','validator_doc','validator_sha256','validator_version','report_version','issue_location','observed_date','reported_status','note','confirm'])&&b.confirm===true&&uuid(b.client_id)&&uuid(b.record_id)&&uuid(b.declaration_revision)&&uuid(b.declaration_doc)&&uuid(b.validator_doc)&&b.declaration_doc!==b.validator_doc&&hash(b.declaration_sha256)&&hash(b.validator_sha256)&&b.declaration_sha256!==b.validator_sha256&&clean(b.validator_version,80)&&clean(b.note,240)&&validDueDate(b.observed_date)&&b.observed_date<=accountingDay()&&outcomes.includes(b.reported_status),'Confirmă dosarul, rezultatul raportat manual, versiunea validatorului, data observată și documentele distincte.');
 await h.checkClient(env,u,b.client_id);
 h.ok(clean(b.report_version,80)===b.validator_version.trim(),'Versiunea transcrisă din raport nu coincide cu validatorul declarat.');
 h.ok(b.reported_status==='no_errors_reported'?b.issue_location==='':clean(b.issue_location,160),'Identifică secțiunea și înregistrarea din raport pentru erori sau avertismente. Lasă câmpul gol pentru un raport fără erori.');
 const r=await h.first(env,currentRecord,b.record_id,u.workspace_id,b.client_id);
 if(!r)throw h.err(404,'Dosar D406 inexistent.');
 if(r.revision!==b.declaration_revision||r.declaration_doc!==b.declaration_doc||r.declaration_sha256!==b.declaration_sha256)throw h.err(409,'Dosarul D406 ori fișierul XML s-a modificat sau nu mai este disponibil.');
 h.ok(['prepared','submitted','accepted','rejected'].includes(r.state)&&b.validator_doc!==r.receipt_doc,'Alege o dovadă distinctă, nu recipisa dosarului.');
 const validator=await h.first(env,eligibleDocs+' AND v.id=? AND v.sha256=?',b.record_id,u.workspace_id,b.client_id,u.id,b.validator_doc,b.validator_sha256);
 if(!validator)throw h.err(409,'Dovada validatorului nu mai este disponibilă în firma selectată sau nu este un document încărcat de titular.');
 const id=h.uuid(),args=[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
 const stmt=h.sql(env,'INSERT INTO saft_validation_evidence(id,workspace_id,client_id,record_id,declaration_revision,declaration_doc,declaration_sha256,validator_doc,validator_sha256,validator_name,validator_version,report_version,issue_location,observed_date,reported_status,note,created_by) SELECT '+Array(17).fill('?').join(',')+' WHERE '+session,id,u.workspace_id,b.client_id,b.record_id,b.declaration_revision,b.declaration_doc,b.declaration_sha256,b.validator_doc,b.validator_sha256,validator.name,b.validator_version.trim(),b.report_version.trim(),b.issue_location.trim()||null,b.observed_date,b.reported_status,b.note.trim(),u.id,...args);
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'saft_validation_evidence.created',id);
 try{await env.DB.batch([stmt,audit]);}catch(e){if(/saft_validation_guard|UNIQUE constraint failed: saft_validation_evidence/.test(String(e.message)))throw h.err(409,'Dovadă deja consemnată, dosar sau document schimbat, ori limită de istoric atinsă.');throw e;}
 const e=await h.first(env,evidenceQuery+' AND e.id=?',u.workspace_id,b.client_id,b.record_id,id);
 if(!e)throw h.err(409,'Sesiunea ori dosarul s-a modificat.');
 return h.json({evidence:formatEvidence(e)},201);
}
