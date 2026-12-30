import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
export const FEE_CURRENCIES=Object.freeze(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','HUF','DKK','BGN']);
export const FEE_LIMITS=Object.freeze({page:25,charges:1000,events:100,receipts:49,renewalVersions:50});
const base='/api/practice-fees-renewals',L=FEE_LIMITS;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x),clean=(x,n)=>typeof x==='string'&&x.trim()&&x.length<=n&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const fields=(b,allow)=>b&&b.confirm===true&&Object.keys(b).every(k=>allow.includes(k)||k==='confirm');
const validClient=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
export function feeMinor(x){if(typeof x!=='string'||!/^\d{1,8}(?:[.,]\d{1,2})?$/.test(x))throw Error('Sumă exactă cu maximum 8 cifre întregi și două zecimale.');const [a,b='']=x.split(/[.,]/),v=Number(a)*100+Number(b.padEnd(2,'0'));if(!Number.isSafeInteger(v)||v<=0)throw Error('Suma declarată trebuie să fie pozitivă.');return v}
const projectionSQL=`SELECT f.id,f.client_id,f.period,f.label,f.reference,f.currency,f.amount_minor,f.charged_on,f.due_on,f.created_at,
 coalesce((SELECT e.id FROM practice_fee_events e WHERE e.fee_id=f.id ORDER BY e.ordinal DESC LIMIT 1),f.id) AS revision,
 (SELECT count(*) FROM practice_fee_events e WHERE e.fee_id=f.id) AS event_count,
 EXISTS(SELECT 1 FROM practice_fee_events e WHERE e.fee_id=f.id AND e.kind='void') AS voided,
 coalesce((SELECT sum(e.amount_minor) FROM practice_fee_events e WHERE e.fee_id=f.id AND e.kind='receipt' AND NOT EXISTS(SELECT 1 FROM practice_fee_events r WHERE r.reversal_of=e.id)),0) AS received_minor
 FROM practice_fee_charges f`;
