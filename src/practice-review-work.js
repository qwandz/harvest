import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {controlDocumentPeriod} from './control-centre.js';
import {documentDataValid} from './document-integrity.js';
export const PRACTICE_REVIEW_CURRENCIES=['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN'];
export const QUALITY_KEYS=['documents','tasks','declarations','bank','stock_other'];
export const QUALITY_ANSWERS=['yes','no','not_applicable','unknown'];
export const PRACTICE_REVIEW_LIMITS=Object.freeze({records:100,versions:50,logs:100,costs:25,source:500,documents:100});
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const shape=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
export function reviewMinor(x){if(typeof x!=='string'||!/^\d{1,8}([.,]\d{1,2})?$/.test(x))throw Error('Sumă exactă: maximum 8 cifre și două zecimale.');const [w,f='']=x.split(/[.,]/);return Number(w)*100+Number(f.padEnd(2,'0'))}
export function normalizeBudget(d,project,logs,documents){
 if(!shape(d,['project_id','project_revision','currency','planned_minutes','estimated_fee','planned_cost','log_ids','log_revisions','costs'])||!project||project.archived_at||project.state==='cancelled'||d.project_id!==project.id||d.project_revision!==project.revision||!PRACTICE_REVIEW_CURRENCIES.includes(d.currency)||!Number.isSafeInteger(d.planned_minutes)||d.planned_minutes<0||d.planned_minutes>100000||!Array.isArray(d.log_ids)||d.log_ids.length>100||d.log_ids.some(x=>!uuid(x))||new Set(d.log_ids).size!==d.log_ids.length||!Array.isArray(d.log_revisions)||d.log_revisions.length!==d.log_ids.length||d.log_revisions.some(x=>!uuid(x))||!Array.isArray(d.costs)||d.costs.length>25)throw Error('Alege proiectul curent, bugetul, moneda și înregistrările distincte.');
 const selected=d.log_ids.map(id=>{
  const l=logs.find(x=>x.id===id);
  if(!l||l.archived_at||l.revision!==d.log_revisions[d.log_ids.indexOf(id)]||!Number.isSafeInteger(l.minutes)||l.minutes<=0||l.minutes>1440||!validDueDate(l.work_date)||l.work_date<project.start_date||project.end_date&&l.work_date>project.end_date)throw Error('Selectează minute active din perioada proiectului.');
  const {revision,work_date,minutes,category}=l;return {id,revision,work_date,minutes,category};
 });
 const refs=new Set(),costs=d.costs.map(c=>{
  if(!shape(c,['label','amount','document_id'])||!clean(c.label,120))throw Error('Completează descrierea costului.');
  const document_id=(c.document_id===null||c.document_id===undefined||c.document_id==='')?null:c.document_id,original=document_id?documents.find(x=>x.id===document_id&&['approved','exported'].includes(x.status)):null;
  if(document_id!==null&&(!uuid(document_id)||!original||refs.has(document_id)))throw Error('Original nevalid sau deja ales în fișă.');
  if(document_id)refs.add(document_id);
  const amount=reviewMinor(c.amount);if(amount<=0)throw Error('Cost declarat pozitiv necesar.');
  return {label:c.label.trim(),amount,document_id,document_name:original?.name??null,document_sha:original?.sha256??null};
 });
 const planned_cost=reviewMinor(d.planned_cost),estimated_fee=d.estimated_fee===''||d.estimated_fee==null?null:reviewMinor(d.estimated_fee),selected_minutes=selected.reduce((n,l)=>n+l.minutes,0),declared_cost=costs.reduce((n,l)=>n+l.amount,0);
 return {project_id:project.id,project_revision:project.revision,project_title:project.title,project_reference:project.reference,project_start:project.start_date,project_end:project.end_date,currency:d.currency,planned_minutes:d.planned_minutes,estimated_fee,planned_cost,logs:selected,costs,selected_minutes,declared_cost,minutes_difference:d.planned_minutes-selected_minutes,cost_difference:planned_cost-declared_cost};
}
export function normalizeQuality(d,documents,today){
 if(!shape(d,['period','criteria','source_hash'])||!validPeriod(d.period)||d.period>today.slice(0,7)||!Array.isArray(d.criteria)||d.criteria.length!==QUALITY_KEYS.length)throw Error('Alege luna și completează toate criteriile.');
 const byKey=new Map(d.criteria.map(x=>[x.key,x]));
 if(byKey.size!==QUALITY_KEYS.length)throw Error('Criterii distincte necesare.');
 return {period:d.period,criteria:QUALITY_KEYS.map(key=>{
  const c=byKey.get(key);
  if(!shape(c,['key','answer','reason','document_id'])||!QUALITY_ANSWERS.includes(c.answer))throw Error('Alege răspunsul explicit pentru fiecare criteriu.');
  const reason=c.reason===''||c.reason==null?'':clean(c.reason,300),document_id=(c.document_id===null||c.document_id===undefined||c.document_id==='')?null:c.document_id;
  if(reason===null||c.answer!=='yes'&&!reason)throw Error('Explică răspunsurile nu, necunoscut sau nu se aplică.');
  const original=document_id?documents.find(x=>x.id===document_id&&['approved','exported'].includes(x.status)):null;
  if(document_id!==null&&(!uuid(document_id)||!original))throw Error('Originalul trebuie să fie aprobat sau exportat în aceeași firmă.');
  return {key,answer:c.answer,reason,document_id,document_name:original?.name??null,document_sha:original?.sha256??null};
 })};
}
// Status-only canonical source snapshot. Bound each identity list and capture
// ALL matching rows or none, never a partial count. No raw or note text.
const qualitySQL=`WITH cfg AS (SELECT ? w,? c,? p),
 docs AS (SELECT d.id,d.kind,d.status,d.updated_at,d.sha256,d.bank_revision,${documentDataValid('d')} AS valid_data,${controlDocumentPeriod('d')} AS month FROM documents d,cfg WHERE d.workspace_id=cfg.w AND d.client_id=cfg.c AND ((${controlDocumentPeriod('d')})=cfg.p OR (${controlDocumentPeriod('d')}) IS NULL) ORDER BY d.id LIMIT 501),
 tasks AS (SELECT t.id,t.status,t.kind,t.due_date,t.updated_at FROM workflow_tasks t,cfg WHERE t.workspace_id=cfg.w AND t.client_id=cfg.c AND t.period=cfg.p ORDER BY t.id LIMIT 501),
 links AS (SELECT td.task_id,td.document_id FROM workflow_task_documents td JOIN tasks t ON t.id=td.task_id ORDER BY td.task_id,td.document_id LIMIT 501),
 declarations AS (SELECT r.id,r.state,r.form_code,r.variant,r.revision,r.due_date,r.index_ref,r.declaration_doc,r.receipt_doc,original.status original_status,original.sha256 original_sha256,original.bank_revision original_revision,receipt.status receipt_status,receipt.sha256 receipt_sha256,receipt.bank_revision receipt_revision FROM declaration_work r,cfg LEFT JOIN documents original ON original.id=r.declaration_doc AND original.workspace_id=r.workspace_id AND original.client_id=r.client_id LEFT JOIN documents receipt ON receipt.id=r.receipt_doc AND receipt.workspace_id=r.workspace_id AND receipt.client_id=r.client_id WHERE r.workspace_id=cfg.w AND r.client_id=cfg.c AND r.work_month=cfg.p ORDER BY r.id LIMIT 501),
 bank_statements_observed AS (SELECT b.id,b.signature,b.row_count,b.date_from,b.date_to FROM bank_statements b,cfg WHERE b.workspace_id=cfg.w AND b.client_id=cfg.c AND (date(b.date_from,'+0 days') IS NOT b.date_from OR date(b.date_to,'+0 days') IS NOT b.date_to OR b.date_from>b.date_to OR (b.date_to>=cfg.p||'-01' AND b.date_from<=date(cfg.p||'-01','+1 month','-1 day'))) ORDER BY b.id LIMIT 501)
 SELECT CASE WHEN (SELECT count(*) FROM docs)>500 OR (SELECT count(*) FROM tasks)>500 OR (SELECT count(*) FROM links)>500 OR (SELECT count(*) FROM declarations)>500 OR (SELECT count(*) FROM bank_statements_observed)>500 THEN NULL ELSE json_object(
 'docs',json((SELECT json_group_array(json_object('id',id,'kind',kind,'status',status,'updated_at',updated_at,'sha256',sha256,'source_revision',bank_revision,'valid',valid_data,'month',month)) FROM docs)),
 'tasks',json((SELECT json_group_array(json_object('id',id,'status',status,'kind',kind,'due_date',due_date,'updated_at',updated_at)) FROM tasks)),
 'links',json((SELECT json_group_array(json_array(task_id,document_id)) FROM links)),
 'declarations',json((SELECT json_group_array(json_object('id',id,'state',state,'form_code',form_code,'variant',variant,'revision',revision,'due_date',due_date,'index_ref',index_ref,'original',declaration_doc,'receipt',receipt_doc,'original_status',original_status,'original_sha256',original_sha256,'original_revision',original_revision,'receipt_status',receipt_status,'receipt_sha256',receipt_sha256,'receipt_revision',receipt_revision)) FROM declarations)),
 'bank_statements',json((SELECT json_group_array(json_object('id',id,'signature',signature,'row_count',row_count,'date_from',date_from,'date_to',date_to)) FROM bank_statements_observed)),
 'packet',(SELECT status FROM monthly_packets,cfg WHERE workspace_id=cfg.w AND client_id=cfg.c AND period=cfg.p),
 'packet_submitted_at',(SELECT submitted_at FROM monthly_packets,cfg WHERE workspace_id=cfg.w AND client_id=cfg.c AND period=cfg.p),
 'stock_count',(SELECT count(*) FROM stock_moves,cfg WHERE workspace_id=cfg.w AND client_id=cfg.c),
 'stock_latest',(SELECT id FROM stock_moves,cfg WHERE workspace_id=cfg.w AND client_id=cfg.c ORDER BY ordinal DESC LIMIT 1)
 ) END AS snapshot`;
