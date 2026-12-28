import {readBoundedJSON} from './request-limits.js';
import {validDueDate,accountingDay} from './workflow.js';
import {invoiceCents} from './invoice-tracker.js';
export const FINANCE_CURRENCIES=['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN'];
export const FINANCE_LIMITS=Object.freeze({records:100,versions:50,installments:12,forecast_lines:60,forecast_days:180,invoices:200});
const MAX=999999999999,uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const shape=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
export function financeMinor(x,signed=false){
 if(typeof x!=='string'||!(signed?/^-?\d{1,10}([.,]\d{1,2})?$/:/^\d{1,10}([.,]\d{1,2})?$/).test(x))throw Error('Sumă cu maximum 10 cifre și 2 zecimale.');
 const [w,f='']=x.replace(/^-/,'').split(/[.,]/),minor=Number(w)*100+Number(f.padEnd(2,'0'));
 return minor===0?0:x.startsWith('-')?-minor:minor;
}
const positive=x=>{const n=financeMinor(x);if(n<=0)throw Error('Suma trebuie să fie pozitivă.');return n};
export function normalizeInstallments(d,source){
 if(!shape(d,['document_id','tracking_revision','lines'])||!source?.eligible||d.document_id!==source.document_id||d.tracking_revision!==source.tracking_revision||!Array.isArray(d.lines)||d.lines.length<2||d.lines.length>12)throw Error('Alege factura urmărită curentă și 2–12 tranșe.');
 const dates=new Set(),lines=d.lines.map(l=>{
  if(!shape(l,['date','amount'])||!validDueDate(l.date)||dates.has(l.date))throw Error('Alege date calendaristice distincte pentru tranșe.');
  dates.add(l.date);return {date:l.date,amount:positive(l.amount)};
 }).sort((a,b)=>a.date.localeCompare(b.date));
 if(lines.reduce((n,l)=>n+l.amount,0)!==source.amount_cents)throw Error('Suma tranșelor trebuie să egaleze exact valoarea urmărită integrală.');
 const {document_id,tracking_revision,source_hash,direction,basis,amount_cents,currency,name,number}=source;
 return {document_id,tracking_revision,source_hash,direction,basis,amount_cents,currency,name,number,lines};
}
export function normalizeForecast(d){
 if(!shape(d,['title','currency','opening_date','end_date','opening_balance','lines','assumptions']))throw Error('Date nevalide.');
 const title=clean(d.title,120),assumptions=clean(d.assumptions,500);
 if(!title||!assumptions||!FINANCE_CURRENCIES.includes(d.currency)||!validDueDate(d.opening_date)||!validDueDate(d.end_date)||d.end_date<d.opening_date||(Date.parse(d.end_date)-Date.parse(d.opening_date))/86400000>=180||!Array.isArray(d.lines)||d.lines.length>60)throw Error('Completează scenariul, ipotezele și o perioadă de maximum 180 de zile.');
 const opening_balance=financeMinor(d.opening_balance,true),lines=d.lines.map((l,i)=>{
  const description=clean(l?.description,180);
  if(!shape(l,['date','direction','amount','description'])||!description||!validDueDate(l.date)||l.date<d.opening_date||l.date>d.end_date||!['inflow','outflow'].includes(l.direction))throw Error('Linie în afara perioadei sau nevalidă.');
  return {date:l.date,direction:l.direction,amount:positive(l.amount),description,ordinal:i+1};
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.ordinal-b.ordinal);
 let closing_balance=opening_balance;for(const l of lines){closing_balance+=l.direction==='inflow'?l.amount:-l.amount;l.projected_balance=closing_balance}
 return {title,assumptions,currency:d.currency,opening_date:d.opening_date,end_date:d.end_date,opening_balance,lines,closing_balance};
}
async function source(row,h){
 if(!row)return null;let j;try{j=JSON.parse(row.raw_data)}catch{}
 const valid=j&&typeof j==='object'&&!Array.isArray(j),hash=await h.sha(row.raw_data);
 const explicitCredit=valid&&(j.creditNote===true||j.creditNote===1||j.creditNote==='true'||j.creditNote==='1'||String(j.invoiceTypeCode??'')==='381');
 const eligible=!!(valid&&!explicitCredit&&validDueDate(j.date)&&j.date<=accountingDay()&&['approved','exported'].includes(row.document_status)&&hash===row.source_hash&&['incoming','outgoing'].includes(row.direction)&&['total','payable'].includes(row.basis)&&FINANCE_CURRENCIES.includes(row.currency)&&j.currency===row.currency&&invoiceCents(j[row.basis])===row.amount_cents&&Number.isSafeInteger(row.tracking_revision)&&row.tracking_revision>0);
 const {raw_data,...r}=row;
 const manual_paid=Number.isSafeInteger(row.manual_paid)&&row.manual_paid>=0&&row.manual_paid<=row.amount_cents?row.manual_paid:null;
 return {...r,eligible,manual_paid,number:valid&&typeof j.number==='string'?j.number.slice(0,100):''};
}
const columns=`t.document_id,t.revision AS tracking_revision,t.source_hash,t.direction,t.basis,t.amount_cents,t.currency,d.name,d.status AS document_status,d.data AS raw_data,
 COALESCE((SELECT SUM(p.amount_cents) FROM invoice_tracking_payments p WHERE p.document_id=t.document_id AND p.workspace_id=t.workspace_id AND p.client_id=t.client_id),0) AS manual_paid`;
const join='invoice_tracking t JOIN documents d ON d.id=t.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id';
const project=r=>({...r,data:JSON.parse(r.data)});
async function snapshot(env,u,h,client,mode){
 const scope=[u.workspace_id,client],records=(await h.all(env,'SELECT * FROM finance_plans WHERE workspace_id=? AND client_id=? AND mode=? ORDER BY archived_at IS NOT NULL,updated_at DESC,id LIMIT 101',...scope,mode)).map(project);
 if(records.length>100)throw h.err(409,'Limita registrului a fost depășită.');
 if(mode==='forecast')return {records,invoices:[],invoices_truncated:false,today:accountingDay(),limits:FINANCE_LIMITS};
 // Linked documents precede other candidates so historic plans always have current context.
 const rows=await h.all(env,`SELECT ${columns} FROM ${join} WHERE t.workspace_id=? AND t.client_id=? AND d.kind='invoice'
 ORDER BY EXISTS(SELECT 1 FROM finance_plans f WHERE f.workspace_id=t.workspace_id AND f.client_id=t.client_id AND f.mode='installments' AND json_extract(f.data,'$.document_id')=t.document_id) DESC,t.document_id LIMIT 201`,...scope);
 const invoices=await Promise.all(rows.slice(0,200).map(r=>source(r,h)));
 for(const r of records){
  const cur=invoices.find(x=>x.document_id===r.data.document_id);
  r.source_stale=!cur?.eligible||['tracking_revision','source_hash','direction','basis','amount_cents','currency'].some(k=>cur[k]!==r.data[k]);
  r.current=cur||null;
 }
 return {records,invoices,invoices_truncated:rows.length>200,today:accountingDay(),limits:FINANCE_LIMITS};
}
export async function handleFinancePlans(req,env,u,h){
 const url=new URL(req.url),base='/api/finance-plans',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const q=url.searchParams,keys=[...q.keys()];
 if(p===base&&m==='GET'){
  const client=q.get('client'),mode=q.get('mode');h.ok(keys.length===2&&q.getAll('client').length===1&&q.getAll('mode').length===1&&client&&client.length<=80&&['installments','forecast'].includes(mode),'Alege firma și registrul.');
  await h.checkClient(env,u,client);return h.json(await snapshot(env,u,h,client,mode));
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 const match=p.match(/^\/api\/finance-plans\/([a-f0-9-]{36})(?:\/(archive|history))?$/),id=match?.[1],suffix=match?.[2];
 if(id&&suffix==='history'&&m==='GET'){
  if(!await h.first(env,'SELECT id FROM finance_plans WHERE id=? AND workspace_id=?',id,u.workspace_id))throw h.err(404,'Fișă inexistentă.');
  const rows=await h.all(env,'SELECT version_no,revision,changed_at,reason,snapshot FROM finance_plan_versions WHERE record_id=? ORDER BY version_no DESC LIMIT 51',id);
  if(rows.length>50)throw h.err(409,'Istoric indisponibil.');return h.json({versions:rows.map(r=>({...r,snapshot:JSON.parse(r.snapshot)}))});
 }
 const create=p===base&&m==='POST',update=!!id&&!suffix&&m==='PATCH',archive=!!id&&suffix==='archive'&&m==='POST';
 if(!create&&!update&&!archive)throw h.err(405,'Operațiune nepermisă.');
 await h.limit(req,env,'finance-plans-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,24000),newId=id||h.uuid(),revision=h.uuid();
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 let current,client,mode,reason='';
 if(create){
  h.ok(shape(b,['client','mode','data','confirm'])&&b.confirm===true&&typeof b.client==='string'&&b.client.length<=80&&['installments','forecast'].includes(b.mode),'Confirmă firma și registrul.');
  client=(await h.checkClient(env,u,b.client)).id;mode=b.mode;
 }else{
  reason=clean(b?.reason,180);h.ok(shape(b,archive?['revision','reason','confirm']:['revision','reason','data','confirm'])&&b.confirm===true&&uuid(b.revision)&&reason,'Confirmă revizia și motivul.');
  current=await h.first(env,'SELECT * FROM finance_plans WHERE id=? AND workspace_id=?',id,u.workspace_id);
  if(!current)throw h.err(404,'Fișă inexistentă.');
  if(current.archived_at||current.revision!==b.revision)throw h.err(409,'Fișa s-a modificat sau este anulată.');
  client=current.client_id;mode=current.mode;await h.checkClient(env,u,client);
 }
 let data,rawSource,sourceGuard='',sourceArgs=[];
 if(!archive){
  if(mode==='installments'){
   h.ok(typeof b.data?.document_id==='string'&&b.data.document_id.length<=128,'Alege factura.');
   if(current&&JSON.parse(current.data).document_id!==b.data.document_id)throw h.err(400,'Factura nu se poate schimba într-o corecție.');
   rawSource=await h.first(env,`SELECT ${columns} FROM ${join} WHERE t.workspace_id=? AND t.client_id=? AND t.document_id=? AND d.kind='invoice'`,u.workspace_id,client,b.data.document_id);
   const src=await source(rawSource,h);
   if(!src?.eligible||src.tracking_revision!==b.data.tracking_revision)throw h.err(409,'Factura sau urmărirea s-a modificat. Selectează sursa curentă.');
   try{data=normalizeInstallments(b.data,src)}catch(e){throw h.err(400,e.message)}
   // Guard exact source bytes and revision in the mutation, not just preflight.
   sourceGuard=' AND EXISTS(SELECT 1 FROM invoice_tracking t JOIN documents d ON d.id=t.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id WHERE t.workspace_id=? AND t.client_id=? AND t.document_id=? AND t.revision=? AND t.source_hash=? AND d.kind=\'invoice\' AND d.status IN (\'approved\',\'exported\') AND d.data=?)';
   sourceArgs=[u.workspace_id,client,data.document_id,data.tracking_revision,data.source_hash,rawSource.raw_data];
  }else try{data=normalizeForecast(b.data)}catch(e){throw h.err(400,e.message)}
 }
 if(data&&JSON.stringify(data).length>16000)throw h.err(400,'Fișa depășește limita de text. Scurtează descrierile.');
 let stmt;
 if(create)stmt=h.sql(env,'INSERT INTO finance_plans(id,workspace_id,client_id,mode,data,created_by,changed_by,revision) SELECT ?,?,?,?,?,?,?,? WHERE '+session+sourceGuard,newId,u.workspace_id,client,mode,JSON.stringify(data),u.id,u.id,revision,...sa,...sourceArgs);
 else if(archive)stmt=h.sql(env,'UPDATE finance_plans SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,reason=?,changed_by=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session,reason,u.id,revision,id,u.workspace_id,b.revision,...sa);
 else stmt=h.sql(env,'UPDATE finance_plans SET data=?,updated_at=CURRENT_TIMESTAMP,reason=?,changed_by=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session+sourceGuard,JSON.stringify(data),reason,u.id,revision,id,u.workspace_id,b.revision,...sa,...sourceArgs);
 const event=(mode==='installments'?'installmentplan':'cashforecast')+'.'+(create?'created':archive?'archived':'updated');
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,newId);
 try{await env.DB.batch([stmt,audit])}catch(e){if(/finance_plan_guard|finance_plan_immutable|UNIQUE constraint failed:.*finance/.test(String(e.message)))throw h.err(409,'Plan activ duplicat, sursă nevalidă sau limită atinsă.');throw e}
 const saved=await h.first(env,'SELECT * FROM finance_plans WHERE id=? AND workspace_id=?',newId,u.workspace_id);
 if(!saved||saved.revision!==revision)throw h.err(409,'Fișa sau sesiunea s-a modificat.');
 return h.json({record:project(saved)},create?201:200);
}
