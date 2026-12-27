import {validDueDate} from './workflow.js';

const base='/api/invoice-tracker',PAGE=50,MAX=999999999999;
const paths=new Set([base,base+'/payments',base+'/reverse']);
const currencies=new Set(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
const id=(v,h)=>{h.ok(typeof v==='string'&&v.length>0&&v.length<=128,'Identificator invalid.');return v;};
const amount=(v,h)=>{h.ok(Number.isSafeInteger(v)&&v>0&&v<=MAX,'Introduceți suma exactă în bani (număr întreg pozitiv).');return v;};
const date=(v,h)=>{h.ok(validDueDate(v),'Introduceți o dată calendaristică validă.');return v;};
const reason=(v,h)=>{h.ok(typeof v==='string'&&v.trim().length>=3&&v.trim().length<=500,'Introduceți motivul corecției (3–500 caractere).');return v.trim();};
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
// Convert the original decimal representation, never float arithmetic or
// a rounding guess. Reject fractions smaller than one cent, credits, etc.
export function invoiceCents(v){
 if(typeof v!=='number'&&typeof v!=='string')return null;
 const m=String(v).trim().match(/^(\d{1,10})(?:[.,](\d{1,2}))?$/);
 if(!m)return null;
 const result=Number(m[1])*100+Number((m[2]??'').padEnd(2,'0'));
 return Number.isSafeInteger(result)&&result>0&&result<=MAX?result:null;
}
const jsonData=s=>{try{return JSON.parse(s)||{};}catch{return {};}};
const source=async d=>{const j=jsonData(d.data);return {number:typeof j.number==='string'?j.number.slice(0,100):'',date:validDueDate(j.date)?j.date:null,due:validDueDate(j.due)?j.due:null,currency:currencies.has(j.currency)?j.currency:null,total_cents:invoiceCents(j.total),payable_cents:invoiceCents(j.payable),hash:await hash(d.data)};};
const localToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const bodyJSON=async(req,h)=>{
 const reader=req.body?.getReader();if(!reader)throw h.err(400,'Date invalide.');
 let n=0,s='';const dec=new TextDecoder();
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>16000){await reader.cancel();throw h.err(413,'Cerere prea mare.');}s+=dec.decode(value,{stream:true});}s+=dec.decode();}
 finally{reader.releaseLock();}
 let b;try{b=JSON.parse(s);}catch{throw h.err(400,'Date invalide.');}
 h.ok(b&&typeof b==='object'&&!Array.isArray(b),'Date invalide.');return b;
};
const statusApproved=d=>['approved','exported'].includes(d.status);
const doc=async(env,u,h,c,d)=>{
 const r=await h.first(env,"SELECT id,client_id,name,data,status FROM documents WHERE workspace_id=? AND client_id=? AND id=? AND kind='invoice'",u.workspace_id,c,d);
 if(!r)throw h.err(404,'Factură inexistentă.');return r;
};
const tracker=async(env,u,h,c,d)=>{
 const t=await h.first(env,'SELECT * FROM invoice_tracking WHERE workspace_id=? AND client_id=? AND document_id=?',u.workspace_id,c,d);
 if(!t)throw h.err(404,'Factura nu este urmărită.');return t;
};
const guardedAudit=(env,u,h,action,target,detail='')=>h.sql(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE changes()=1',h.uuid(),u.workspace_id,u.id,action,target,detail);
const changed=r=>Number(r?.meta?.changes??r?.changes??0)===1;
async function writeBatch(env,h,stmts){
 let r;try{r=await env.DB.batch(stmts);}catch(e){
  const s=String(e?.message??e);
  if(s.includes('invoice_tracking_overpaid'))throw h.err(409,'Suma depășește soldul rămas.');
  if(s.includes('invoice_tracking_reversed')||s.includes('UNIQUE constraint failed'))throw h.err(409,'Înregistrarea există deja sau a fost stornată.');
  if(s.includes('invoice_tracking_has_payments'))throw h.err(409,'Stornați mai întâi plățile active pentru corectarea valorii, sensului sau sursei.');
  throw e;
 }
 if(!changed(r?.[0]))throw h.err(409,'Datele s-au modificat. Reîmprospătați și încercați din nou.');
}
export async function handleInvoiceTracker(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method;
 if(!paths.has(p))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');
 h.accountant(u);
 if(p===base&&m==='GET'){
  const client=url.searchParams.get('client'),after=url.searchParams.get('after'),view=url.searchParams.get('view')??'tracked';
  h.ok(['tracked','untracked'].includes(view),'Filtru invalid.');
  if(client!==null)await h.checkClient(env,u,id(client,h));
  if(after!==null)id(after,h);
  const rows=await h.all(env,`SELECT d.id AS document_id,d.name,d.status AS document_status,d.client_id,c.name AS client_name,d.data,
   t.direction,t.basis,t.amount_cents,t.currency,t.due_date,t.source_hash,t.revision,t.updated_at,
   COALESCE((SELECT SUM(p.amount_cents) FROM invoice_tracking_payments p WHERE p.workspace_id=d.workspace_id AND p.client_id=d.client_id AND p.document_id=d.id),0) AS paid_cents
   FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id
   LEFT JOIN invoice_tracking t ON t.document_id=d.id AND t.workspace_id=d.workspace_id AND t.client_id=d.client_id
   WHERE d.workspace_id=? AND d.kind='invoice' AND ${view==='tracked'?'t.document_id IS NOT NULL':"t.document_id IS NULL AND d.status IN ('approved','exported')"}
   ${client===null?'':' AND d.client_id=?'}${after===null?'':' AND d.id>?'} ORDER BY d.id LIMIT ${PAGE+1}`,
   u.workspace_id,...(client===null?[]:[client]),...(after===null?[]:[after]));
  const today=localToday(),invoices=[];
  for(const row of rows.slice(0,PAGE)){
   const {data,source_hash,...r}=row,j=await source({data}),tracked=r.revision!=null;
   const source_changed=tracked&&(source_hash!==j.hash||!['approved','exported'].includes(r.document_status));
   const remaining_cents=tracked?r.amount_cents-r.paid_cents:null;
   invoices.push({...r,source:{number:j.number,date:j.date,due:j.due,currency:j.currency,total_cents:j.total_cents,payable_cents:j.payable_cents},source_changed,remaining_cents,overdue:tracked&&!source_changed&&remaining_cents>0&&r.due_date<today});
  }
  return h.json({invoices,next:rows.length>PAGE?invoices.at(-1).document_id:null,today});
 }
 if(p===base+'/payments'&&m==='GET'){
  const client=(await h.checkClient(env,u,id(url.searchParams.get('client'),h))).id;
  const document=id(url.searchParams.get('document'),h),after=url.searchParams.get('after');
  if(after!==null)id(after,h);await tracker(env,u,h,client,document);
  const rows=await h.all(env,`SELECT p.id,p.amount_cents,p.currency,p.paid_on,p.reversed_payment_id,p.reason,p.created_at,
   EXISTS(SELECT 1 FROM invoice_tracking_payments r WHERE r.reversed_payment_id=p.id AND r.workspace_id=p.workspace_id AND r.client_id=p.client_id AND r.document_id=p.document_id) AS reversed
   FROM invoice_tracking_payments p WHERE p.workspace_id=? AND p.client_id=? AND p.document_id=?${after===null?'':' AND p.id>?'}
   ORDER BY p.id LIMIT ${PAGE+1}`,u.workspace_id,client,document,...(after===null?[]:[after]));
  const payments=rows.slice(0,PAGE);return h.json({payments,next:rows.length>PAGE?payments.at(-1).id:null});
 }
 if(m!=='POST')return h.json({error:'Metodă nepermisă.'},405);
 await h.limit(req,env,'invoice-tracking');
 const b=await bodyJSON(req,h);h.ok(b.confirm===true,'Confirmă operațiunea de urmărire.');const client=(await h.checkClient(env,u,id(b.client_id,h))).id,document=id(b.document_id,h);
 if(p===base){
  const d=await doc(env,u,h,client,document),j=await source(d);
  if(!statusApproved(d))throw h.err(409,'Factura trebuie aprobată sau exportată.');
  h.ok(['incoming','outgoing'].includes(b.direction),'Confirmați sensul: de încasat sau de plătit.');
  h.ok(['total','payable'].includes(b.basis),'Alegeți suma confirmată din factură.');
  const cents=amount(b.amount_cents,h),due=date(b.due_date,h);
  h.ok(j.currency&&b.currency===j.currency&&cents===(b.basis==='total'?j.total_cents:j.payable_cents),'Suma și moneda trebuie să corespundă exact facturii aprobate.');
  if(b.revision==null){
   await writeBatch(env,h,[
    h.sql(env,`INSERT INTO invoice_tracking(document_id,workspace_id,client_id,direction,basis,amount_cents,currency,due_date,source_hash,changed_by)
    SELECT d.id,d.workspace_id,d.client_id,?,?,?,?,?,?,? FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=?
     AND d.kind='invoice' AND d.status IN ('approved','exported') AND d.data=?`,b.direction,b.basis,cents,j.currency,due,j.hash,u.id,u.workspace_id,client,document,d.data),
    guardedAudit(env,u,h,'invoice_tracking.created',document,JSON.stringify({direction:b.direction,basis:b.basis,amount_cents:cents,currency:j.currency,due_date:due,revision:1}))
   ]);
   return h.json({document_id:document,revision:1},201);
  }
  h.ok(Number.isSafeInteger(b.revision)&&b.revision>=1,'Revizie invalidă.');
  const correction=reason(b.reason,h),old=await tracker(env,u,h,client,document);
  if(old.revision!==b.revision)throw h.err(409,'Revizie depășită.');
  const detail=JSON.stringify({reason:correction,previous:{direction:old.direction,basis:old.basis,amount_cents:old.amount_cents,currency:old.currency,due_date:old.due_date,revision:old.revision},next:{direction:b.direction,basis:b.basis,amount_cents:cents,currency:j.currency,due_date:due,revision:b.revision+1}});
  await writeBatch(env,h,[
   h.sql(env,`UPDATE invoice_tracking SET direction=?,basis=?,amount_cents=?,currency=?,due_date=?,source_hash=?,changed_by=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP
    WHERE workspace_id=? AND client_id=? AND document_id=? AND revision=? AND EXISTS(SELECT 1 FROM documents d
    WHERE d.workspace_id=invoice_tracking.workspace_id AND d.client_id=invoice_tracking.client_id AND d.id=invoice_tracking.document_id AND d.status IN ('approved','exported') AND d.kind='invoice' AND d.data=?)`,
    b.direction,b.basis,cents,j.currency,due,j.hash,u.id,u.workspace_id,client,document,b.revision,d.data),
   guardedAudit(env,u,h,'invoice_tracking.corrected',document,detail)
  ]);
  return h.json({document_id:document,revision:b.revision+1});
 }
 const t=await tracker(env,u,h,client,document);
 if(p===base+'/payments'){
  const d=await doc(env,u,h,client,document),j=await source(d);
  if(!statusApproved(d)||j.hash!==t.source_hash)throw h.err(409,'Factura sursă s-a modificat. Confirmați din nou urmărirea.');
  const cents=amount(b.amount_cents,h),paid=date(b.paid_on,h),pid=id(b.payment_id,h);
  // Caller-supplied unique payment ID is mandatory for safe retries.
  h.ok(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(pid),'Identificator unic al plății invalid.');
  h.ok(paid<=localToday(),'Data plății nu poate fi în viitor.');
  h.ok(b.currency===t.currency,'Moneda plății trebuie să corespundă facturii.');
  const old=await h.first(env,'SELECT id,amount_cents,currency,paid_on FROM invoice_tracking_payments WHERE workspace_id=? AND client_id=? AND document_id=? AND id=? AND amount_cents>0',u.workspace_id,client,document,pid);
  if(old){if(old.amount_cents===cents&&old.currency===b.currency&&old.paid_on===paid)return h.json({id:pid,duplicate:true});throw h.err(409,'Identificatorul plății a fost utilizat deja.');}
  await writeBatch(env,h,[
   h.sql(env,`INSERT INTO invoice_tracking_payments(id,document_id,workspace_id,client_id,amount_cents,currency,paid_on,recorded_by)
    SELECT ?,t.document_id,t.workspace_id,t.client_id,?,?,?,? FROM invoice_tracking t
    JOIN documents d ON d.id=t.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id
    WHERE t.workspace_id=? AND t.client_id=? AND t.document_id=? AND t.revision=? AND d.status IN ('approved','exported') AND d.data=?`,
    pid,cents,t.currency,paid,u.id,u.workspace_id,client,document,t.revision,d.data),
   guardedAudit(env,u,h,'invoice_tracking.payment_recorded',pid)
  ]);
  return h.json({id:pid},201);
 }
 const payment=id(b.payment_id,h),why=reason(b.reason,h),rid=h.uuid();
 const old=await h.first(env,'SELECT * FROM invoice_tracking_payments WHERE id=? AND workspace_id=? AND client_id=? AND document_id=? AND amount_cents>0',payment,u.workspace_id,client,document);
 if(!old)throw h.err(404,'Plată inexistentă.');
 await writeBatch(env,h,[
  h.sql(env,`INSERT INTO invoice_tracking_payments(id,document_id,workspace_id,client_id,amount_cents,currency,paid_on,reversed_payment_id,reason,recorded_by)
   SELECT ?,document_id,workspace_id,client_id,-amount_cents,currency,paid_on,id,?,? FROM invoice_tracking_payments
   WHERE id=? AND workspace_id=? AND client_id=? AND document_id=? AND amount_cents>0`,rid,why,u.id,payment,u.workspace_id,client,document),
  guardedAudit(env,u,h,'invoice_tracking.payment_reversed',rid)
 ]);
 return h.json({id:rid},201);
}
