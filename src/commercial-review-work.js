import {readBoundedJSON} from './request-limits.js';
import {validDueDate,accountingDay} from './workflow.js';
import {financeReviewCandidates,financeMinor,financeReviewPopulationGuard} from './finance-review-work.js';
export const COMMERCIAL_REVIEW_LIMITS=Object.freeze({payments:100,prospects:200,lines:25,versions:50});
export const PROSPECT_STATES=['new','followup','review','closed'];
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const shape=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
export function normalizeProspect(d,today){
 if(!shape(d,['label','reference','status','observed_date','next_contact_date','notes']))throw Error('Date nevalide.');
 const label=clean(d.label,120),reference=clean(d.reference,100),notes=d.notes===''||d.notes==null?'':clean(d.notes,500),next=d.next_contact_date===null||d.next_contact_date===undefined||d.next_contact_date===''?null:d.next_contact_date;
 if(!label||!reference||notes===null||!PROSPECT_STATES.includes(d.status)||!validDueDate(d.observed_date)||d.observed_date>today||(next!==null&&(!validDueDate(next)||next<d.observed_date)))throw Error('Completează denumirea, referința, etapa și data observată.');
 if(d.status==='closed'&&next)throw Error('O fișă încheiată nu are o dată de contact planificată.');
 return {label,reference,status:d.status,observed_date:d.observed_date,next_contact_date:next,notes};
}
export function normalizeProposal(d,source,today){
 if(!shape(d,['reference','lines'])||!clean(d.reference,120)||!Array.isArray(d.lines)||d.lines.length<1||d.lines.length>25||source.over_limit)throw Error('Alege referința și 1–25 de facturi eligibile.');
 const seen=new Set();let first=null;
 const lines=d.lines.map(l=>{
  if(!shape(l,['document_id','amount'])||!uuid(l.document_id)||seen.has(l.document_id))throw Error('Facturi distincte necesare.');
  seen.add(l.document_id);const src=source.byId.get(l.document_id);
  if(!src||src.direction!=='outgoing'||first&&(src.key!==first.key||src.currency!==first.currency))throw Error('Alege facturi de plătit ale aceluiași furnizor și aceleiași monede.');
  if(!first)first=src;
  const proposed_minor=financeMinor(l.amount);
  if(proposed_minor<=0||proposed_minor>src.remaining_minor)throw Error('Suma propusă trebuie să fie pozitivă și să nu depășească suma rămasă.');
  const {raw_data,key,party,direction,currency,...snapshot}=src;
  return {...snapshot,proposed_minor};
 });
 return {reference:d.reference.trim(),partner_key:first.key,party:first.party,currency:first.currency,direction:'outgoing',captured_on:today,lines,total_minor:lines.reduce((n,l)=>n+l.proposed_minor,0)};
}
const project=r=>({...r,data:JSON.parse(r.data)});
export function proposalStale(d,source){
 return source.over_limit||d.lines.some(l=>{
  const cur=source.byId.get(l.id);
  return !cur||cur.key!==d.partner_key||cur.direction!=='outgoing'||cur.currency!==d.currency||['revision','source_hash','payment_count','remaining_minor','amount_minor','paid_minor','invoice_basis'].some(k=>cur[k]!==l[k]);
 });
}
// All source bytes and tracking/payment state remain unchanged at statement time.
function evidenceGuard(data,source,scope,h){
 const evidence=JSON.stringify(data.lines.map(l=>({...l,data:source.byId.get(l.id).raw_data})));
 if(new TextEncoder().encode(evidence).length>85000)throw h.err(409,'Selecția sursă este prea mare. Alege mai puține facturi.');
 const guard=` AND NOT EXISTS(SELECT 1 FROM json_each(?) x WHERE NOT EXISTS(
 SELECT 1 FROM documents d JOIN invoice_tracking t ON t.document_id=d.id AND t.workspace_id=d.workspace_id AND t.client_id=d.client_id
 WHERE d.id=json_extract(x.value,'$.id') AND d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND d.status IN ('approved','exported')
 AND d.data=json_extract(x.value,'$.data') AND t.direction='outgoing' AND t.currency=? AND t.basis=json_extract(x.value,'$.invoice_basis')
 AND t.revision=json_extract(x.value,'$.revision') AND t.source_hash=json_extract(x.value,'$.source_hash') AND t.amount_cents=json_extract(x.value,'$.amount_minor')
 AND (SELECT count(*) FROM invoice_tracking_payments p WHERE p.document_id=t.document_id AND p.workspace_id=t.workspace_id AND p.client_id=t.client_id)=json_extract(x.value,'$.payment_count')
 AND COALESCE((SELECT sum(p.amount_cents) FROM invoice_tracking_payments p WHERE p.document_id=t.document_id AND p.workspace_id=t.workspace_id AND p.client_id=t.client_id),0)=json_extract(x.value,'$.paid_minor')
 AND NOT EXISTS(SELECT 1 FROM bank_allocations a WHERE a.document_id=d.id) AND NOT EXISTS(SELECT 1 FROM bank_links l WHERE l.document_id=d.id)))`;
 return [guard,[evidence,...scope,data.currency]];
}
export async function handleCommercialReviewWork(req,env,u,h){
 const url=new URL(req.url),base='/api/commercial-review-work',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const q=url.searchParams,keys=[...q.keys()],today=accountingDay();
 if(p===base&&m==='GET'){
  const mode=q.get('mode'),client=q.get('client');
  h.ok(['payments','prospects'].includes(mode)&&keys.every(k=>['mode','client'].includes(k)&&q.getAll(k).length===1)&&(client===null?mode==='prospects':uuid(client)),'Alege registrul și firma, dacă este necesară.');
  if(client)await h.checkClient(env,u,client);
  const cap=COMMERCIAL_REVIEW_LIMITS[mode];
  const rows=await h.all(env,'SELECT r.*,c.name AS client_name FROM commercial_review_work r LEFT JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id WHERE r.workspace_id=? AND r.mode=?'+(client?' AND r.client_id=?':'')+' ORDER BY r.state=\'cancelled\',r.updated_at DESC,r.id LIMIT '+(cap+1),u.workspace_id,mode,...(client?[client]:[]));
  if(rows.length>cap)throw h.err(409,'Limita registrului a fost depășită.');
  const records=rows.map(project);let groups=[],over_limit=false;
  if(mode==='payments'){
   const source=await financeReviewCandidates(env,u,h,client,today);over_limit=source.over_limit;
   const active=new Set(records.filter(r=>r.state!=='cancelled').flatMap(r=>r.data.lines.map(l=>l.id)));
   for(const r of records)r.source_stale=proposalStale(r.data,source);
   groups=source.groups.filter(g=>g.direction==='outgoing').map(g=>({...g,documents:g.documents.filter(d=>!active.has(d.id))})).filter(g=>g.documents.length);
  }
  return h.json({records,groups,over_limit,today,limits:COMMERCIAL_REVIEW_LIMITS});
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 const match=p.match(/^\/api\/commercial-review-work\/([a-f0-9-]{36})(?:\/(review|cancel|history))?$/),id=match?.[1],suffix=match?.[2];
 if(id&&suffix==='history'&&m==='GET'){
  if(!await h.first(env,'SELECT id FROM commercial_review_work WHERE id=? AND workspace_id=?',id,u.workspace_id))throw h.err(404,'Fișă inexistentă.');
  const rows=await h.all(env,'SELECT version_no,revision,changed_at,reason,snapshot FROM commercial_review_versions WHERE record_id=? ORDER BY version_no DESC LIMIT 51',id);
  if(rows.length>50)throw h.err(409,'Istoric indisponibil.');
  return h.json({versions:rows.map(r=>({...r,snapshot:JSON.parse(r.snapshot)}))});
 }
 const create=p===base&&m==='POST',update=!!id&&!suffix&&m==='PATCH',review=!!id&&suffix==='review'&&m==='POST',cancel=!!id&&suffix==='cancel'&&m==='POST';
 if(!create&&!update&&!review&&!cancel)throw h.err(405,'Operațiune nepermisă.');
 await h.limit(req,env,'commercial-review-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,12000),newId=id||h.uuid(),revision=h.uuid();
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 let current,client,mode,reason='',data,guard='',guardArgs=[];
 if(create){
  h.ok(shape(b,['mode','client','data','confirm'])&&b.confirm===true&&['payments','prospects'].includes(b.mode)&&(b.client===null?b.mode==='prospects':uuid(b.client)),'Confirmă registrul și firma, dacă este cazul.');
  client=b.client;mode=b.mode;if(client)await h.checkClient(env,u,client);
 }else{
  reason=clean(b?.reason,180);h.ok(shape(b,update?['revision','data','reason','confirm']:['revision','reason','confirm'])&&b.confirm===true&&uuid(b.revision)&&reason,'Confirmă revizia și motivul.');
  current=await h.first(env,'SELECT * FROM commercial_review_work WHERE id=? AND workspace_id=?',id,u.workspace_id);
  if(!current)throw h.err(404,'Fișă inexistentă.');
  if(current.state==='cancelled'||current.revision!==b.revision)throw h.err(409,'Fișa s-a modificat sau este anulată.');
  client=current.client_id;mode=current.mode;if(client)await h.checkClient(env,u,client);
  if(update&&mode!=='prospects'||review&&(mode!=='payments'||current.state!=='draft'))throw h.err(409,'Operațiune indisponibilă.');
 }
 if(mode==='payments'&&(create||review)){
  const src=await financeReviewCandidates(env,u,h,client,today);
  if(src.over_limit)throw h.err(409,'Limita sursei a fost depășită; nu se acceptă rezultate parțiale.');
  if(create)try{data=normalizeProposal(b.data,src,today)}catch(e){throw h.err(400,e.message)}
  else{data=JSON.parse(current.data);if(proposalStale(data,src))throw h.err(409,'Sursa sau plățile s-au modificat. Anulează propunerea și creează una nouă.')}
  [guard,guardArgs]=evidenceGuard(data,src,[u.workspace_id,client],h);
  const population=financeReviewPopulationGuard(src,u,client);guard+=population.sql;guardArgs.push(...population.args);
 }else if(mode==='prospects'&&(create||update)){
  try{data=normalizeProspect(b.data,today)}catch(e){throw h.err(400,e.message)}
 }
 if(data&&JSON.stringify(data).length>20000)throw h.err(400,'Fișa depășește limita de text.');
 let stmt;
 if(create)stmt=h.sql(env,'INSERT INTO commercial_review_work(id,workspace_id,client_id,mode,data,created_by,changed_by,revision) SELECT ?,?,?,?,?,?,?,? WHERE '+session+guard,newId,u.workspace_id,client,mode,JSON.stringify(data),u.id,u.id,revision,...sa,...guardArgs);
 else if(update)stmt=h.sql(env,'UPDATE commercial_review_work SET data=?,updated_at=CURRENT_TIMESTAMP,reason=?,changed_by=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND state=\'draft\' AND '+session,JSON.stringify(data),reason,u.id,revision,id,u.workspace_id,b.revision,...sa);
 else stmt=h.sql(env,'UPDATE commercial_review_work SET state=?,updated_at=CURRENT_TIMESTAMP,reason=?,changed_by=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND state<>\'cancelled\' AND '+session+guard,review?'reviewed':'cancelled',reason,u.id,revision,id,u.workspace_id,b.revision,...sa,...guardArgs);
 const event=(mode==='payments'?'paymentproposal':'prospect')+'.'+(create?'created':update?'updated':review?'reviewed':'cancelled');
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,newId);
 try{await env.DB.batch([stmt,audit])}catch(e){if(/commercial_review_guard|commercial_review_immutable/.test(String(e.message)))throw h.err(409,'Factură deja într-o propunere activă, sursă nevalidă sau limită atinsă.');throw e}
 const saved=await h.first(env,'SELECT * FROM commercial_review_work WHERE id=? AND workspace_id=?',newId,u.workspace_id);
 if(!saved||saved.revision!==revision)throw h.err(409,'Fișa, sursa sau sesiunea s-a modificat.');
 return h.json({record:project(saved)},create?201:200);
}
