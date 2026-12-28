import {readBoundedJSON} from './request-limits.js';
import {validDueDate} from './workflow.js';
import {bankStatementHash,bankStoredTotals} from './bank-coverage-controls.js';
export const BANK_CONTINUITY_LIMITS={accounts:100,statements:24,days:366,page:25,rows:500,review_versions:50};
export const BANK_ROW_DISPOSITIONS={investigate:'De investigat',request_document:'De solicitat document',manual_other:'Altă justificare de verificat',reviewed:'Revizuit manual (nu înseamnă alocat)'};
const BASE='/api/bank-continuity-review',L=BANK_CONTINUITY_LIMITS;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const shape=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const days=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
const shift=(a,d)=>new Date(Date.parse(a)+d*86400000).toISOString().slice(0,10);
const intersect=(a,b)=>a.from<=b.to&&a.to>=b.from;
const validRange=(a,b)=>validDueDate(a)&&validDueDate(b)&&a<=b&&days(a,b)<L.days;
const order=(a,b)=>a.from.localeCompare(b.from)||a.to.localeCompare(b.to)||a.id.localeCompare(b.id);
export function intervalFindings(intervals,from,to,kind){
 const relevant=intervals.filter(x=>validDueDate(x.from)&&validDueDate(x.to)&&x.from<=x.to&&intersect(x,{from,to})).sort(order),out=[];
 for(let i=0;i<relevant.length;i++)for(let j=i+1;j<relevant.length;j++){
  const a=relevant[i],b=relevant[j];if(b.from>a.to)break;
  const start=[a.from,b.from,from].sort().at(-1),end=[a.to,b.to,to].sort()[0];
  if(start<=end)out.push({kind:kind+'_overlap',from:start,to:end,statements:[a.id,b.id]});
 }
 let cursor=from;
 for(const item of relevant){
  if(item.from>cursor)out.push({kind:kind+'_gap',from:cursor,to:shift(item.from,-1)});
  if(item.to>=cursor)cursor=shift(item.to,1);
 }
 if(cursor<=to)out.push({kind:kind+'_gap',from:cursor,to});
 if(kind==='declared'){
  for(let i=1;i<relevant.length;i++){
   const a=relevant[i-1],b=relevant[i];
   // No comparison through a gap, overlap, or ambiguous neighboring period.
   if(shift(a.to,1)!==b.from||relevant.some(c=>c!==a&&c!==b&&(intersect(a,c)||intersect(b,c))))continue;
   const difference=b.opening_cents-a.closing_cents;
   out.push({kind:'declared_continuity',from:a.to,to:b.from,statements:[a.id,b.id],closing_cents:a.closing_cents,opening_cents:b.opening_cents,difference_cents:difference});
  }
 }
 return out;
}
const stmtJSON="json_array(s.id,s.account,s.format,s.source_format,s.signature,s.source,s.rows,s.row_count,s.date_from,s.date_to,s.credit,s.debit,s.mt940_statement_key,s.mt940_fingerprint)";
async function statement(env,u,h,client,account,id){
 return h.first(env,`SELECT s.*,${stmtJSON} AS guard_raw FROM bank_statements s WHERE s.workspace_id=? AND s.client_id=? AND s.account=? AND s.id=?`,u.workspace_id,client,account.account_key,id);
}
async function accountFor(env,u,h,client,id){
 const a=await h.first(env,"SELECT id,account_key,currency,expected_from,expected_to,version FROM bank_expected_accounts WHERE workspace_id=? AND client_id=? AND id=?",u.workspace_id,client,id);
 if(!a)throw h.err(404,'Cont așteptat inexistent.');
 if(a.currency!=='RON')throw h.err(409,'Doar conturi RON sunt disponibile pentru verificare.');
 return a;
}
async function continuity(env,u,h,client,account,from,to){
 const scope=[u.workspace_id,client],s=await h.all(env,`SELECT id,name,row_count,date_from,date_to,credit,debit FROM bank_statements b
 WHERE workspace_id=? AND client_id=? AND account=? AND ((date_from<=? AND date_to>=?) OR EXISTS(SELECT 1 FROM bank_statement_controls c WHERE c.workspace_id=b.workspace_id AND c.client_id=b.client_id AND c.statement_id=b.id AND c.account_id=? AND c.period_from<=? AND c.period_to>=?))
 ORDER BY date_from,date_to,id LIMIT ${L.statements+1}`,...scope,account.account_key,to,from,account.id,to,from);
 const controls=await h.all(env,`SELECT c.* FROM bank_statement_controls c WHERE workspace_id=? AND client_id=? AND account_id=? AND ((period_from<=? AND period_to>=?) OR EXISTS(SELECT 1 FROM bank_statements b WHERE b.workspace_id=c.workspace_id AND b.client_id=c.client_id AND b.id=c.statement_id AND b.account=? AND b.date_from<=? AND b.date_to>=?)) ORDER BY period_from,period_to,statement_id LIMIT ${L.statements+1}`,...scope,account.id,to,from,account.account_key,to,from);
 if(s.length>L.statements||controls.length>L.statements)throw h.err(409,'Prea multe extrase în interval. Restrânge perioada; nu calculăm rezultate parțiale.');
 const checked=[];
 for(const c of controls){
  const st=s.some(x=>x.id===c.statement_id)?await statement(env,u,h,client,account,c.statement_id):null;
  let stale=true;try{if(st){bankStoredTotals(st);stale=c.account_version!==account.version||c.source_hash!==await bankStatementHash(st,h)}}catch{}
  checked.push({id:c.statement_id,control_id:c.id,version:c.version,from:c.period_from,to:c.period_to,opening_cents:c.opening_cents,closing_cents:c.closing_cents,difference_cents:c.difference_cents,source_stale:stale,source_missing:!st});
 }
 const observed=s.map(x=>({id:x.id,from:x.date_from,to:x.date_to}));
 const declared=checked.filter(c=>!c.source_stale);
 // Expected scope is explicit; dates outside the registered interval are not called gaps.
 const start=from<account.expected_from?account.expected_from:from,end=account.expected_to&&to>account.expected_to?account.expected_to:to;
 const findings=start<=end?[...intervalFindings(observed,start,end,'observed'),...intervalFindings(declared,start,end,'declared')]:[];
 return {account,from,to,expected_intersection:start<=end?{from:start,to:end}:null,statements:s,controls:checked,findings};
}
const rowExpression=`json_array(json(j.value),
 (SELECT COALESCE(json_group_array(json(x)),'[]') FROM (
  SELECT json_array(l.document_id,l.created_at,d.bank_revision,d.status,d.kind) x
  FROM bank_links l LEFT JOIN documents d ON d.id=l.document_id AND d.workspace_id=s.workspace_id AND d.client_id=s.client_id
  WHERE l.statement_id=s.id AND l.row_index=CAST(j.key AS INTEGER) ORDER BY l.document_id LIMIT 2)),
 (SELECT COALESCE(json_group_array(json(x)),'[]') FROM (
  SELECT json_array(a.id,a.document_id,a.amount_cents,a.source_hash,a.source_revision,a.row_cents,a.invoice_cents,a.basis,a.direction,d.bank_revision,d.status,d.kind) x
  FROM bank_allocations a LEFT JOIN documents d ON d.id=a.document_id AND d.workspace_id=s.workspace_id AND d.client_id=s.client_id
  WHERE a.workspace_id=s.workspace_id AND a.client_id=s.client_id AND a.statement_id=s.id AND a.row_index=CAST(j.key AS INTEGER) ORDER BY a.id LIMIT 21)))`;
