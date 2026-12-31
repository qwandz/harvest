import {compareDeclaration} from './declaration-comparison.js';
import {releaseFor,releaseReview} from './anaf-releases.js';
import {declarationSchedule} from './declaration-dates.js';
import {validDueDate,validPeriod,accountingDay} from './workflow.js';
import {DECLARATION_FORMS,DECLARATION_NEXT,validReportPeriod} from './declaration-forms.js';
import {readBoundedJSON} from './request-limits.js';
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const fields=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&b.confirm===true&&Object.keys(b).every(k=>keys.includes(k));
const formTitle=code=>DECLARATION_FORMS.find(f=>f[0]===code)?.[1];
export async function handleDeclarationRegister(req,env,u,h){
 const url=new URL(req.url),base='/api/declaration-work',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 if(p===base&&m==='GET'){
  const client=url.searchParams.get('client'),month=url.searchParams.get('month');h.ok([...url.searchParams.keys()].length===2&&client&&validPeriod(month),'Alege firma și luna de lucru.');await h.checkClient(env,u,client);
  // Document references are scoped and display availability, not receipt validity.
  const rows=await h.all(env,`SELECT r.id,r.form_code,r.title,r.report_period,r.variant,r.work_month,r.due_date,r.state,r.declaration_doc,r.receipt_doc,r.index_ref,r.note,r.revision,
  (SELECT f.internal_due FROM declaration_followup f WHERE f.revision=r.revision) AS internal_due,
  (SELECT u.name FROM declaration_followup f JOIN users u ON u.id=f.actor WHERE f.revision=r.revision) AS responsible,
  (SELECT f.reason FROM declaration_followup f WHERE f.record_id=r.id AND f.parent_id IS NOT NULL) AS difference,
  (SELECT p.form_code||' · '||p.variant||' · '||p.index_ref FROM declaration_followup f
    JOIN declaration_work p ON p.id=f.parent_id WHERE f.record_id=r.id AND p.workspace_id=r.workspace_id AND p.client_id=r.client_id) AS original,
  (SELECT details FROM declaration_dates x WHERE x.record_id=r.id ORDER BY x.rowid DESC LIMIT 1) AS calendar_json,
  (SELECT name FROM documents WHERE id=r.declaration_doc AND workspace_id=r.workspace_id AND client_id=r.client_id AND kind='other' AND status<>'rejected') declaration_name,
  (SELECT name FROM documents WHERE id=r.receipt_doc AND workspace_id=r.workspace_id AND client_id=r.client_id AND kind='other' AND status<>'rejected') receipt_name
  FROM declaration_work r WHERE workspace_id=? AND client_id=? AND work_month=? ORDER BY due_date,form_code,variant LIMIT 51`,u.workspace_id,client,month);
  if(rows.length>50)throw h.err(409,'Prea multe declarații în luna de lucru.');
  const docs=await h.all(env,"SELECT id,name,intake_period,status FROM documents WHERE workspace_id=? AND client_id=? AND kind='other' AND status<>'rejected' ORDER BY created_at DESC,id LIMIT 101",u.workspace_id,client);
  return h.json({records:rows.map(({calendar_json,...row})=>{
   if(!calendar_json)return row;
   const calendar=JSON.parse(calendar_json);
   return {...row,calendar,release_status:releaseReview(row.form_code,row.report_period,calendar.release)};
  }),documents:docs.slice(0,100),documents_truncated:docs.length>100,today:accountingDay()});
 }
 if(m==='GET'&&p.startsWith(base+'/history/')){
  const id=p.slice((base+'/history/').length);h.ok(uuid(id)&&!url.search,'Declarație nevalidă.');
  const record=await h.first(env,'SELECT id FROM declaration_work WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!record)throw h.err(404,'Declarație inexistentă.');
  return h.json({history:await h.all(env,'SELECT state,due_date,declaration_doc,receipt_doc,index_ref,note,created_at,(SELECT internal_due FROM declaration_followup f WHERE f.revision=declaration_history.id) AS internal_due FROM declaration_history WHERE record_id=? ORDER BY rowid DESC LIMIT 30',id)});
 }
 if(m==='GET'&&p.startsWith(base+'/comparisons/')){
  const record=p.slice((base+'/comparisons/').length);
  h.ok(uuid(record)&&!url.search,'Fișă nevalidă.');
  const r=await h.first(env,'SELECT * FROM declaration_work WHERE id=? AND workspace_id=?',record,u.workspace_id);
  if(!r)throw h.err(404,'Declarație inexistentă.');
  const rows=await h.all(env,'SELECT id,revision,source_ref,entries,created_at FROM declaration_comparisons WHERE record_id=? ORDER BY rowid DESC LIMIT 10',record);
  return h.json({record,revision:r.revision,client:r.client_id,rows:rows.map(x=>{
   const entries=JSON.parse(x.entries);
   return {...x,entries,comparison:compareDeclaration(r.form_code,r.report_period,entries)};
  })});
 }
 if(url.search||m!=='POST'||!['create','update','compare'].some(x=>p===base+'/'+x))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'declarations-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,p===base+'/compare'?12000:4096),id=h.uuid();h.ok(typeof b?.client==='string'&&b.confirm===true,'Confirmă firma și operațiunea.');const firm=await h.checkClient(env,u,b.client);
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const audit=(event,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,target);
 if(p===base+'/compare'){
  h.ok(fields(b,['client','record','revision','previous','entries','source_ref','confirm'])&&uuid(b.record)&&uuid(b.revision)&&(b.previous===null||uuid(b.previous))&&clean(b.source_ref,120),'Confirmă sursa și datele fișei.');
  const r=await h.first(env,'SELECT * FROM declaration_work WHERE id=? AND workspace_id=? AND client_id=?',b.record,u.workspace_id,b.client);
  if(!r)throw h.err(404,'Declarație inexistentă.');
  let comparison;
  try{comparison=compareDeclaration(r.form_code,r.report_period,b.entries)}catch(e){throw h.err(400,e.message)}
  h.ok(JSON.stringify(b.entries).length<=3000,'Reduce numărul de linii sau lungimea explicației.');
  const insert=h.sql(env,`INSERT INTO declaration_comparisons(id,record_id,revision,actor,entries,source_ref)
   SELECT ?,r.id,r.revision,?,?,? FROM declaration_work r
   WHERE r.id=? AND r.workspace_id=? AND r.client_id=? AND r.revision=?
   AND (SELECT x.id FROM declaration_comparisons x WHERE x.record_id=r.id ORDER BY x.rowid DESC LIMIT 1) IS ?
   AND ${session}`,id,u.id,JSON.stringify(b.entries),b.source_ref.trim(),r.id,u.workspace_id,b.client,b.revision,b.previous,...sa);
  await env.DB.batch([insert,audit('declaration.compared',r.id)]);
  if(!await h.first(env,'SELECT id FROM declaration_comparisons WHERE id=?',id))throw h.err(409,'Fișa s-a schimbat. Redeschide comparația.');
  return h.json({id,comparison},201);
 }
 let stmt,target=id,event,calendar,followup;
 if(Object.hasOwn(b,'calendar')){
  try{calendar=declarationSchedule(b.calendar,b.due_date)}catch(error){throw h.err(400,error.message)}
 }
 if(p.endsWith('/create')){
  const code=typeof b.form_code==='string'?b.form_code.trim().toUpperCase():'',title=formTitle(code)||clean(b.title,140),variant=clean(b.variant,40),note=clean(b.note,240);
  h.ok(fields(b,['client','form_code','title','report_period','variant','work_month','due_date','note','confirm','calendar','parent_id'])&&/^[A-Z0-9-]{1,20}$/.test(code)&&title&&variant&&note&&validReportPeriod(b.report_period)&&validPeriod(b.work_month)&&validDueDate(b.due_date),'Alege formularul, perioada, varianta, luna de lucru și termenul verificat, cu explicație.');
  if(Object.hasOwn(b,'parent_id')){
   h.ok(uuid(b.parent_id),'Alege declarația acceptată.');
   followup=[b.parent_id,null,note];
  }
  if(calendar)calendar.release=releaseFor(code,b.report_period)?.id??null;
  stmt=h.sql(env,"INSERT INTO declaration_work(id,workspace_id,client_id,form_code,title,report_period,variant,work_month,due_date,state,note,revision,created_by) SELECT ?,?,?,?,?,?,?,?,?,'planned',?,?,? WHERE "+session,id,u.workspace_id,b.client,code,title,b.report_period,variant.toLocaleLowerCase('ro'),b.work_month,b.due_date,note,id,u.id,...sa);event='declaration.created';
 }else{
  h.ok(fields(b,['client','record','revision','state','due_date','declaration_doc','receipt_doc','receipt_cui','receipt_code','receipt_period','receipt_index','internal_due','index_ref','note','confirm','calendar'])&&uuid(b.record)&&uuid(b.revision)&&clean(b.note,240),'Confirmă starea și explicația.');
  const r=await h.first(env,'SELECT * FROM declaration_work WHERE id=? AND workspace_id=? AND client_id=?',b.record,u.workspace_id,b.client);if(!r)throw h.err(404,'Declarație inexistentă.');if(r.revision!==b.revision)throw h.err(409,'Declarația s-a modificat.');
  h.ok(DECLARATION_NEXT[r.state].includes(b.state),'Tranziție nepermisă.');
  if(calendar)calendar.release=releaseFor(r.form_code,r.report_period)?.id??null;
  if(calendar&&r.state!=='planned')throw h.err(409,'Calendarul este blocat după pregătire.');
  if(!calendar&&r.due_date!==b.due_date&&await h.first(env,'SELECT 1 FROM declaration_dates WHERE record_id=?',r.id))throw h.err(409,'Confirmă și calendarul actualizat.');
  let due=r.due_date,doc=null,receipt=null,index=null;
  if(r.state==='planned'){h.ok(validDueDate(b.due_date),'Confirmă termenul verificat.');due=b.due_date;}else h.ok(b.due_date===r.due_date,'Termenul nu se mai poate modifica după pregătire.');
  if(['prepared','submitted','accepted','rejected'].includes(b.state)){
   doc=b.state==='prepared'?b.declaration_doc:r.declaration_doc;h.ok(uuid(doc),'Leagă declarația pregătită din Documente (Alte documente).');
   if(['submitted','accepted','rejected'].includes(b.state)){index=b.state==='submitted'?clean(b.index_ref,100):r.index_ref;h.ok(index,'Introdu indexul de depunere externă.');}
   if(['accepted','rejected'].includes(b.state)){receipt=b.receipt_doc;h.ok(uuid(receipt)&&receipt!==doc,'Leagă recipisa distinctă din Documente (Alte documente).');}
  }
  if(b.state==='rejected'){
   h.ok(validDueDate(b.internal_due),'Alege termenul intern pentru corectură.');
   followup=[null,b.internal_due,b.note.trim()];
  }
  let proofGuard='';
  if(receipt){
   h.ok(clean(b.receipt_cui,20)===firm.cui && clean(b.receipt_code,20)===r.form_code &&
    clean(b.receipt_period,10)===r.report_period && clean(b.receipt_index,100)===index,
    'Datele transcrise din recipisă nu coincid cu firma, formularul, perioada și indexul. Recipisa nu a fost asociată.');
   proofGuard=` AND EXISTS(SELECT 1 FROM clients c WHERE c.id=declaration_work.client_id
     AND c.workspace_id=declaration_work.workspace_id AND c.cui=?)
    AND NOT EXISTS(SELECT 1 FROM declaration_history h
     JOIN documents old ON old.id=h.receipt_doc JOIN documents candidate ON candidate.id=?
     WHERE old.workspace_id=declaration_work.workspace_id AND old.client_id=declaration_work.client_id
      AND (old.id=candidate.id OR (length(old.sha256)=64 AND old.sha256=candidate.sha256)))`;
   sa.push(firm.cui,receipt);
  }
  // All document joins and session/tenant/CAS checks are rechecked in SQL.
  stmt=h.sql(env,'UPDATE declaration_work SET state=?,due_date=?,declaration_doc=?,receipt_doc=?,index_ref=?,note=?,revision=? WHERE id=? AND workspace_id=? AND client_id=? AND revision=? AND '+session+proofGuard,b.state,due,doc,receipt,index,b.note.trim(),id,r.id,u.workspace_id,b.client,b.revision,...sa);target=r.id;event='declaration.updated';
 }
 try{await env.DB.batch([stmt,audit(event,target),...(followup?[h.sql(env,
  'INSERT INTO declaration_followup(revision,record_id,parent_id,internal_due,reason,actor) SELECT ?,?,?,?,?,? WHERE changes()=1',
  id,target,...followup,u.id)]:[]),...(calendar?[h.sql(env,
  'INSERT INTO declaration_dates(revision,record_id,details,actor) SELECT ?,?,?,? WHERE changes()=1',
  id,target,JSON.stringify(calendar),u.id)]:[])]);}catch(e){if(/declaration_check_errors/.test(e.message))throw h.err(409,'Programul ANAF a găsit erori în acest fișier. Înlocuiește fișierul înainte de depunere.');if(/declaration_guard|UNIQUE constraint failed: declaration_work/.test(e.message))throw h.err(409,'Verifică formularul și perioada originalului. Dosar duplicat, document din altă firmă sau indisponibil, limită atinsă ori stare nevalidă.');throw e}
 if(!await h.first(env,'SELECT id FROM declaration_work WHERE id=? AND revision=?',target,id))throw h.err(409,'Sesiune sau declarație modificată ori recipisă deja folosită. Reîncarcă lista și verifică documentul.');return h.json({id:target},201);
}
