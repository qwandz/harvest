// Documents, the monthly folder and the archive of a firm. Moved unchanged from worker.js; replies are fixed by test/route-contract.test.js.
import {ARCHIVE_PAGE,archiveMatch} from './archive.js';
import {controlDocumentPeriod} from './control-centre.js';
import {correctionArea,correctionOf,linkReplacement,replacedDocument} from './document-corrections.js';
import {documentIndex} from './document-index.js';
import {documentData} from './document-integrity.js';
import {cui,decodeInvoiceZip,duplicateKey,validateInvoice,validateReceipt,validateZ} from './documents.js';
import {invoiceOrigins} from './invoice-origins.js';
import {reportMissingOriginal} from './originals-check.js';
import {zSequenceWarnings} from './paperwork.js';
import {recordUsage} from './platform-admin.js';
import {canonicalRecoveryObjectKey} from './recovery-integrity-model.js';
import {readDocumentUpload} from './request-limits.js';
import {validPeriod} from './workflow.js';
export async function handleDossier(req,env,u,x,body){
 const url=new URL(req.url),p=url.pathname,m=req.method;
 const {accountant,addDoc,all,audit,checkClient,checkDoc,clean,displayDoc,err,first,json,now,ok,sha,sql,tokenFrom,uuid}=x;
 if(p==='/api/paperwork'&&m==='GET'){
  const period=url.searchParams.get('period');ok(validPeriod(period),'Alege luna dosarului.');const args=[period,period,period,u.workspace_id];let where='c.workspace_id=?';
  if(u.role==='client'){where+=' AND c.id=?';args.push(u.client_id)}
  const packets=await all(env,"SELECT c.id AS client_id,c.name AS client_name,c.cui,COALESCE(p.status,'draft') AS status,p.submitted_at,p.note,COUNT(d.id) AS total,COALESCE(SUM(CASE WHEN d.status='review' OR (d.id IS NOT NULL AND CASE WHEN json_valid(d.data) THEN json_type(d.data)<>'object' ELSE 1 END) THEN 1 ELSE 0 END),0) AS review,COALESCE(SUM(CASE WHEN d.status='rejected' THEN 1 ELSE 0 END),0) AS rejected,COALESCE(SUM(CASE WHEN d.kind='z' THEN 1 ELSE 0 END),0) AS z,COALESCE(SUM(CASE WHEN d.kind='invoice' THEN 1 ELSE 0 END),0) AS invoice FROM clients c LEFT JOIN monthly_packets p ON p.workspace_id=c.workspace_id AND p.client_id=c.id AND p.period=? LEFT JOIN documents d ON d.workspace_id=c.workspace_id AND d.client_id=c.id AND (d.intake_period=? OR (d.intake_period IS NULL AND substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,1,7)=?)) WHERE "+where+" GROUP BY c.id ORDER BY c.name",...args);
  return json({packets});
 }
 if(p==='/api/paperwork/documents'&&m==='GET'){
  const period=url.searchParams.get('period'),c=await checkClient(env,u,u.role==='client'?u.client_id:url.searchParams.get('client'));ok(validPeriod(period),'Alege luna dosarului.');
  const ds=await all(env,"SELECT d.*,c.name AS client_name FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND d.client_id=? AND (d.intake_period=? OR (d.intake_period IS NULL AND substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,1,7)=?)) ORDER BY COALESCE(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,''),d.created_at LIMIT 1001",u.workspace_id,c.id,period,period);
  return json({documents:ds.slice(0,1000).map(d=>displayDoc(d,u)),truncated:ds.length>1000,warnings:u.role==='accountant'?zSequenceWarnings(ds.slice(0,1000).filter(d=>d.kind==='z').map(d=>displayDoc(d,u))):[]});
 }
 if(p==='/api/paperwork/submit'&&m==='POST'){
  if(u.role!=='client')throw err(403,'Confirmarea aparține clientului.');
  const b=await body(),c=await checkClient(env,u,u.client_id);ok(validPeriod(b.period)&&b.confirm===true,'Confirmă luna și documentele.');
  const count=await first(env,"SELECT count(*) AS n FROM documents WHERE workspace_id=? AND client_id=? AND (intake_period=? OR (intake_period IS NULL AND substr(CASE WHEN json_valid(data) THEN json_extract(data,'$.date') END,1,7)=?))",u.workspace_id,c.id,b.period,b.period);
  ok(count.n>0||b.no_documents===true,'Încarcă documentele sau confirmă explicit că nu ai documente.');
  await env.DB.batch([sql(env,"INSERT INTO monthly_packets(workspace_id,client_id,period,status,submitted_at,submitted_by,note) VALUES(?,?,?,'submitted',CURRENT_TIMESTAMP,?,?) ON CONFLICT(workspace_id,client_id,period) DO UPDATE SET status='submitted',submitted_at=CURRENT_TIMESTAMP,submitted_by=excluded.submitted_by,note=excluded.note",u.workspace_id,c.id,b.period,u.id,clean(b.note,500)),audit(env,u,'paperwork.submitted',c.id,b.period)]);
  return json({ok:true});
 }
 if(p==='/api/document-index'&&m==='GET'){
  accountant(u);
  const client=url.searchParams.get('client');if(client)await checkClient(env,u,client);
  let plan;try{plan=documentIndex(url.searchParams,u.workspace_id)}catch(e){throw err(400,e.message)}
  const [summary,page]=await env.DB.batch([sql(env,...plan.counts),sql(env,...plan.rows)]);
  const stats={total:0};
  for(const row of summary.results){stats[row.bucket]=row.n;stats.total+=row.n}
  const documents=page.results.slice(0,40).map(d=>plan.archived?{id:d.id,created_at:d.created_at,name:d.name,client_id:d.client_id,client_name:d.client_name,kind:d.kind,archived_at:d.archived_at,work_period:d.work_period,revision:d.archive_revision,state:d.lifecycle_state}:{...displayDoc(d,u),work_period:d.work_period});
  const last=documents.at(-1);
  return json({stats,documents,next:page.results.length>40?{before:last.created_at,before_id:last.id}:null});
 }
 if(p==='/api/archive'&&m==='GET'){
  accountant(u);const q=url.searchParams,query=q.get('q')||'',client=q.get('client')||'',kind=q.get('kind')||'',status=q.get('status')||'',period=q.get('period')||'',periodScope=q.get('period_scope')||'intake';
  ok(['intake','work','unknown'].includes(periodScope)&&q.getAll('period_scope').length<=1&&!(periodScope==='unknown'&&period),'Alege atribuirea lunii; pentru perioada necunoscută lasă luna necompletată.');
  let match;try{match=archiveMatch(query,u.workspace_id)}catch(e){throw err(400,e.message)}
  const terms=['d.workspace_id=?','c.workspace_id=d.workspace_id'],args=[u.workspace_id];
  if(client){await checkClient(env,u,client);terms.push('d.client_id=?');args.push(client)}
  if(kind){ok(['invoice','receipt','z','bank','other'].includes(kind),'Tip document invalid.');terms.push('d.kind=?');args.push(kind)}
  if(status){ok(['review','approved','exported','rejected'].includes(status),'Stare invalidă.');terms.push('d.status=?');args.push(status)}
  if(periodScope==='unknown')terms.push('('+controlDocumentPeriod('d')+') IS NULL');
  else if(period){ok(validPeriod(period),'Luna dosarului este invalidă.');terms.push(periodScope==='work'?'('+controlDocumentPeriod('d')+')=?':'d.intake_period=?');args.push(period)}
  if(match){terms.push('document_archive_fts MATCH ?');args.push(match)}
  const before=q.get('before')||'',beforeId=q.get('before_id')||'';
  if(before||beforeId){ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(before)&&/^[a-zA-Z0-9_-]{1,80}$/.test(beforeId),'Cursor invalid.');terms.push('(d.created_at<? OR (d.created_at=? AND d.id<?))');args.push(before,before,beforeId)}
  const from=match?'document_archive_fts JOIN documents d ON d.rowid=document_archive_fts.rowid':'documents d';
  const rows=await all(env,"SELECT d.id,d.client_id,c.name AS client_name,d.kind,d.name,d.status,d.source,d.created_at,d.intake_period,d.note,"+controlDocumentPeriod('d')+" AS work_period,CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.number') END AS number,CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.total') END AS total,CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.currency') END AS currency,CASE WHEN json_valid(d.data) THEN json_type(d.data)<>'object' ELSE 1 END AS invalid_data FROM "+from+" JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE "+terms.join(' AND ')+" ORDER BY d.created_at DESC,d.id DESC LIMIT ?",...args,ARCHIVE_PAGE+1);
  const more=rows.length>ARCHIVE_PAGE,page=rows.slice(0,ARCHIVE_PAGE),last=page.at(-1);
  return json({documents:page.map(({number,total,currency,invalid_data,...r})=>({...r,...(invalid_data?{data:null,data_issue:'invalid_json'}:{data:{number,total,currency}})})),next:more?{before:last.created_at,before_id:last.id}:null});
 }
 if(p==='/api/documents'&&m==='GET'){const id=url.searchParams.get('client');let args=[u.workspace_id],where='d.workspace_id=?';if(u.role==='client'||id){const c=await checkClient(env,u,u.role==='client'?u.client_id:id);where+=' AND d.client_id=?';args.push(c.id)}const ds=await all(env,'SELECT d.*,c.name AS client_name FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE '+where+' ORDER BY d.created_at DESC LIMIT 300',...args);return json({documents:ds.map(d=>displayDoc(d,u))})}
 if(p==='/api/documents'&&m==='POST'){const f=await readDocumentUpload(req,err),c=await checkClient(env,u,u.role==='client'?u.client_id:String(f.get('client_id'))),file=f.get('file'),kind=String(f.get('kind'));ok(['invoice','receipt','z','bank','other'].includes(kind),'Tip document invalid.');ok(file instanceof File&&file.size>0&&file.size<=10_000_000,'Fișier necesar, maxim 10 MB.');const taskId=String(f.get('task_id')||'');let task=null;if(taskId){task=await first(env,"SELECT id,kind,period FROM workflow_tasks WHERE id=? AND client_id=? AND workspace_id=? AND kind IS NOT NULL AND status IN ('open','submitted')",taskId,c.id,u.workspace_id);if(!task)throw err(404,'Solicitare indisponibilă.');ok(task.kind===kind,'Tipul documentului nu corespunde solicitării.');}const requestedPeriod=String(f.get('period')||'');if(requestedPeriod)ok(validPeriod(requestedPeriod),'Luna dosarului invalidă.');if(task&&requestedPeriod&&requestedPeriod!==task.period)throw err(400,'Luna nu corespunde solicitării.');const replaced=await replacedDocument(env,{first,err},u,c.id,String(f.get('replaces')||''));if(replaced)ok(replaced.kind===kind,'Trimite același tip de document.');const intakePeriod=replaced?.intake_period||task?.period||requestedPeriod||null;const result=await addDoc(env,u,c,{intakePeriod,bytes:new Uint8Array(await file.arrayBuffer()),name:file.name,kind,rawText:String(f.get('raw_text')??'').slice(0,100000)});if(replaced)result.replaced=await linkReplacement(env,{sql,audit},u,c.id,replaced,result.id);if(task){
 const session=await sha(tokenFrom(req)),stamp=now(),guard="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND (owner.role='accountant' OR (owner.role='client' AND owner.client_id=?)) AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
 const args=[session,u.id,stamp,u.workspace_id,c.id];
 await env.DB.batch([
  sql(env,"INSERT INTO workflow_task_documents(task_id,document_id) SELECT t.id,d.id FROM workflow_tasks t JOIN documents d ON d.id=? AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id AND d.kind=t.kind AND d.intake_period=t.period WHERE t.id=? AND t.workspace_id=? AND t.client_id=? AND t.status IN ('open','submitted') AND "+guard+" ON CONFLICT DO NOTHING",result.id,task.id,u.workspace_id,c.id,...args),
  sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,? ,'' WHERE changes()=1",uuid(),u.workspace_id,u.id,'task.documents_received',task.id),
  sql(env,"UPDATE workflow_tasks SET status='submitted',updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND client_id=? AND status IN ('open','submitted') AND EXISTS(SELECT 1 FROM workflow_task_documents td JOIN documents d ON d.id=td.document_id AND d.workspace_id=workflow_tasks.workspace_id AND d.client_id=workflow_tasks.client_id AND d.kind=workflow_tasks.kind AND d.intake_period=workflow_tasks.period WHERE td.task_id=workflow_tasks.id AND td.document_id=?) AND "+guard,task.id,u.workspace_id,c.id,result.id,...args)
 ]);
 const linked=await first(env,"SELECT td.document_id FROM workflow_task_documents td JOIN workflow_tasks t ON t.id=td.task_id JOIN documents d ON d.id=td.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id AND d.kind=t.kind AND d.intake_period=t.period WHERE t.id=? AND t.workspace_id=? AND t.client_id=? AND t.status IN ('open','submitted') AND td.document_id=?",task.id,u.workspace_id,c.id,result.id);
 result.request_linked=!!linked;
 }return json(result,201)}
 if(p.startsWith('/api/invoice-origins/')){
  const proof=await invoiceOrigins(req,env,u,{accountant,checkDoc,first,err,json,sha,decodeInvoiceZip});if(proof)return proof;
 }
 const dm=p.match(/^\/api\/documents\/([a-f0-9-]+)(?:\/(file|approve|reject))?$/);
 if(dm){const d=await checkDoc(env,u,dm[1]),op=dm[2];if(op==='file'&&m==='GET'){const key=canonicalRecoveryObjectKey('document',d);if(!key||d.object_key!==key)throw err(404,'Original indisponibil.');const f=await env.FILES.get(key);if(!f){await reportMissingOriginal(env,{sql},d);throw err(404,'Original indisponibil. Cabinetul vede incidentul în Integritatea originalelor.');}await recordUsage(env,u.workspace_id,'downloads');return new Response(f.body,{headers:{'Content-Type':d.mime,'Content-Disposition':'attachment; filename*=UTF-8\'\''+encodeURIComponent(d.name),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}
 if(m==='GET'){
  const document=displayDoc(d,u);
  if(u.role==='accountant'&&d.source==='upload'){
   const origin=await first(env,'SELECT role,name,client_id FROM users WHERE workspace_id=? AND id=?',u.workspace_id,d.uploader);
   if(origin?.role==='accountant')document.intake_origin={channel:'office',operator:origin.name};
   if(origin?.role==='client'&&origin.client_id===d.client_id)document.intake_origin={channel:'portal'};
  }
  Object.assign(document,await correctionOf(env,{first},d));
  return json({document});
 }accountant(u);if(!documentData(d.data))throw err(409,'Datele documentului sunt indisponibile. Originalul este păstrat; este necesară o procedură separată de recuperare.');if(d.status==='exported')throw err(409,'Document exportat; nu modificați fără proces de corecție.');if(d.kind==='invoice'&&await first(env,'SELECT statement_id FROM bank_links WHERE document_id=? UNION ALL SELECT statement_id FROM bank_allocations WHERE document_id=? LIMIT 1',d.id,d.id))throw err(409,'Factura este asociată sau alocată unui extras. Elimină asocierea în Bancă înainte de a modifica factura.');
 if(op==='reject'&&m==='POST'){const b=await body(),message=clean(b.note,1000);ok(message,'Introduceți motivul vizibil clientului.');let area;try{area=correctionArea(b.area)}catch(e){throw err(400,e.message)}const result=await env.DB.batch([sql(env,"UPDATE documents SET status='rejected',client_correction=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND client_id=? AND status IS ? AND data IS ? AND note IS ? AND raw_text IS ? AND client_correction IS ? AND updated_at IS ? AND bank_revision IS ? AND status!='exported'",message,d.id,u.workspace_id,d.client_id,d.status,d.data,d.note,d.raw_text,d.client_correction,d.updated_at,d.bank_revision),sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",uuid(),u.workspace_id,u.id,'document.rejected',d.id),sql(env,"INSERT INTO document_corrections(document_id,workspace_id,client_id,area) SELECT id,workspace_id,client_id,? FROM documents WHERE id=? AND workspace_id=? AND status='rejected' AND changes()=1 ON CONFLICT(document_id) DO UPDATE SET area=excluded.area,replacement_id=NULL,created_at=CURRENT_TIMESTAMP",area?JSON.stringify(area):null,d.id,u.workspace_id)]);if(!(result[0].meta?.changes??result[0].changes))throw err(409,'Documentul s-a modificat sau a fost arhivat. Reîncarcă lista.');return json({ok:true})}
 if(m==='PATCH'||op==='approve'&&m==='POST'){const b=await body(),data=b.data;ok(data&&typeof data==='object'&&!Array.isArray(data)&&JSON.stringify(data).length<180000,'Date invalide.');const c=await checkClient(env,u,d.client_id);delete data.sagaReceipt;delete data.sagaReceiptDraft;if(d.kind==='receipt'&&documentData(d.data)?.sagaReceiptDraft)data.sagaReceiptDraft=documentData(d.data).sagaReceiptDraft;data.kind=d.kind;const dup=duplicateKey(data),approve=op==='approve';
 if(approve){const issues=d.kind==='invoice'?validateInvoice(data,c):d.kind==='z'?validateZ(data):d.kind==='receipt'?validateReceipt(data):[];if(issues.length)throw err(400,issues.join(' '));if(dup&&['invoice','z'].includes(d.kind)&&await first(env,"SELECT id FROM documents WHERE client_id=? AND duplicate_key=? AND kind=? AND id<>? AND status IN ('approved','exported')",c.id,dup,d.kind,d.id))throw err(409,'Document duplicat (număr și serie). Verificați înainte de aprobare.');ok(b.confirm===true,'Confirmați verificarea originalului.');
  // A phone saves the same photo with different bytes each time, so the file check at upload cannot see it.
  // Receipt numbers restart daily and shops share a CUI: the accountant may confirm two purchases, never by accident.
  if(d.kind==='receipt'&&b.distinct_receipt!==true&&String(data.number??'').trim()){const seller=cui(data.seller?.cui),same=(await all(env,"SELECT name,intake_period,CASE WHEN json_valid(data) THEN json_extract(data,'$.seller.cui') END AS seller FROM documents WHERE workspace_id=? AND client_id=? AND kind='receipt' AND id<>? AND status IN ('approved','exported') AND CASE WHEN json_valid(data) THEN json_extract(data,'$.date') END=? AND upper(trim(CASE WHEN json_valid(data) THEN json_extract(data,'$.number') END))=? AND CASE WHEN json_valid(data) THEN json_extract(data,'$.total') END=? LIMIT 20",u.workspace_id,c.id,d.id,data.date,String(data.number).trim().toUpperCase(),data.total)).find(x=>!seller||!cui(x.seller)||cui(x.seller)===seller);
   if(same)throw Object.assign(err(409,'Un bon cu același număr, dată și total este deja aprobat: '+same.name+(same.intake_period?', în dosarul '+same.intake_period:'')+'.'),{code:'same_receipt'})}}
 const editAuditId=uuid(),stmts=[sql(env,"UPDATE documents SET data=?,duplicate_key=?,status=?,note=?,client_correction=NULL,raw_text=COALESCE(?,raw_text),updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND client_id=? AND status IS ? AND data IS ? AND note IS ? AND raw_text IS ? AND client_correction IS ? AND updated_at IS ? AND bank_revision IS ? AND status<>'exported'",JSON.stringify(data),dup,approve?'approved':'review',clean(b.note,1000),typeof b.raw_text==='string'?clean(b.raw_text,100000):null,d.id,u.workspace_id,d.client_id,d.status,d.data,d.note,d.raw_text,d.client_correction,d.updated_at,d.bank_revision),sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",editAuditId,u.workspace_id,u.id,approve?'document.approved':'document.edited',d.id)];
 if(approve&&d.kind==='invoice')for(const l of data.lines)stmts.push(sql(env,'INSERT INTO mappings(workspace_id,client_id,supplier_cui,description,account,deduction) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM audit WHERE id=? AND workspace_id=? AND target=?) ON CONFLICT(client_id,supplier_cui,description) DO UPDATE SET account=excluded.account,deduction=excluded.deduction',u.workspace_id,c.id,cui(data.seller.cui),l.description.toLowerCase().trim(),l.account,l.deduction??'',editAuditId,u.workspace_id,d.id));
 const result=await env.DB.batch(stmts).catch(error=>{if(String(error.message).includes('invoice_origin_already_approved'))throw err(409,'Factura din cealaltă sursă a fost deja aprobată. Verifică originalele.');throw error});if(!(result[0].meta?.changes??result[0].changes))throw err(409,'Documentul s-a modificat sau a fost arhivat. Reîncarcă lista.');return json({ok:true})}}
 return null;
}