async function qualitySnapshot(env,u,h,client,period){
 const row=await h.first(env,qualitySQL,u.workspace_id,client,period),raw=row?.snapshot;
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>85000)return {over_limit:true,summary:null,hash:null};
 const s=JSON.parse(raw),docs=s.docs.filter(d=>d.month===period),verified=d=>['approved','exported'].includes(d.status)&&d.valid===1;
 const summary={docs_total:docs.length,docs_verified:docs.filter(verified).length,docs_review:docs.filter(d=>d.status==='review').length,docs_rejected:docs.filter(d=>d.status==='rejected').length,docs_invalid:docs.filter(d=>d.status!=='rejected'&&d.valid!==1).length,unassigned_docs:s.docs.length-docs.length,bank_docs:docs.filter(d=>d.kind==='bank').length,bank_verified:docs.filter(d=>d.kind==='bank'&&verified(d)).length,bank_statements_observed:s.bank_statements.length,tasks_total:s.tasks.filter(t=>t.status!=='cancelled').length,tasks_done:s.tasks.filter(t=>t.status==='done').length,decl_total:s.declarations.length,decl_accepted:s.declarations.filter(r=>r.state==='accepted').length,decl_receipt_recorded:s.declarations.filter(r=>r.receipt&&r.receipt_status&&r.receipt_status!=='rejected').length,packet_status:s.packet||'missing',stock_moves_all_time:s.stock_count};
 return {over_limit:false,summary,hash:await h.sha(raw),raw};
}
const project=r=>({...r,data:JSON.parse(r.data)});
const docColumns='id,name,sha256,status';
async function evidence(env,u,h,client,ids=[]){
 return h.all(env,'SELECT '+docColumns+' FROM documents WHERE workspace_id=? AND client_id=? AND id IN (SELECT value FROM json_each(?))',u.workspace_id,client,JSON.stringify(ids.filter(Boolean)));
}
const evidenceStale=(rows,docs)=>rows.some(r=>r.document_id&&!docs.some(d=>d.id===r.document_id&&d.sha256===r.document_sha&&['approved','exported'].includes(d.status)));
async function readBudget(env,u,h,client,records){
 const scope=[u.workspace_id,client];
 const projects=await h.all(env,'SELECT id,reference,title,state,start_date,end_date,revision,archived_at FROM practice_projects_work WHERE workspace_id=? AND client_id=? ORDER BY archived_at IS NOT NULL,reference,id LIMIT 201',...scope);
 const logs=await h.all(env,'SELECT id,revision,work_date,minutes,category,archived_at FROM practice_logs WHERE workspace_id=? AND client_id=? AND archived_at IS NULL ORDER BY work_date DESC,id LIMIT 501',...scope);
 const over_limit=projects.length>200||logs.length>500;
 const active=records.filter(r=>!r.archived_at);
 const usedLogs=new Set(active.flatMap(r=>r.data.logs.map(l=>l.id))),usedDocs=new Set(active.flatMap(r=>r.data.costs.map(l=>l.document_id).filter(Boolean)));
 const ids=records.flatMap(r=>r.data.costs.map(l=>l.document_id).filter(Boolean)),docs=await evidence(env,u,h,client,[...new Set(ids)]);
 for(const r of records){
  const d=r.data,p=projects.find(x=>x.id===d.project_id);
  r.source_stale=over_limit||!p||p.archived_at||p.state==='cancelled'||p.revision!==d.project_revision||d.logs.some(l=>!logs.some(x=>x.id===l.id&&x.revision===l.revision&&x.minutes===l.minutes))||evidenceStale(d.costs,docs);
 }
 return {projects:over_limit?[]:projects,logs:over_limit?[]:logs.map(l=>({...l,in_use:usedLogs.has(l.id)})),used_documents:[...usedDocs],over_limit};
}
export async function handlePracticeReviewWork(req,env,u,h){
 const url=new URL(req.url),base='/api/practice-review-work',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const q=url.searchParams,keys=[...q.keys()],today=accountingDay();
 if(p===base&&m==='GET'){
  const client=q.get('client'),mode=q.get('mode'),period=q.get('period');h.ok(uuid(client)&&['budget','quality'].includes(mode)&&keys.every(k=>['client','mode','period'].includes(k)&&q.getAll(k).length===1)&&(mode==='quality'?validPeriod(period)&&period<=today.slice(0,7):period===null),'Alege firma și, pentru revizuire, luna.');
  await h.checkClient(env,u,client);const scope=[u.workspace_id,client];
  const records=(await h.all(env,'SELECT * FROM practice_review_work WHERE workspace_id=? AND client_id=? AND mode=?'+(period?" AND json_extract(data,'$.period')=?":"")+' ORDER BY archived_at IS NOT NULL,updated_at DESC,id LIMIT 101',...scope,mode,...(period?[period]:[]))).map(project);
  if(records.length>100)throw h.err(409,'Limita registrului a fost depășită.');
  const docs=await h.all(env,'SELECT '+docColumns+" FROM documents WHERE workspace_id=? AND client_id=? AND status IN ('approved','exported') ORDER BY created_at DESC,id LIMIT 101",...scope);
  const common={records,documents:docs.slice(0,100),documents_truncated:docs.length>100,today,limits:PRACTICE_REVIEW_LIMITS};
  if(mode==='budget')return h.json({...common,...await readBudget(env,u,h,client,records)});
  const current=await qualitySnapshot(env,u,h,client,period),linked=await evidence(env,u,h,client,[...new Set(records.flatMap(r=>r.data.criteria.map(c=>c.document_id).filter(Boolean)))]);
  for(const r of records)r.source_stale=current.over_limit||r.data.source_hash!==current.hash||evidenceStale(r.data.criteria,linked);
  return h.json({...common,period,over_limit:current.over_limit,summary:current.summary,source_hash:current.hash});
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 const match=p.match(/^\/api\/practice-review-work\/([a-f0-9-]{36})(?:\/(archive|history))?$/),id=match?.[1],suffix=match?.[2];
 if(id&&suffix==='history'&&m==='GET'){
  if(!await h.first(env,'SELECT id FROM practice_review_work WHERE id=? AND workspace_id=?',id,u.workspace_id))throw h.err(404,'Fișă inexistentă.');
  const rows=await h.all(env,'SELECT version_no,revision,changed_at,reason,snapshot FROM practice_review_versions WHERE record_id=? ORDER BY version_no DESC LIMIT 51',id);
  if(rows.length>50)throw h.err(409,'Istoric indisponibil.');return h.json({versions:rows.map(r=>({...r,snapshot:JSON.parse(r.snapshot)}))});
 }
 const create=p===base&&m==='POST',update=!!id&&!suffix&&m==='PATCH',archive=!!id&&suffix==='archive'&&m==='POST';
 if(!create&&!update&&!archive)throw h.err(405,'Operațiune nepermisă.');
 await h.limit(req,env,'practice-review-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,20000),newId=id||h.uuid(),revision=h.uuid();
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 let current,client,mode,reason='',data,guard='',guardArgs=[];
 if(create){
  h.ok(shape(b,['client','mode','data','confirm'])&&b.confirm===true&&uuid(b.client)&&['budget','quality'].includes(b.mode),'Confirmă firma și registrul.');
  client=(await h.checkClient(env,u,b.client)).id;mode=b.mode;
 }else{
  reason=clean(b?.reason,180);h.ok(shape(b,archive?['revision','reason','confirm']:['revision','reason','data','confirm'])&&b.confirm===true&&uuid(b.revision)&&reason,'Confirmă revizia și motivul.');
  current=await h.first(env,'SELECT * FROM practice_review_work WHERE id=? AND workspace_id=?',id,u.workspace_id);
  if(!current)throw h.err(404,'Fișă inexistentă.');
  if(current.archived_at||current.revision!==b.revision)throw h.err(409,'Fișa s-a modificat sau este anulată.');
  client=current.client_id;mode=current.mode;await h.checkClient(env,u,client);
 }
 const scope=[u.workspace_id,client];
 if(!archive){
  if(mode==='budget'){
   h.ok(uuid(b.data?.project_id)&&Array.isArray(b.data.log_ids)&&b.data.log_ids.length<=100&&Array.isArray(b.data.costs)&&b.data.costs.length<=25,'Alege proiectul și liniile.');
   if(current&&JSON.parse(current.data).project_id!==b.data.project_id)throw h.err(400,'Proiectul nu poate fi schimbat.');
   const p=await h.first(env,'SELECT id,title,reference,state,start_date,end_date,revision,archived_at FROM practice_projects_work WHERE workspace_id=? AND client_id=? AND id=?',...scope,b.data.project_id);
   const logs=await h.all(env,'SELECT id,revision,minutes,work_date,category,archived_at FROM practice_logs WHERE workspace_id=? AND client_id=? AND id IN (SELECT value FROM json_each(?))',...scope,JSON.stringify(b.data.log_ids));
   const docs=await evidence(env,u,h,client,b.data.costs.map(c=>c?.document_id));
   try{data=normalizeBudget(b.data,p,logs,docs)}catch(e){throw h.err(400,e.message)}
  }else{
   h.ok(validPeriod(b.data?.period)&&Array.isArray(b.data.criteria)&&b.data.criteria.length===5,'Alege criteriile și luna.');
   if(current&&JSON.parse(current.data).period!==b.data.period)throw h.err(400,'Luna nu poate fi schimbată.');
   const docs=await evidence(env,u,h,client,b.data.criteria.map(c=>c?.document_id));
   try{data=normalizeQuality(b.data,docs,today)}catch(e){throw h.err(400,e.message)}
   const source=await qualitySnapshot(env,u,h,client,data.period);
   if(source.over_limit)throw h.err(409,'Sursele depășesc limita; nu se salvează o revizuire parțială.');
   if(b.data.source_hash!==source.hash)throw h.err(409,'Starea surselor s-a modificat. Actualizează și confirmă din nou.');
   data={...data,source_hash:source.hash,summary:source.summary,reviewed_on:today};
   // Atomic comparison of the exact bounded status snapshot, not only counts.
   guard=' AND ?=(SELECT snapshot FROM ('+qualitySQL+'))';
   guardArgs=[source.raw,...scope,data.period];
  }
  const refs=(mode==='budget'?data.costs:data.criteria).filter(x=>x.document_id).map(x=>({id:x.document_id,sha:x.document_sha}));
  guard+=" AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=json_extract(j.value,'$.id') AND d.workspace_id=? AND d.client_id=? AND d.sha256=json_extract(j.value,'$.sha') AND d.status IN ('approved','exported')))";
  guardArgs.push(JSON.stringify(refs),...scope);
 }
 if(data&&JSON.stringify(data).length>16000)throw h.err(400,'Fișa depășește limita de text.');
 let stmt;
 if(create)stmt=h.sql(env,'INSERT INTO practice_review_work(id,workspace_id,client_id,mode,data,created_by,changed_by,revision) SELECT ?,?,?,?,?,?,?,? WHERE '+session+guard,newId,u.workspace_id,client,mode,JSON.stringify(data),u.id,u.id,revision,...sa,...guardArgs);
 else if(archive)stmt=h.sql(env,'UPDATE practice_review_work SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,reason=?,changed_by=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session,reason,u.id,revision,id,u.workspace_id,b.revision,...sa);
 else stmt=h.sql(env,'UPDATE practice_review_work SET data=?,updated_at=CURRENT_TIMESTAMP,reason=?,changed_by=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session+guard,JSON.stringify(data),reason,u.id,revision,id,u.workspace_id,b.revision,...sa,...guardArgs);
 const event=(mode==='budget'?'projectbudget':'monthlyquality')+'.'+(create?'created':archive?'archived':'updated');
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,newId);
 try{await env.DB.batch([stmt,audit])}catch(e){if(/practice_review_guard|practice_review_immutable|UNIQUE constraint failed:.*practice_/.test(String(e.message)))throw h.err(409,'Fișă activă duplicată, sursă nevalidă, minute/original deja asociat sau limită atinsă.');throw e}
 const saved=await h.first(env,'SELECT * FROM practice_review_work WHERE id=? AND workspace_id=?',newId,u.workspace_id);
 if(!saved||saved.revision!==revision)throw h.err(409,'Fișa, sursa sau sesiunea s-a modificat.');
 return h.json({record:project(saved)},create?201:200);
}
