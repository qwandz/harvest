import {readBoundedJSON} from './request-limits.js';
import {validDueDate,accountingDay} from './workflow.js';
import {summarizeAging,AGING_LIMIT} from './partner-aging.js';

export const FINANCE_REVIEW_LIMITS=Object.freeze({worksheets:1000,documents:25,versions:50,candidates:AGING_LIMIT,page:25});
export const FINANCE_REVIEW_CURRENCIES=Object.freeze(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
const base='/api/finance-review',states=['pending','reviewed','cancelled'],kinds=['fx','balance'],MAX=999999999999;
const uuid=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const raw=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x);
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const fields=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(x=>keys.includes(x))&&b.confirm===true;
export function financeMinor(v){
 const m=typeof v==='string'&&/^([+-]?)(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(v);
 if(!m||m[0]!==v)throw Error('Sumă nevalidă: maximum 10 cifre și 2 zecimale.');
 const n=Number(m[2])*100+Number((m[3]||'').padEnd(2,'0'));return m[1]==='-'&&n!==0?-n:n;
}
export function financeRate(v){
 const m=typeof v==='string'&&/^(\d{1,6})(?:[.,](\d{1,6}))?$/.exec(v);
 if(!m||m[0]!==v)throw Error('Curs nevalid: maximum 6 cifre întregi și 6 zecimale.');
 const n=Number(m[1])*1000000+Number((m[2]||'').padEnd(6,'0'));if(n===0)throw Error('Cursul trebuie să fie pozitiv.');return n;
}
export function financeConvert(foreign,rate){
 if(!Number.isSafeInteger(foreign)||Math.abs(foreign)>MAX||!Number.isSafeInteger(rate)||rate<=0||rate>MAX)throw Error('Valoare sau curs nevalid.');
 const n=(BigInt(Math.abs(foreign))*BigInt(rate)+500000n)/1000000n;
 if(n>BigInt(MAX))throw Error('Rezultatul depășește limita.');
 return (foreign<0?-1:1)*Number(n)||0;
}
const decimal=(fn,x,h)=>{try{return fn(x)}catch(e){throw h.err(400,e.message)}};
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const columns='id,client_id,kind,reference,currency,snapshot,state,revision,created_at,updated_at';
const project=r=>({...r,snapshot:JSON.parse(r.snapshot),stale:false});
async function loadRow(env,u,h,id){const r=await h.first(env,'SELECT '+columns+' FROM finance_review_work WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!r)throw h.err(404,'Fișă inexistentă.');return project(r);}
async function write(env,h,stmts){try{await env.DB.batch(stmts)}catch(e){if(/finance_review_guard|finance_review_immutable|UNIQUE constraint failed: finance_review_|CHECK constraint failed/.test(String(e.message)))throw h.err(409,'Referința există, sursa sau revizia s-a schimbat ori limita a fost atinsă.');throw e;}}
export async function financeReviewCandidates(env,u,h,client,today=accountingDay()){
 const c=await h.checkClient(env,u,client);
 // All approved/tracked invoice identities from one bounded native snapshot.
 // Bank allocations and legacy links are presence checks only: no bank
 // values are summed into this manually tracked comparison.
 const rows=await h.all(env,"WITH docs AS (SELECT d.id,d.name,d.status,d.data,d.bank_revision FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND (d.status IN ('approved','exported') OR EXISTS(SELECT 1 FROM invoice_tracking t WHERE t.document_id=d.id AND t.workspace_id=d.workspace_id AND t.client_id=d.client_id))), counts AS (SELECT count(*) matched,coalesce(sum(length(data)),0) bytes FROM docs) SELECT counts.*,d.id,d.name,d.status,d.data,d.bank_revision,t.direction,t.basis,t.amount_cents,t.currency,t.due_date,t.source_hash,t.revision,coalesce((SELECT sum(p.amount_cents) FROM invoice_tracking_payments p WHERE p.document_id=d.id AND p.workspace_id=? AND p.client_id=?),0) paid_cents,(SELECT count(*) FROM invoice_tracking_payments p WHERE p.document_id=d.id AND p.workspace_id=? AND p.client_id=?) payment_count,EXISTS(SELECT 1 FROM invoice_tracking_payments p WHERE p.document_id=d.id AND p.workspace_id=? AND p.client_id=? AND (p.currency<>t.currency OR p.paid_on>? OR date(p.paid_on,'+0 days') IS NOT p.paid_on)) payment_bad,(SELECT count(*) FROM bank_links l WHERE l.document_id=d.id) legacy_count,(SELECT count(*) FROM bank_allocations a WHERE a.document_id=d.id AND a.workspace_id=? AND a.client_id=?) alloc_count FROM counts LEFT JOIN docs d ON counts.matched<=? AND counts.bytes<=4000000 LEFT JOIN invoice_tracking t ON t.document_id=d.id AND t.workspace_id=? AND t.client_id=?",u.workspace_id,client,u.workspace_id,client,u.workspace_id,client,u.workspace_id,client,today,u.workspace_id,client,AGING_LIMIT,u.workspace_id,client);
 if(rows[0].matched>AGING_LIMIT||rows[0].bytes>4000000)return {over_limit:true,groups:[],byId:new Map()};
 let s;try{s=await summarizeAging(rows.filter(x=>x.id),c.cui,today)}catch(e){throw h.err(400,'Datele nu permit o comparație exactă.');}
 const originals=new Map(rows.filter(x=>x.id).map(x=>[x.id,x])),byId=new Map(),groups=[];
 for(const g of s.groups){
  const currencies=new Set(g.documents.filter(x=>x.source==='manual'&&x.remaining_cents>0).map(x=>x.currency));
  for(const currency of currencies){
   const direction=g.role==='customer'?'incoming':'outgoing',documents=g.documents.filter(x=>x.source==='manual'&&x.remaining_cents>0&&x.currency===currency).map(x=>{
    const r=originals.get(x.id),d={id:x.id,number:x.number,date:x.date,due:x.due,remaining_minor:x.remaining_cents,revision:r.revision,source_hash:r.source_hash,payment_count:r.payment_count,amount_minor:r.amount_cents,paid_minor:r.paid_cents,invoice_basis:r.basis};
    byId.set(x.id,{...d,key:g.key,party:g.names[0],direction,currency,raw_data:r.data});return d;
   });
   groups.push({key:g.key,party:g.names[0],names:g.names,role:g.role,direction,currency,documents});
  }
 }
 return {over_limit:false,groups,byId,population:rows.filter(x=>x.id).map(x=>({id:x.id,revision:x.bank_revision})),client_cui:c.cui};
}
// Recheck the bounded source population used for duplicate identity exclusion.
// Only IDs and existing bank/source revisions are bound; raw source bytes of
// selected documents are checked separately. A newly added/edited duplicate
// cannot silently turn a preview into an eligible saved/reviewed claim.
export function financeReviewPopulationGuard(source,u,client){
 const predicate="d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND (d.status IN ('approved','exported') OR EXISTS(SELECT 1 FROM invoice_tracking t WHERE t.document_id=d.id AND t.workspace_id=d.workspace_id AND t.client_id=d.client_id))";
 const sql=" AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=? AND cui=?) AND (SELECT count(*) FROM documents d WHERE "+predicate+")=? AND NOT EXISTS(SELECT 1 FROM documents d WHERE "+predicate+" AND NOT EXISTS(SELECT 1 FROM json_each(?) x WHERE d.id=json_extract(x.value,'$.id') AND d.bank_revision IS json_extract(x.value,'$.revision')))";
 return {sql,args:[u.workspace_id,client,source.client_cui,u.workspace_id,client,source.population.length,u.workspace_id,client,JSON.stringify(source.population)]};
}
function isStale(row,source){
 if(row.kind!=='balance')return false;
 if(source.over_limit)return true;
 const s=row.snapshot;
 return s.documents.some(d=>{
  const current=source.byId.get(d.id);
  return !current||current.key!==s.partner_key||current.direction!==s.direction||current.currency!==row.currency||current.revision!==d.revision||current.source_hash!==d.source_hash||current.payment_count!==d.payment_count||current.remaining_minor!==d.remaining_minor;
 });
}
export async function handleFinanceReview(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()],today=accountingDay(),limits=FINANCE_REVIEW_LIMITS;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(p===base&&m==='GET'){
  const client=q.get('client'),kind=q.get('kind'),pageText=q.get('page')??'0',page=Number(pageText);
  h.ok(uuid(client)&&kinds.includes(kind)&&/^\d{1,2}$/.test(pageText)&&page<40&&keys.every(k=>['client','kind','page'].includes(k)&&q.getAll(k).length===1),'Alege firma, tipul și pagina.');
  await h.checkClient(env,u,client);
  const records=await h.all(env,'SELECT '+columns+' FROM finance_review_work WHERE workspace_id=? AND client_id=? AND kind=? ORDER BY created_at DESC,id LIMIT 26 OFFSET ?',u.workspace_id,client,kind,page*limits.page);
  const rows=records.slice(0,limits.page).map(project);
  if(kind==='balance'&&rows.length){
   const live=await financeReviewCandidates(env,u,h,client,today);
   for(const row of rows)row.stale=isStale(row,live);
   const docs=rows.map(x=>x.snapshot.document_id).filter(Boolean);
   if(docs.length){
    const found=await h.all(env,"SELECT id FROM documents WHERE workspace_id=? AND client_id=? AND status<>'rejected' AND id IN (SELECT value FROM json_each(?))",u.workspace_id,client,JSON.stringify(docs));
    const ids=new Set(found.map(x=>x.id));for(const row of rows)if(row.snapshot.document_id&&!ids.has(row.snapshot.document_id))row.stale=true;
   }
  }
  return h.json({today,rows,limits,page,next:records.length>limits.page?page+1:null});
 }
 if(p===base+'/candidates'&&m==='GET'){
  const client=q.get('client');h.ok(keys.length===1&&uuid(client),'Alege firma.');
  const {over_limit,groups}=await financeReviewCandidates(env,u,h,client,today);
  const documents=await h.all(env,"SELECT id,name FROM documents WHERE workspace_id=? AND client_id=? AND status<>'rejected' ORDER BY created_at DESC,id LIMIT 101",u.workspace_id,client);
  return h.json({today,over_limit,groups,documents:documents.slice(0,100),documents_truncated:documents.length>100});
 }
 h.ok(keys.length===0,'Parametri nevalizi.');
 const match=p.match(/^\/api\/finance-review\/([a-f0-9-]{36})\/(history|review)$/),id=match?.[1],suffix=match?.[2],kind=kinds.find(k=>p===base+'/'+k);
 if(!kind&&!uuid(id))throw h.err(404,'Fișă inexistentă.');
 if(suffix==='history'&&m==='GET'){
  const row=await loadRow(env,u,h,id),versions=await h.all(env,'SELECT version_no,revision,state,reason,changed_at FROM finance_review_versions WHERE review_id=? ORDER BY version_no DESC LIMIT 51',id);return h.json({row,versions,limit:limits.versions});
 }
 if(m!=='POST'||suffix==='history')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'finance-review-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,8192),newId=id||h.uuid(),revision=h.uuid(),sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 let stmt,event;
 if(kind){
  h.ok(typeof b.client==='string'&&uuid(b.client)&&raw(b.reference,120)&&key(b.reference).length<=240,'Alege firma și referința.');
  await h.checkClient(env,u,b.client);let snapshot,currency,guard='',guardArgs=[];
  if(kind==='fx'){
   h.ok(fields(b,['client','reference','currency','foreign_amount','carrying_ron','rate','rate_date','source','confirm'])&&FINANCE_REVIEW_CURRENCIES.includes(b.currency)&&b.currency!=='RON'&&validDueDate(b.rate_date)&&b.rate_date<=today&&raw(b.source,160),'Confirmă moneda străină, data cursului și sursa declarată.');
   const foreign=decimal(financeMinor,b.foreign_amount,h),carrying=decimal(financeMinor,b.carrying_ron,h),rate=decimal(financeRate,b.rate,h),converted=decimal(()=>financeConvert(foreign,rate),null,h);
   currency=b.currency;snapshot={foreign_minor:foreign,carrying_ron_minor:carrying,rate_scaled:rate,rate_date:b.rate_date,source:b.source,converted_ron_minor:converted,difference_ron_minor:converted-carrying,foreign_text:b.foreign_amount,carrying_text:b.carrying_ron,rate_text:b.rate};
  }else{
   h.ok(fields(b,['client','reference','document_ids','confirmed_amount','confirmed_on','document_id','confirm'])&&Array.isArray(b.document_ids)&&b.document_ids.length>=1&&b.document_ids.length<=limits.documents&&b.document_ids.every(uuid)&&new Set(b.document_ids).size===b.document_ids.length&&validDueDate(b.confirmed_on)&&b.confirmed_on<=today&&(b.document_id===undefined||b.document_id===null||uuid(b.document_id)),'Confirmă facturile selectate, suma și data declarată extern.');
   const source=await financeReviewCandidates(env,u,h,b.client,today),selected=b.document_ids.map(id=>source.byId.get(id)),first=selected[0];
   if(source.over_limit||!first||selected.some(x=>!x||x.key!==first.key||x.direction!==first.direction||x.currency!==first.currency))throw h.err(409,'Selectează facturi eligibile deschise ale aceluiași partener, sens și monedă.');
   const sum=selected.reduce((n,d)=>n+d.remaining_minor,0);h.ok(Number.isSafeInteger(sum)&&sum<=25*MAX,'Suma selectată depășește limita.');
   const confirmed=decimal(financeMinor,b.confirmed_amount,h),documentId=b.document_id??null;
   if(documentId&&!await h.first(env,"SELECT id FROM documents WHERE workspace_id=? AND client_id=? AND id=? AND status<>'rejected'",u.workspace_id,b.client,documentId))throw h.err(404,'Original indisponibil.');
   currency=first.currency;snapshot={basis:'manual',partner_key:first.key,party:first.party,direction:first.direction,captured_on:today,documents:selected.map(({raw_data,key,party,direction,currency,...r})=>r),selected_minor:sum,confirmed_minor:confirmed,confirmed_text:b.confirmed_amount,confirmed_on:b.confirmed_on,difference_minor:confirmed-sum,document_id:documentId};
   // Recheck selected raw documents, tracker revisions and paid snapshots in
   // the INSERT transaction; raw document data is never persisted here.
   const evidence=JSON.stringify(selected.map(x=>({id:x.id,data:x.raw_data})));
   if(new TextEncoder().encode(evidence).length>80000)throw h.err(409,'Selecția sursă este prea mare. Alege mai puține facturi.');
   guard=" AND NOT EXISTS(SELECT 1 FROM json_each(?) x WHERE NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=json_extract(x.value,'$.id') AND d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND d.status IN ('approved','exported') AND d.data=json_extract(x.value,'$.data')))";
   guardArgs=[evidence,u.workspace_id,b.client];
   const population=financeReviewPopulationGuard(source,u,b.client);guard+=population.sql;guardArgs.push(...population.args);
  }
  stmt=h.sql(env,'INSERT INTO finance_review_work(id,workspace_id,client_id,kind,reference,reference_key,currency,snapshot,revision,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE '+session+guard,newId,u.workspace_id,b.client,kind,b.reference,key(b.reference),currency,JSON.stringify(snapshot),revision,u.id,u.id,...sa,...guardArgs);event='finance_review.created';
 }else{
  h.ok(fields(b,['revision','state','reason','confirm'])&&uuid(b.revision)&&states.includes(b.state)&&raw(b.reason,180),'Confirmă revizia, starea și motivul.');
  const old=await loadRow(env,u,h,id);if(old.revision!==b.revision||old.state===b.state||old.state==='cancelled')throw h.err(409,'Revizie depășită sau stare indisponibilă.');
  let liveGuard='',liveArgs=[];
  if(b.state==='reviewed'&&old.kind==='balance'){
   const live=await financeReviewCandidates(env,u,h,old.client_id,today);
   if(isStale(old,live))throw h.err(409,'Sursele selectate s-au modificat; creează o fișă nouă.');
   const evidence=JSON.stringify(old.snapshot.documents.map(d=>({...d,data:live.byId.get(d.id).raw_data})));
   if(new TextEncoder().encode(evidence).length>90000)throw h.err(409,'Selecția sursă este prea mare.');
   liveGuard=" AND NOT EXISTS(SELECT 1 FROM json_each(?) x WHERE NOT EXISTS(SELECT 1 FROM documents d JOIN invoice_tracking t ON t.document_id=d.id AND t.workspace_id=d.workspace_id AND t.client_id=d.client_id WHERE d.id=json_extract(x.value,'$.id') AND d.workspace_id=? AND d.client_id=? AND d.status IN ('approved','exported') AND d.data=json_extract(x.value,'$.data') AND t.revision=json_extract(x.value,'$.revision') AND t.source_hash=json_extract(x.value,'$.source_hash') AND (SELECT count(*) FROM invoice_tracking_payments p WHERE p.document_id=t.document_id)=json_extract(x.value,'$.payment_count') AND NOT EXISTS(SELECT 1 FROM bank_allocations a WHERE a.document_id=d.id) AND NOT EXISTS(SELECT 1 FROM bank_links l WHERE l.document_id=d.id)))";
   liveArgs=[evidence,u.workspace_id,old.client_id];
   const population=financeReviewPopulationGuard(live,u,old.client_id);liveGuard+=population.sql;liveArgs.push(...population.args);
   if(old.snapshot.document_id){liveGuard+=" AND EXISTS(SELECT 1 FROM documents WHERE id=? AND workspace_id=? AND client_id=? AND status<>'rejected')";liveArgs.push(old.snapshot.document_id,u.workspace_id,old.client_id)}
  }
  stmt=h.sql(env,"UPDATE finance_review_work SET state=?,revision=?,reason=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND state<>'cancelled' AND "+session+liveGuard,b.state,revision,b.reason.trim(),u.id,id,u.workspace_id,b.revision,...sa,...liveArgs);
  event='finance_review.'+({pending:'reopened',reviewed:'reviewed',cancelled:'cancelled'}[b.state]);
 }
 await write(env,h,[stmt,h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,newId)]);
 const found=await h.first(env,'SELECT revision FROM finance_review_work WHERE id=? AND workspace_id=?',newId,u.workspace_id);if(!found||found.revision!==revision)throw h.err(409,'Sursa, sesiunea sau revizia s-a modificat.');
 return h.json({row:await loadRow(env,u,h,newId)},kind?201:200);
}