const rowSQL=`SELECT CAST(j.key AS INTEGER) AS row_index,${rowExpression} AS raw
 FROM bank_statements s,json_each(s.rows) j
 WHERE s.workspace_id=? AND s.client_id=? AND s.account=? AND s.id=? AND CAST(j.key AS INTEGER)>=? AND CAST(j.key AS INTEGER)<? ORDER BY CAST(j.key AS INTEGER)`;
const rowArgs=(u,client,account,id,offset,end)=>[u.workspace_id,client,account.account_key,id,offset,end];
// The array contains original row, link and allocation state; only local
// metadata is returned, and only the hash plus row date/cents are persisted.
export function classifyBankRow(raw){
 const [row,linkRaw,allocRaw]=typeof raw==='string'?JSON.parse(raw):raw,links=typeof linkRaw==='string'?JSON.parse(linkRaw):linkRaw,allocations=typeof allocRaw==='string'?JSON.parse(allocRaw):allocRaw;
 if(!row||!validDueDate(row.date)||!Number.isSafeInteger(row.cents)||row.cents===0||Math.abs(row.cents)>100000000000||links.length>1||allocations.length>20)throw Error('Rând bancar nevalid sau depășit.');
 const stale=links.some(l=>l[4]!=='invoice'||!['approved','exported'].includes(l[3]))||allocations.some(a=>a[4]!==a[9]||a[5]!==row.cents||a[11]!=='invoice'||!['approved','exported'].includes(a[10])||!Number.isSafeInteger(a[2])||a[2]<=0);
 const allocated=allocations.reduce((n,a)=>n+a[2],0);
 let state,remaining_cents=null;
 if(stale||links.length&&allocations.length||allocated>Math.abs(row.cents))state='stale';
 else if(links.length)state='linked';
 else {remaining_cents=Math.abs(row.cents)-allocated;state=remaining_cents===0?'allocated':allocated>0?'partial':'unallocated';}
 return {date:row.date,cents:row.cents,description:String(row.description??'').slice(0,500),reference:String(row.reference??'').slice(0,160),state,remaining_cents,recorded_cents:allocated};
}
const exception=r=>!['linked','allocated'].includes(r.state);
const reviewMeta='id,statement_id,account_id,row_index,version,source_hash,row_date,row_cents,disposition,note,reviewed_at';
async function rowSource(env,u,h,client,account,st,offset,end){
 let rows;
 try{bankStoredTotals(st)}catch{throw h.err(409,'Sursa extrasului este nevalidă sau depășită.')}
 rows=await h.all(env,rowSQL,...rowArgs(u,client,account,st.id,offset,end));
 const stHash=await bankStatementHash(st,h),out=[];
 for(const r of rows){
  let data;try{data=classifyBankRow(r.raw)}catch(e){throw h.err(409,e.message)}
  out.push({...data,row_index:r.row_index,source_hash:await h.sha(JSON.stringify([account.id,account.version,stHash,r.raw])),raw:r.raw});
 }
 return out;
}
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const parseOffset=(q,h)=>{const v=q.get('offset')??'0';h.ok(/^\d{1,5}$/.test(v)&&Number(v)<=10000,'Pagină nevalidă.');return Number(v);};
const strict=(q,h,allowed)=>h.ok([...q.keys()].every(k=>allowed.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
export async function handleBankContinuityReview(req,env,u,h){
 const url=new URL(req.url),q=url.searchParams,p=url.pathname,m=req.method;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const ownerArgs=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const liveOwner=async()=>{if(!await h.first(env,`SELECT 1 AS active WHERE ${ownerGuard}`,...ownerArgs))throw h.err(401,'Sesiunea nu mai este activă.');};
 const readReply=async value=>{await liveOwner();return h.json(value)};
 if(m==='GET')await liveOwner();
 if(m==='GET'&&p===BASE){
  strict(q,h,['client','account','from','to','offset']);
  const client=q.get('client'),aid=q.get('account'),from=q.get('from'),to=q.get('to');
  h.ok(client&&client.length<=80,'Alege firma.');await h.checkClient(env,u,client);
  if(!aid){
   h.ok(!from&&!to,'Alege contul așteptat.');
   const offset=parseOffset(q,h),rows=await h.all(env,`SELECT id,account_key,currency,expected_from,expected_to,version FROM bank_expected_accounts WHERE workspace_id=? AND client_id=? AND currency='RON' ORDER BY account_key,id LIMIT ${L.page+1} OFFSET ?`,u.workspace_id,client,offset);
   return readReply({accounts:rows.slice(0,L.page),next:rows.length>L.page?offset+L.page:null,limits:L});
  }
  h.ok(uuid(aid)&&validRange(from,to),'Alege un cont și un interval de maximum 366 zile.');
  const a=await accountFor(env,u,h,client,aid),result=await continuity(env,u,h,client,a,from,to),offset=parseOffset(q,h);
  return readReply({...result,findings:result.findings.slice(offset,offset+L.page),finding_total:result.findings.length,next:offset+L.page<result.findings.length?offset+L.page:null,limits:L});
 }
 if(m==='GET'&&p===BASE+'/rows'){
  strict(q,h,['client','account','statement','offset']);
  const client=q.get('client'),aid=q.get('account'),sid=q.get('statement'),offset=parseOffset(q,h);
  h.ok(client&&client.length<=80&&uuid(aid)&&uuid(sid)&&offset<=L.rows,'Selectează firma, contul și extrasul.');await h.checkClient(env,u,client);
  const a=await accountFor(env,u,h,client,aid),st=await statement(env,u,h,client,a,sid);
  if(!st)throw h.err(404,'Extras inexistent în acest cont.');
  const rows=await rowSource(env,u,h,client,a,st,offset,offset+L.page);
  const reviews=await h.all(env,`SELECT ${reviewMeta} FROM bank_row_exception_reviews r WHERE workspace_id=? AND client_id=? AND statement_id=? AND row_index>=? AND row_index<? AND version=(SELECT MAX(version) FROM bank_row_exception_reviews z WHERE z.workspace_id=r.workspace_id AND z.client_id=r.client_id AND z.statement_id=r.statement_id AND z.row_index=r.row_index)`,u.workspace_id,client,sid,offset,offset+L.page);
  return readReply({statement:{id:sid,name:st.name,date_from:st.date_from,date_to:st.date_to,row_count:st.row_count},rows:rows.map(({raw,...r})=>{const review=reviews.find(x=>x.row_index===r.row_index)||null;return {...r,review,review_stale:!!review&&review.source_hash!==r.source_hash}}),next:offset+L.page<st.row_count?offset+L.page:null,limits:L});
 }
 if(m==='GET'&&p===BASE+'/orphaned'){
  strict(q,h,['client','account','from','to','offset']);
  const client=q.get('client'),aid=q.get('account'),from=q.get('from'),to=q.get('to'),offset=parseOffset(q,h);
  h.ok(client&&client.length<=80&&uuid(aid)&&validRange(from,to),'Alege firma, contul și intervalul.');await h.checkClient(env,u,client);
  const a=await accountFor(env,u,h,client,aid);
  const rows=await h.all(env,`SELECT ${reviewMeta} FROM bank_row_exception_reviews r WHERE r.workspace_id=? AND r.client_id=? AND r.account_id=? AND r.row_date BETWEEN ? AND ?
   AND version=(SELECT MAX(version) FROM bank_row_exception_reviews z WHERE z.workspace_id=r.workspace_id AND z.client_id=r.client_id AND z.statement_id=r.statement_id AND z.row_index=r.row_index)
   AND NOT EXISTS(SELECT 1 FROM bank_statements s WHERE s.id=r.statement_id AND s.workspace_id=r.workspace_id AND s.client_id=r.client_id AND s.account=? AND s.row_count>r.row_index)
   ORDER BY row_date,statement_id,row_index LIMIT ${L.page+1} OFFSET ?`,u.workspace_id,client,aid,from,to,a.account_key,offset);
  return readReply({rows:rows.slice(0,L.page).map(r=>({...r,source_stale:true})),next:rows.length>L.page?offset+L.page:null});
 }
 if(m==='GET'&&p===BASE+'/history'){
  strict(q,h,['client','account','statement','row','offset']);
  const client=q.get('client'),aid=q.get('account'),sid=q.get('statement'),row=q.get('row'),offset=parseOffset(q,h);
  h.ok(client&&client.length<=80&&uuid(aid)&&uuid(sid)&&/^\d{1,3}$/.test(row??'')&&Number(row)<L.rows,'Selectează rândul.');await h.checkClient(env,u,client);
  const a=await accountFor(env,u,h,client,aid),st=await statement(env,u,h,client,a,sid);
  let current=null;try{if(st)current=(await rowSource(env,u,h,client,a,st,Number(row),Number(row)+1))[0]?.source_hash??null}catch(e){if(e.status!==409)throw e}
  const history=await h.all(env,`SELECT ${reviewMeta} FROM bank_row_exception_reviews WHERE workspace_id=? AND client_id=? AND account_id=? AND statement_id=? AND row_index=? ORDER BY version DESC LIMIT ${L.page+1} OFFSET ?`,u.workspace_id,client,aid,sid,Number(row),offset);
  return readReply({history:history.slice(0,L.page).map(r=>({...r,source_stale:r.source_hash!==current})),next:history.length>L.page?offset+L.page:null});
 }
 if(p!==BASE+'/reviews'||m!=='POST')throw h.err(405,'Operațiune nepermisă.');
 strict(q,h,[]);
 await h.limit(req,env,'bank-continuity-review-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096);
 h.ok(shape(b,['client','account','statement','row_index','version','source_hash','disposition','note','confirm'])&&typeof b.client==='string'&&b.client.length<=80&&uuid(b.account)&&uuid(b.statement)&&Number.isSafeInteger(b.row_index)&&b.row_index>=0&&b.row_index<L.rows&&Number.isSafeInteger(b.version)&&b.version>=0&&b.version<L.review_versions&&hash(b.source_hash)&&Object.hasOwn(BANK_ROW_DISPOSITIONS,b.disposition)&&typeof b.note==='string'&&b.note.trim().length<=300&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(b.note)&&b.confirm===true,'Confirmă revizia, observația și sursa locală.');
 const client=b.client;await h.checkClient(env,u,client);
 const a=await accountFor(env,u,h,client,b.account),st=await statement(env,u,h,client,a,b.statement);
 if(!st)throw h.err(404,'Extras inexistent în acest cont.');
 const [r]=await rowSource(env,u,h,client,a,st,b.row_index,b.row_index+1);
 if(!r)throw h.err(404,'Rând inexistent.');
 if(!exception(r)||r.source_hash!==b.source_hash)throw h.err(409,'Rândul nu mai este o excepție curentă sau sursa s-a modificat.');
 const sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id],scope=[u.workspace_id,client],id=h.uuid(),ra=rowArgs(u,client,a,st.id,b.row_index,b.row_index+1);
 const [write]=await env.DB.batch([h.sql(env,`INSERT INTO bank_row_exception_reviews(id,workspace_id,client_id,statement_id,account_id,row_index,version,source_hash,row_date,row_cents,disposition,note,reviewed_by)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${ownerGuard}
 AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?)
 AND EXISTS(SELECT 1 FROM bank_expected_accounts WHERE workspace_id=? AND client_id=? AND id=? AND account_key=? AND currency='RON' AND version=?)
 AND EXISTS(SELECT 1 FROM bank_statements s WHERE s.workspace_id=? AND s.client_id=? AND s.id=? AND s.account=? AND ${stmtJSON}=?)
 AND (SELECT raw FROM (${rowSQL}))=?
 AND COALESCE((SELECT MAX(version) FROM bank_row_exception_reviews WHERE workspace_id=? AND client_id=? AND statement_id=? AND row_index=?),0)=?
 RETURNING id,version`,id,...scope,st.id,a.id,b.row_index,b.version+1,r.source_hash,r.date,r.cents,b.disposition,b.note.trim(),u.id,...sa,...scope,...scope,a.id,a.account_key,a.version,...scope,st.id,a.account_key,st.guard_raw,...ra,r.raw,...scope,st.id,b.row_index,b.version),
 h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'bank.exception_reviewed',?,'' WHERE changes()=1 AND EXISTS(SELECT 1 FROM bank_row_exception_reviews WHERE id=? AND workspace_id=?)",h.uuid(),u.workspace_id,u.id,id,id,u.workspace_id)]);
 const saved=write.results?.[0];
 if(!saved)throw h.err(409,'Revizia, sursele sau sesiunea s-au modificat. Reîncarcă.');
 return h.json(saved,201);
}