const projection=(r,today)=>{
 if(!FEE_CURRENCIES.includes(r.currency)||!Number.isSafeInteger(r.amount_minor)||!Number.isSafeInteger(r.received_minor)||r.amount_minor<1||r.received_minor<0||r.received_minor>r.amount_minor||r.voided&&r.received_minor!==0)throw Error('Evidență de onorariu nevalidă.');
 const remaining_minor=r.voided?0:r.amount_minor-r.received_minor;
 return {...r,voided:!!r.voided,remaining_minor,state:r.voided?'void':remaining_minor===0?'collected':r.due_on<today?'overdue':r.received_minor?'partial':'open'};
};
export function feeTotals(rows){
 const map=new Map();
 for(const r of rows){if(r.voided)continue;const t=map.get(r.currency)||{currency:r.currency,charged_minor:0,received_minor:0,remaining_minor:0};t.charged_minor+=r.amount_minor;t.received_minor+=r.received_minor;t.remaining_minor+=r.remaining_minor;if(![t.charged_minor,t.received_minor,t.remaining_minor].every(Number.isSafeInteger))throw Error('Total prea mare.');map.set(r.currency,t)}
 return [...map.values()].sort((a,b)=>a.currency.localeCompare(b.currency));
}
const contractCols='c.id,c.title,c.counterparty,c.reference,c.start_date,c.end_date,c.next_date,c.cadence,c.revision,c.archived_at';
const contractSource=r=>({id:r.id,title:r.title,counterparty:r.counterparty,reference:r.reference,start_date:r.start_date,end_date:r.end_date,next_date:r.next_date,cadence:r.cadence,revision:r.revision});
const renewalStatus=(r,today)=>r.renewal_id?(r.source_revision!==r.revision||r.archived_at?'stale':r.decision==='review'&&r.renewal_date<today?'overdue':r.decision):'unset';
const renewalCols='r.id AS renewal_id,r.source_revision,r.source_snapshot,r.renewal_date,r.decision,r.reason,r.revision AS renewal_revision,r.version_no,r.changed_at';
async function guardedWrite(env,u,h,stmt,event,target,table,checkId,revision=null,status=201,link=null){
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,target);
 try{await env.DB.batch([stmt,...(link?[link]:[]),audit])}catch(e){if(/practice_fee_guard|practice_fee_limit|practice_renewal_guard|UNIQUE constraint failed: practice_|CHECK constraint failed/.test(String(e.message)))throw h.err(409,'Referința, soldul, sursa, revizia sau limita s-a schimbat. Reîncarcă.');throw e}
 const row=await h.first(env,'SELECT id'+(revision?',revision':'')+' FROM '+table+' WHERE id=? AND workspace_id=?',checkId,u.workspace_id);
 if(!row||revision&&row.revision!==revision)throw h.err(409,'Sesiunea, sursa sau revizia s-a schimbat. Reîncarcă.');
 return h.json({id:checkId,revision:revision||checkId},status);
}
export async function handlePracticeFeesRenewals(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()],today=accountingDay();
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const ws=u.workspace_id,token=h.tokenFrom(req);if(typeof token!=='string'||!token)throw h.err(401,'Autentificare necesară.');
 const sh=await h.sha(token),sa=()=>[sh,u.id,h.now(),ws],isOwner=()=>h.first(env,'SELECT 1 AS ok WHERE '+session,...sa());
 if(!await isOwner())throw h.err(403,'Doar titularul cabinetului.');
 const only=(...allowed)=>keys.every(k=>allowed.includes(k)&&q.getAll(k).length===1);
 const scope=async client=>{h.ok(validClient(client),'Alege firma.');await h.checkClient(env,u,client)};
 const readFee=async id=>{const r=await h.first(env,projectionSQL+' WHERE f.workspace_id=? AND f.id=?',ws,id);if(!r)throw h.err(404,'Onorariu inexistent.');return projection(r,today)};
 if(p===base&&m==='GET'){
  const mode=q.get('mode'),client=q.get('client'),period=q.get('period'),after=q.get('after')||'';
  h.ok(['fees','renewals'].includes(mode)&&(!after||uuid(after))&&only('mode','client','after','work',...(mode==='fees'?['period']:[]))&&(mode!=='fees'||validPeriod(period)),'Alege firma, luna și modul.');await scope(client);
  if(mode==='fees'){
   // One bounded full monthly selection, not a sum of visible page rows.
   const list=await h.all(env,projectionSQL+' WHERE f.workspace_id=? AND f.client_id=? AND f.period=? ORDER BY f.id LIMIT 1001',ws,client,period);
   if(list.length>L.charges)throw h.err(409,'Limita onorariilor a fost depășită; totaluri indisponibile.');
   const rows=list.map(r=>projection(r,today)),eligible=rows.filter(r=>r.id>after),page=eligible.slice(0,L.page);
   const work={};
   if(q.get('work')==='1'){
    const links=await h.all(env,`SELECT l.* FROM practice_fee_work l JOIN practice_fee_charges f ON f.id=l.fee_id
     WHERE f.workspace_id=? AND f.client_id=? AND f.period=? AND f.id IN (SELECT value FROM json_each(?))`,
     ws,client,period,JSON.stringify(page.map(x=>x.id)));
    for(const row of page)row.link=links.find(x=>x.fee_id===row.id);
    work.contracts=await h.all(env,`SELECT id,title,reference,revision FROM commercial_contracts WHERE workspace_id=? AND client_id=? AND archived_at IS NULL
     AND (start_date IS NULL OR substr(start_date,1,7)<=?) AND (end_date IS NULL OR substr(end_date,1,7)>=?) ORDER BY title,id LIMIT 101`,ws,client,period,period);
    work.tasks=await h.all(env,`SELECT t.id,t.title,coalesce(sum(CASE WHEN s.state IN ('stopped','corrected') THEN s.effective_seconds ELSE 0 END),0) seconds
     FROM workflow_tasks t LEFT JOIN owner_task_timer_sessions s ON s.task_id=t.id AND s.workspace_id=t.workspace_id AND s.client_id=t.client_id AND s.owner_id=? AND s.task_period=t.period
     WHERE t.workspace_id=? AND t.client_id=? AND t.period=? AND t.status='done'
     GROUP BY t.id HAVING sum(CASE WHEN s.state IN ('active','needs_review') THEN 1 ELSE 0 END)=0 ORDER BY t.title,t.id LIMIT 101`,u.id,ws,client,period);
   }
   if(!await isOwner())throw h.err(403,'Sesiune expirată.');
   return h.json({...work,mode,client,period,today,rows:page,next:eligible.length>L.page?page.at(-1).id:null,totals:feeTotals(rows),limits:L});
  }
  const rows=await h.all(env,`SELECT * FROM (SELECT ${contractCols},${renewalCols} FROM commercial_contracts c LEFT JOIN practice_contract_renewals r ON r.contract_id=c.id AND r.workspace_id=c.workspace_id AND r.client_id=c.client_id
   WHERE c.workspace_id=? AND c.client_id=? AND (c.archived_at IS NULL OR r.id IS NOT NULL)
   UNION ALL SELECT r.contract_id,json_extract(r.source_snapshot,'$.title'),json_extract(r.source_snapshot,'$.counterparty'),json_extract(r.source_snapshot,'$.reference'),json_extract(r.source_snapshot,'$.start_date'),json_extract(r.source_snapshot,'$.end_date'),json_extract(r.source_snapshot,'$.next_date'),json_extract(r.source_snapshot,'$.cadence'),NULL,'missing',${renewalCols} FROM practice_contract_renewals r WHERE r.workspace_id=? AND r.client_id=? AND NOT EXISTS(SELECT 1 FROM commercial_contracts c WHERE c.id=r.contract_id AND c.workspace_id=r.workspace_id AND c.client_id=r.client_id)) WHERE id>? ORDER BY id LIMIT 26`,ws,client,ws,client,after);
  if(!await isOwner())throw h.err(403,'Sesiune expirată.');
  return h.json({mode,client,today,rows:rows.slice(0,L.page).map(r=>({...r,source_snapshot:r.source_snapshot?JSON.parse(r.source_snapshot):null,status:renewalStatus(r,today)})),next:rows.length>L.page?rows[L.page-1].id:null,limits:L});
 }
 const match=p.match(/^\/api\/practice-fees-renewals\/(fees|renewals)\/([a-f0-9-]{36})\/(receipt|reverse|void|history)$/);
 if(match&&m==='GET'&&match[3]==='history'){
  h.ok(only()&&uuid(match[2]),'Identificator nevalid.');
  const [,kind,id]=match;
  if(kind==='fees'){
   const fee=await readFee(id),events=await h.all(env,'SELECT id,ordinal,kind,amount_minor,receipt_on,reference,reversal_of,note,created_at FROM practice_fee_events WHERE workspace_id=? AND client_id=? AND fee_id=? ORDER BY ordinal LIMIT 101',ws,fee.client_id,id);
   if(events.length>L.events)throw h.err(409,'Istoric indisponibil.');if(!await isOwner())throw h.err(403,'Sesiune expirată.');return h.json({fee,events});
  }
  const renewal=await h.first(env,'SELECT id,client_id FROM practice_contract_renewals WHERE id=? AND workspace_id=?',id,ws);
  if(!renewal)throw h.err(404,'Revizuire inexistentă.');
  const versions=await h.all(env,'SELECT version_no,source_revision,source_snapshot,renewal_date,decision,reason,revision,changed_at FROM practice_renewal_versions WHERE renewal_id=? AND workspace_id=? AND client_id=? ORDER BY version_no LIMIT 51',id,ws,renewal.client_id);
  if(versions.length>L.renewalVersions)throw h.err(409,'Istoric indisponibil.');if(!await isOwner())throw h.err(403,'Sesiune expirată.');return h.json({versions:versions.map(v=>({...v,source_snapshot:JSON.parse(v.source_snapshot)}))});
 }
 h.ok(only(),'Parametri nevalizi.');
 if(m!=='POST'||![base+'/fees',base+'/renewals'].includes(p)&&!(match&&match[1]==='fees'&&uuid(match[2])&&['receipt','reverse','void'].includes(match[3])))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'practice-fees-renewals-'+ws);
 const b=await readBoundedJSON(req,h.err,4096),id=h.uuid(),amount=v=>{try{return feeMinor(v)}catch(e){throw h.err(400,e.message)}};
 if(p===base+'/fees'){
  const label=clean(b.label,160),reference=clean(b.reference,100);
  h.ok(fields(b,['client','period','label','reference','currency','amount','charged_on','due_on','work'])&&label&&reference&&validPeriod(b.period)&&FEE_CURRENCIES.includes(b.currency)&&validDueDate(b.charged_on)&&b.charged_on<=today&&validDueDate(b.due_on)&&b.due_on>=b.charged_on,'Confirmă onorariul declarat, moneda, referința și datele explicite.');await scope(b.client);
  const stmt=h.sql(env,`INSERT INTO practice_fee_charges(id,workspace_id,client_id,period,label,reference,reference_key,currency,amount_minor,charged_on,due_on,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${session} AND EXISTS(SELECT 1 FROM clients WHERE id=? AND workspace_id=?)`,id,ws,b.client,b.period,label,reference,key(reference),b.currency,amount(b.amount),b.charged_on,b.due_on,u.id,...sa(),b.client,ws);
  let link=null;
  if(Object.hasOwn(b,'work')){
   const x=b.work;
   h.ok(x&&['subscription','extra'].includes(x.basis)&&uuid(x.contract_id)&&clean(x.revision,100)&&clean(x.title,240),'Verifică datele contractului.');
   const extra=x.basis==='extra';
   if(extra)h.ok(uuid(x.task_id)&&clean(x.task_title,240)&&Number.isSafeInteger(x.seconds)&&x.seconds>=0&&clean(x.approval,160)&&x.approved===true,'Confirmă separat intervenția și referința aprobării.');
   link=h.sql(env,`INSERT INTO practice_fee_work(fee_id,contract_id,contract_revision,contract_title,basis,task_id,task_title,seconds,approval)
    SELECT ?,?,?,?,?,?,?,?,? WHERE changes()=1`,id,x.contract_id,x.revision,x.title,x.basis,extra?x.task_id:null,extra?x.task_title:null,extra?x.seconds:null,extra?x.approval.trim():null);
  }
  return guardedWrite(env,u,h,stmt,'practice.fee_declared',id,'practice_fee_charges',id,null,201,link);
 }
 if(match){
  const [,kind,feeId,action]=match,fee=await readFee(feeId),note=clean(b.note,400);
  h.ok(fields(b,['revision','note',...(action==='receipt'?['amount','receipt_on','reference']:action==='reverse'?['receipt_id']:[])])&&uuid(b.revision)&&note,'Confirmă operațiunea și nota privată.');
  if(fee.voided||fee.revision!==b.revision||fee.event_count>=L.events)throw h.err(409,'Onorariul sau revizia nu mai este disponibilă.');
  let minor=null,date=null,reference=null,refKey=null,reversal=null;
  if(action==='receipt'){
   reference=clean(b.reference,100);h.ok(reference&&validDueDate(b.receipt_on)&&b.receipt_on>=fee.charged_on&&b.receipt_on<=today,'Confirmă data și referința unică a încasării declarate.');
   minor=amount(b.amount);if(minor>fee.remaining_minor)throw h.err(409,'Încasarea depășește diferența declarată.');date=b.receipt_on;refKey=key(reference);
  }else if(action==='reverse'){h.ok(uuid(b.receipt_id),'Selectează încasarea declarată.');reversal=b.receipt_id}
  else if(fee.received_minor!==0)throw h.err(409,'Inversează explicit încasările active înainte de anulare.');
  // The DB trigger enforces CAS, no duplicate receipt/reversal, balance and ordinal atomically.
  const stmt=h.sql(env,`INSERT INTO practice_fee_events(id,workspace_id,client_id,fee_id,ordinal,previous_revision,kind,amount_minor,receipt_on,reference,reference_key,reversal_of,note,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${session}`,id,ws,fee.client_id,feeId,fee.event_count+1,fee.revision,action,minor,date,reference,refKey,reversal,note,u.id,...sa());
  return guardedWrite(env,u,h,stmt,'practice.fee_'+action,feeId,'practice_fee_events',id);
 }
 const reason=clean(b.reason,400);
 h.ok(fields(b,['client','contract_id','source_revision','renewal_date','decision','reason','revision'])&&uuid(b.contract_id)&&uuid(b.source_revision)&&(b.revision===null||uuid(b.revision))&&validDueDate(b.renewal_date)&&['review','continue','cancel'].includes(b.decision)&&reason,'Confirmă sursa, data explicită de reînnoire, decizia și motivul.');
 await scope(b.client);
 const c=await h.first(env,'SELECT '+contractCols+' FROM commercial_contracts c WHERE c.id=? AND c.workspace_id=? AND c.client_id=?',b.contract_id,ws,b.client);
 if(!c)throw h.err(404,'Contract sursă inexistent.');
 if(c.archived_at||c.revision!==b.source_revision)throw h.err(409,'Contractul sursă a fost modificat sau arhivat.');
 const snapshot=JSON.stringify(contractSource(c)),revision=h.uuid(),current=await h.first(env,'SELECT id,revision,version_no FROM practice_contract_renewals WHERE workspace_id=? AND client_id=? AND contract_id=?',ws,b.client,b.contract_id);
 if((current?.revision??null)!==b.revision||current?.version_no>=L.renewalVersions)throw h.err(409,'Decizia sau limita s-a schimbat.');
 const guard="EXISTS(SELECT 1 FROM commercial_contracts c WHERE c.id=? AND c.workspace_id=? AND c.client_id=? AND c.revision=? AND c.archived_at IS NULL)",ga=[b.contract_id,ws,b.client,b.source_revision];
 let stmt,target=current?.id||id;
 if(!current)stmt=h.sql(env,`INSERT INTO practice_contract_renewals(id,workspace_id,client_id,contract_id,source_revision,source_snapshot,renewal_date,decision,reason,revision,changed_by) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${session} AND ${guard}`,target,ws,b.client,b.contract_id,b.source_revision,snapshot,b.renewal_date,b.decision,reason,revision,u.id,...sa(),...ga);
 else stmt=h.sql(env,`UPDATE practice_contract_renewals SET source_revision=?,source_snapshot=?,renewal_date=?,decision=?,reason=?,revision=?,version_no=version_no+1,changed_by=?,changed_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND client_id=? AND revision=? AND ${session} AND ${guard}`,b.source_revision,snapshot,b.renewal_date,b.decision,reason,revision,u.id,target,ws,b.client,b.revision,...sa(),...ga);
 return guardedWrite(env,u,h,stmt,'practice.renewal_decided',target,'practice_contract_renewals',target,revision,current?200:201);
}