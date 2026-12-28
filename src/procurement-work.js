import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {summarizeInvoiceEvidence,evidenceCents,INVOICE_EVIDENCE_LIMIT,INVOICE_EVIDENCE_LINE_LIMIT} from './invoice-evidence.js';

export const PROCUREMENT_LIMITS=Object.freeze({offers:1000,commitments:1000,events:100,history:201,bill_lines:1500});
export const PROCUREMENT_CURRENCIES=Object.freeze(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
const base='/api/procurement-work',uuid=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const raw=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x);
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const fields=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>keys.includes(k))&&b.confirm===true;
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
function minor(v,digits,frac){
 const m=typeof v==='string'&&new RegExp('^(\\d{1,'+digits+'})(?:[.,](\\d{1,'+frac+'}))?$').exec(v);
 if(!m||m[0]!==v)throw Error('Cantitate sau preț nevalid.');
 return Number(m[1])*10**frac+Number((m[2]||'').padEnd(frac,'0'));
}
export const procurementQuantity=v=>minor(v,6,3);
export const procurementPrice=v=>minor(v,8,2);
export function procurementNet(quantity,price){
 const n=(BigInt(quantity)*BigInt(price)+500n)/1000n;
 if(n>999999999999n||n<0n)throw Error('Valoarea totală depășește limita.');
 return Number(n);
}
const decimal=(f,v,h)=>{try{return f(v)}catch(e){throw h.err(400,e.message)}};
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const normUnit=v=>typeof v==='string'?({buc:'buc',h87:'buc',c62:'buc',kg:'kg',kgm:'kg',l:'l',ltr:'l',m:'m',mtr:'m','m²':'m²',mtk:'m²','m³':'m³',mtq:'m³',set:'set',cutie:'cutie',bx:'cutie'})[v.trim().toLowerCase()]??null:null;
const common='id,client_id,product_id,product_name,sku,unit,supplier,reference,currency,quantity_milli,unit_price_minor,total_minor,created_at';
const totals="coalesce((SELECT sum(accepted_milli) FROM procurement_events WHERE commitment_id=c.id),0) AS accepted_milli,coalesce((SELECT sum(rejected_milli) FROM procurement_events WHERE commitment_id=c.id),0) AS rejected_milli,coalesce((SELECT sum(quantity_milli) FROM procurement_events WHERE commitment_id=c.id),0) AS billed_milli,coalesce((SELECT sum(net_minor) FROM procurement_events WHERE commitment_id=c.id),0) AS billed_net_minor,coalesce((SELECT sum(expected_net_minor) FROM procurement_events WHERE commitment_id=c.id),0) AS billed_expected_minor";
const cSelect=common.split(',').map(k=>'c.'+k).join(',')+",c.expected_on,c.offer_id,"+totals+",coalesce((SELECT id FROM procurement_events WHERE commitment_id=c.id ORDER BY ordinal DESC LIMIT 1),'') AS revision,CASE WHEN EXISTS(SELECT 1 FROM procurement_events WHERE commitment_id=c.id AND kind='cancel') THEN 'cancelled' ELSE 'open' END AS state";
const project=c=>({...c,remaining_milli:c.quantity_milli-c.accepted_milli,billed_difference_minor:c.billed_net_minor-c.billed_expected_minor});
async function commitment(env,u,h,id){
 const c=await h.first(env,'SELECT '+cSelect+' FROM procurement_commitments c WHERE c.id=? AND c.workspace_id=?',id,u.workspace_id);
 if(!c)throw h.err(404,'Angajament inexistent.');return project(c);
}
async function entries(env,u,h,id){
 return h.all(env,'SELECT e.id,e.kind,e.reference,e.reference_key,e.date,e.accepted_milli,e.rejected_milli,e.document_id,e.line_index,e.source_hash,e.number,e.description,e.quantity_milli,e.net_minor,e.expected_net_minor,e.reversal_of,e.reason,e.created_at,EXISTS(SELECT 1 FROM procurement_events r WHERE r.reversal_of=e.id) AS reversed FROM procurement_events e WHERE e.commitment_id=? AND e.workspace_id=? ORDER BY e.ordinal DESC LIMIT 202',id,u.workspace_id);
}
async function write(env,h,stmts){try{await env.DB.batch(stmts)}catch(e){if(/procurement_guard|procurement_immutable|UNIQUE constraint failed: procurement_|CHECK constraint failed/.test(String(e.message)))throw h.err(409,'Referință duplicată, cantitate insuficientă sau date modificate.');throw e}}
function summaryRow(r,d){
 const seller=d.seller||{},buyer=d.buyer||{},ls=Array.isArray(d.lines)?d.lines:[];
 return {id:r.id,name:r.name,status:r.status,duplicate_key:r.duplicate_key,number:d.number,issue_date:d.date,seller_cui:seller.cui,seller_name:seller.name,seller_country:seller.country,buyer_cui:buyer.cui,buyer_name:buyer.name,buyer_country:buyer.country,currency:d.currency,net:d.net,vat:d.vat,total:d.total,reverse:d.reverse,cash_vat:d.cashVAT,credit_note:d.creditNote,invoice_type:d.invoiceTypeCode,special_type:/Tip factură special|Ajustări la nivel de document/.test(JSON.stringify(d.flags||''))?1:0,negative_lines:ls.some(l=>Number(l?.net)<0||Number(l?.vat)<0)?1:0,line_values:ls.map(l=>({net:l?.net,vat:l?.vat}))};
}
async function billLines(env,u,h,client,period){
 const c=await h.checkClient(env,u,client);
 // Same evidence inclusion rules as invoice evidence, including duplicate
 // identity and line sums; reject whole batch when cap exceeded.
 const rows=await h.all(env,"WITH candidates AS (SELECT id,name,status,duplicate_key,data,CASE WHEN json_valid(data) THEN CASE WHEN json_type(data)='object' THEN json_extract(data,'$.date') END END AS dt,CASE WHEN json_valid(data) THEN CASE WHEN json_type(data,'$.lines')='array' THEN json_array_length(data,'$.lines') ELSE 0 END ELSE 0 END AS n FROM documents WHERE workspace_id=? AND client_id=? AND kind='invoice' AND status IN ('approved','exported')), matched AS (SELECT * FROM candidates WHERE coalesce(dt GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(dt,'+0 days')=dt,0)=0 OR substr(dt,1,7)=?), counts AS (SELECT count(*) AS matched,coalesce(sum(n),0) AS lines,coalesce(sum(length(data)),0) AS bytes FROM matched) SELECT counts.*,m.id,m.name,m.status,m.duplicate_key,m.data FROM counts LEFT JOIN matched m ON counts.matched<=? AND counts.lines<=? AND counts.bytes<=4000000",u.workspace_id,client,period,INVOICE_EVIDENCE_LIMIT,INVOICE_EVIDENCE_LINE_LIMIT);
 const counts=rows[0];if(counts.matched>INVOICE_EVIDENCE_LIMIT||counts.lines>INVOICE_EVIDENCE_LINE_LIMIT||counts.bytes>4000000)return {over_limit:true,lines:[]};
 const originals=new Map(),adapted=[];
 for(const r of rows.filter(x=>x.id)){let d;try{d=JSON.parse(r.data)}catch{}if(!d||typeof d!=='object'||Array.isArray(d))d={};originals.set(r.id,{r,d});adapted.push(summaryRow(r,d));}
 const {included}=summarizeInvoiceEvidence(adapted,c.cui),lines=[];
 for(const invoice of included.filter(x=>x.direction==='purchase')){
  const {r,d}=originals.get(invoice.id),source_hash=await hash(r.data);
  d.lines.forEach((l,line_index)=>{
   if(!raw(l?.description,240))return;
   let qty;try{qty=procurementQuantity(String(l.quantity))}catch{return}
   const net=evidenceCents(l.net),unit=normUnit(l.unit);
   if(!qty||net===null||!unit)return;
   lines.push({document_id:r.id,line_index,source_hash,number:invoice.number,date:invoice.date,supplier:invoice.party,supplier_id:invoice.party_id,currency:invoice.currency,description:l.description,unit,quantity_milli:qty,net_minor:net,raw_data:r.data});
  });
 }
 return lines.length>1500?{over_limit:true,lines:[]}:{over_limit:false,lines};
}
export async function handleProcurementWork(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()],today=accountingDay();
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(p===base&&m==='GET'){
  const client=q.get('client');h.ok(keys.length===1&&uuid(client),'Alege firma.');await h.checkClient(env,u,client);
  const products=await h.all(env,'SELECT id,name,sku,unit FROM stock_products WHERE workspace_id=? AND client_id=? ORDER BY sku_key LIMIT 101',u.workspace_id,client);
  const offers=await h.all(env,'SELECT '+common.split(',').map(k=>'o.'+k).join(',')+',valid_until,EXISTS(SELECT 1 FROM procurement_commitments c WHERE c.offer_id=o.id) AS selected FROM procurement_offers o WHERE o.workspace_id=? AND o.client_id=? ORDER BY o.created_at DESC,o.id LIMIT 1001',u.workspace_id,client);
  const commitments=await h.all(env,'SELECT '+cSelect+' FROM procurement_commitments c WHERE c.workspace_id=? AND c.client_id=? ORDER BY c.created_at DESC,c.id LIMIT 1001',u.workspace_id,client);
  if(products.length>100||offers.length>1000||commitments.length>1000)throw h.err(409,'Limita registrului a fost depășită.');
  const documents=await h.all(env,"SELECT id,name,CASE WHEN json_valid(data) THEN CASE WHEN json_type(data)='object' AND json_type(data,'$.number')='text' THEN substr(json_extract(data,'$.number'),1,160) END END AS number,CASE WHEN json_valid(data) THEN CASE WHEN json_type(data)='object' AND json_type(data,'$.date')='text' THEN substr(json_extract(data,'$.date'),1,10) END END AS document_date FROM documents WHERE workspace_id=? AND client_id=? AND status<>'rejected' ORDER BY created_at DESC,id LIMIT 101",u.workspace_id,client);
  return h.json({today,products,documents:documents.slice(0,100),documents_truncated:documents.length>100,offers:offers.map(o=>({...o,selected:!!o.selected,expired:o.valid_until<today})),commitments:commitments.map(project),limits:PROCUREMENT_LIMITS});
 }
 if(p===base+'/bill-lines'&&m==='GET'){
  const client=q.get('client'),period=q.get('period');h.ok(keys.length===2&&q.getAll('client').length===1&&q.getAll('period').length===1&&uuid(client)&&validPeriod(period),'Alege firma și luna facturii.');
  const result=await billLines(env,u,h,client,period);return h.json({today,over_limit:result.over_limit,lines:result.lines.map(({raw_data,...x})=>x)});
 }
 h.ok(keys.length===0,'Parametri nevalizi.');
 const match=p.match(/^\/api\/procurement-work\/([a-f0-9-]{36})(?:\/(receipts|matches|reverse|cancel))?$/),id=match?.[1],suffix=match?.[2];
 if(id&&!uuid(id))throw h.err(404,'Angajament inexistent.');
 if(id&&!suffix&&m==='GET'){
  const c=await commitment(env,u,h,id),events=await entries(env,u,h,id);
  const matches=events.filter(e=>e.kind==='match'),ids=[...new Set(matches.map(e=>e.document_id))];
  const current=ids.length?await h.all(env,"SELECT id,data,status FROM documents WHERE workspace_id=? AND client_id=? AND id IN (SELECT value FROM json_each(?))",u.workspace_id,c.client_id,JSON.stringify(ids)):[];
  const hashes=new Map(await Promise.all(current.filter(d=>['approved','exported'].includes(d.status)).map(async d=>[d.id,await hash(d.data)])));
  return h.json({commitment:c,receipts:events.filter(e=>e.kind==='receipt'),matches:matches.map(e=>({...e,source_changed:hashes.get(e.document_id)!==e.source_hash})),cancel:events.find(e=>e.kind==='cancel')??null});
 }
 const offer=p===base+'/offers',create=p===base+'/commitments';
 if(m!=='POST'||(!offer&&!create&&(!id||!suffix)))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'procurement-work-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,8192),newId=h.uuid(),sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 let stmt,event;
 if(offer||create){
  h.ok(fields(b,['client','product_id','supplier','reference','currency','quantity','unit_price',offer?'valid_until':'expected_on','confirm',...(offer?[]:['offer_id'])])&&uuid(b.client)&&uuid(b.product_id)&&raw(b.supplier,160)&&raw(b.reference,100)&&PROCUREMENT_CURRENCIES.includes(b.currency)&&validDueDate(offer?b.valid_until:b.expected_on)&&(!create||b.offer_id===undefined||b.offer_id===null||uuid(b.offer_id)),'Completează produsul, furnizorul, referința, moneda, cantitatea și data.');
  await h.checkClient(env,u,b.client);
  const quantity=decimal(procurementQuantity,b.quantity,h),price=decimal(procurementPrice,b.unit_price,h),total=decimal(()=>procurementNet(quantity,price),null,h);h.ok(quantity>0&&key(b.reference).length<=200,'Cantitate pozitivă și referință validă.');
  const product=await h.first(env,'SELECT id,name,sku,unit FROM stock_products WHERE id=? AND workspace_id=? AND client_id=?',b.product_id,u.workspace_id,b.client);if(!product)throw h.err(404,'Produs inexistent.');
  const offerId=b.offer_id??null;
  if(offerId){
   const o=await h.first(env,'SELECT * FROM procurement_offers WHERE id=? AND workspace_id=? AND client_id=?',offerId,u.workspace_id,b.client);
   if(!o||o.valid_until<today||o.product_id!==b.product_id||o.supplier!==b.supplier||o.currency!==b.currency||o.quantity_milli!==quantity||o.unit_price_minor!==price)throw h.err(409,'Oferta selectată nu mai corespunde termenilor confirmați.');
  }
  const cols='id,workspace_id,client_id,product_id,product_name,sku,unit,supplier,reference,reference_key,currency,quantity_milli,unit_price_minor,total_minor,'+(offer?'valid_until':'expected_on,offer_id')+',created_by';
  const args=[newId,u.workspace_id,b.client,b.product_id,product.name,product.sku,product.unit,b.supplier,b.reference,key(b.reference),b.currency,quantity,price,total,offer?b.valid_until:b.expected_on,...(offer?[]:[offerId]),u.id];
  stmt=h.sql(env,'INSERT INTO '+(offer?'procurement_offers':'procurement_commitments')+'('+cols+') SELECT '+args.map(()=>'?').join(',')+' WHERE '+session,...args,...sa);event=offer?'procurement.offer_created':'procurement.commitment_created';
 }else{
  h.ok(b.confirm===true&&(b.revision===''||uuid(b.revision)),'Confirmă operațiunea și revizia.');
  const c=await commitment(env,u,h,id);
  if(c.revision!==b.revision||c.state!=='open')throw h.err(409,'Angajamentul s-a modificat sau a fost anulat.');
  let v={kind:'cancel',reference:null,reference_key:null,date:today,accepted_milli:0,rejected_milli:0,document_id:null,line_index:null,source_hash:null,number:null,description:null,quantity_milli:0,net_minor:0,expected_net_minor:0,reversal_of:null,reason:''},guard='',guardArgs=[];
  if(suffix==='receipts'){
   h.ok(fields(b,['revision','reference','date','accepted','rejected','document_id','confirm'])&&raw(b.reference,100)&&validDueDate(b.date)&&b.date<=today&&(b.document_id===undefined||b.document_id===null||uuid(b.document_id)),'Confirmă referința, data și dovada opțională.');
   const accepted=decimal(procurementQuantity,b.accepted,h),rejected=decimal(procurementQuantity,b.rejected,h);
   h.ok(accepted+rejected>0&&key(b.reference).length<=200,'Introdu cantitatea recepționată sau respinsă.');
   if(accepted+rejected>c.remaining_milli)throw h.err(409,'Cantitatea acceptată depășește restul angajamentului.');
   Object.assign(v,{kind:'receipt',reference:b.reference,reference_key:key(b.reference),date:b.date,accepted_milli:accepted,rejected_milli:rejected,document_id:b.document_id??null});event='procurement.receipt_added';
  }else if(suffix==='matches'){
   h.ok(fields(b,['revision','document_id','line_index','source_hash','confirm'])&&uuid(b.document_id)&&Number.isInteger(b.line_index)&&b.line_index>=0&&b.line_index<200&&typeof b.source_hash==='string'&&/^[a-f0-9]{64}$/.test(b.source_hash),'Selectează explicit linia facturii și confirmă asocierea.');
   const doc=await h.first(env,"SELECT data FROM documents WHERE id=? AND workspace_id=? AND client_id=? AND kind='invoice' AND status IN ('approved','exported')",b.document_id,u.workspace_id,c.client_id);
   let d;try{d=JSON.parse(doc.data)}catch{}if(!d||!validDueDate(d.date)||d.date>today)throw h.err(409,'Factura nu este eligibilă.');
   const result=await billLines(env,u,h,c.client_id,d.date.slice(0,7));
   const l=result.lines.find(x=>x.document_id===b.document_id&&x.line_index===b.line_index&&x.source_hash===b.source_hash);
   if(!l||key(l.supplier)!==key(c.supplier)||l.currency!==c.currency||l.unit!==c.unit||l.quantity_milli>c.accepted_milli-c.billed_milli)throw h.err(409,'Linia facturii, furnizorul, moneda, unitatea sau cantitatea nu corespund recepției.');
   Object.assign(v,{kind:'match',date:l.date,document_id:l.document_id,line_index:l.line_index,source_hash:l.source_hash,number:l.number,description:l.description,quantity_milli:l.quantity_milli,net_minor:l.net_minor,expected_net_minor:decimal(()=>procurementNet(l.quantity_milli,c.unit_price_minor),null,h)});
   guard=" AND EXISTS(SELECT 1 FROM documents d WHERE d.id=? AND d.workspace_id=c.workspace_id AND d.client_id=c.client_id AND d.kind='invoice' AND d.status IN ('approved','exported') AND d.data=?)";guardArgs=[l.document_id,l.raw_data];event='procurement.bill_matched';
  }else if(suffix==='reverse'){
   h.ok(fields(b,['revision','entry_kind','entry_id','reason','confirm'])&&['receipt','match'].includes(b.entry_kind)&&uuid(b.entry_id)&&raw(b.reason,180),'Confirmă înregistrarea și motivul corecției.');
   const old=(await entries(env,u,h,id)).find(x=>x.id===b.entry_id&&x.kind===b.entry_kind&&!x.reversal_of&&!x.reversed);
   if(!old)throw h.err(409,'Înregistrarea nu poate fi corectată.');
   for(const k of Object.keys(v))if(Object.hasOwn(old,k))v[k]=old[k];
   for(const k of ['accepted_milli','rejected_milli','quantity_milli','net_minor','expected_net_minor'])v[k]=-v[k];
   Object.assign(v,{date:today,reversal_of:old.id,reason:b.reason.trim()});event='procurement.reversed';
  }else{
   h.ok(fields(b,['revision','reason','confirm'])&&raw(b.reason,180),'Confirmă motivul anulării.');v.reason=b.reason.trim();event='procurement.cancelled';
  }
  const names=Object.keys(v),args=Object.values(v);
  stmt=h.sql(env,"INSERT INTO procurement_events(id,workspace_id,client_id,commitment_id,ordinal,"+names.join(',')+",created_by) SELECT ?,c.workspace_id,c.client_id,c.id,coalesce((SELECT max(ordinal) FROM procurement_events WHERE commitment_id=c.id),0)+1,"+args.map(()=>'?').join(',')+",? FROM procurement_commitments c WHERE c.id=? AND c.workspace_id=? AND coalesce((SELECT id FROM procurement_events WHERE commitment_id=c.id ORDER BY ordinal DESC LIMIT 1),'')=? AND "+session+guard,newId,...args,u.id,id,u.workspace_id,b.revision,...sa,...guardArgs);
 }
 await write(env,h,[stmt,h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,newId)]);
 const table=offer?'procurement_offers':create?'procurement_commitments':'procurement_events';
 if(!await h.first(env,'SELECT id FROM '+table+' WHERE id=? AND workspace_id=?',newId,u.workspace_id))throw h.err(409,'Sesiunea, sursa sau revizia s-a modificat.');
 return h.json({id:newId,...(offer||create?{}:{revision:newId})},201);
}
