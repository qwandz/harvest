import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {commercialTotal,projectCommercialPlan,COMMERCIAL_PLAN_CURRENCIES} from './commercial-plans-work.js';
import {procurementQuantity} from './procurement-work.js';
import {summarizeInvoiceEvidence,evidenceCents,INVOICE_EVIDENCE_LIMIT,INVOICE_EVIDENCE_LINE_LIMIT} from './invoice-evidence.js';
import {documentDataValid} from './document-integrity.js';
import {duplicateKey} from './documents.js';
import {normalizeClientCui} from './client-import.js';
const base='/api/sales-delivery-match',PAGE=25,LIMIT=100,LINE_LIMIT=1500,SELECTION_LIMIT=25,VERSION_LIMIT=50,RAW_LIMIT=300000;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),version=v=>Number.isSafeInteger(v)&&v>=1&&v<VERSION_LIMIT;
const shape=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v)?v.trim():null;
const qOK=(q,keys)=>[...q.keys()].every(k=>keys.includes(k)&&q.getAll(k).length===1);
const periodOK=p=>validPeriod(p)&&p<=accountingDay().slice(0,7);
const qty=v=>Number.isSafeInteger(v)&&v>0&&v<=999999999;
const add=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('Limita aritmetică a fost depășită.');return n};
const normUnit=v=>typeof v==='string'?({buc:'buc',h87:'buc',c62:'buc',kg:'kg',kgm:'kg',l:'l',ltr:'l',m:'m',mtr:'m','m²':'m²',mtk:'m²','m³':'m³',mtq:'m³',set:'set',cutie:'cutie',bx:'cutie'})[v.trim().toLowerCase()]??null:null;
const lineKey=l=>JSON.stringify([l.document_id,l.line_index]);
const orderPublic=p=>({id:p.id,reference:p.reference,partner:p.partner,product_id:p.product_id,product_name:p.product_name,sku:p.sku,unit:p.unit,currency:p.currency,quantity_milli:p.quantity_milli,unit_price_minor:p.unit_price_minor,due_on:p.due_on,revision:p.revision,fulfilled_milli:p.fulfilled_milli,archived:!!p.archived});
export function salesOrderSource(plan,events){
 if(!plan||plan.mode!=='orders'||!uuid(plan.id)||!uuid(plan.product_id)||!clean(plan.partner,160)||!clean(plan.reference,100)||!clean(plan.product_name,160)||!clean(plan.sku,100)||!normUnit(plan.unit)||!COMMERCIAL_PLAN_CURRENCIES.includes(plan.currency)||!qty(plan.quantity_milli)||!Number.isSafeInteger(plan.unit_price_minor)||plan.unit_price_minor<0||plan.unit_price_minor>9999999999||!validDueDate(plan.due_on)||!Array.isArray(events)||events.length>100)throw Error('Plan de comandă neeligibil.');
 const seen=new Set(),fulfilled=new Map(),reversed=new Set();let archived=false,running=0;
 for(const e of events){
  if(!uuid(e.id)||seen.has(e.id)||e.plan_id!==plan.id||e.ordinal!==seen.size+1||archived)throw Error('Istoric de livrare nevalid.');
  seen.add(e.id);
  if(e.kind==='fulfill'){
   if(!qty(e.quantity_milli)||!validDueDate(e.observed_on)||e.observed_on>accountingDay()||!clean(e.reference,120)||e.reversal_of!=null)throw Error('Observație de livrare nevalidă.');
   fulfilled.set(e.id,e);running=add(running,e.quantity_milli);if(running>plan.quantity_milli)throw Error('Cantitate observată peste plan.');
  }else if(e.kind==='reverse'){
   if(!fulfilled.has(e.reversal_of)||reversed.has(e.reversal_of)||!clean(e.reason,180))throw Error('Anulare de observație nevalidă.');
   reversed.add(e.reversal_of);running-=fulfilled.get(e.reversal_of).quantity_milli;
  }else if(e.kind==='archive'){if(!clean(e.reason,180))throw Error('Arhivare nevalidă.');archived=true}
  else throw Error('Eveniment necunoscut.');
 }
 const projected=projectCommercialPlan(plan,events);if(projected.fulfilled_milli!==running||projected.archived!==archived)throw Error('Istoric cantitativ nevalid.');
 return {order:orderPublic(projected),fulfillments:[...fulfilled.values()].filter(e=>!reversed.has(e.id)).map(({id,quantity_milli,observed_on,reference})=>({id,quantity_milli,observed_on,reference}))};
}
// Adapt review-source fields exactly as procurement's line selection does.
// All financial inclusion/range arithmetic remains in shared evidence helpers.
function summaryRow(r,d){
 const seller=d.seller||{},buyer=d.buyer||{},ls=Array.isArray(d.lines)?d.lines:[];
 return {id:r.id,name:r.name,status:r.status,duplicate_key:r.duplicate_key,number:d.number,issue_date:d.date,seller_cui:seller.cui,seller_name:seller.name,seller_country:seller.country,buyer_cui:buyer.cui,buyer_name:buyer.name,buyer_country:buyer.country,currency:d.currency,net:d.net,vat:d.vat,total:d.total,reverse:d.reverse,cash_vat:d.cashVAT,credit_note:d.creditNote,invoice_type:d.invoiceTypeCode,special_type:/Tip factură special|Ajustări la nivel de document/.test(JSON.stringify(d.flags||''))?1:0,negative_lines:ls.some(l=>Number(l?.net)<0||Number(l?.vat)<0)?1:0,line_values:ls.map(l=>({net:l?.net,vat:l?.vat}))};
}
export async function salesInvoiceCandidates(rows,clientCui,order,period,digest){
 if(!Array.isArray(rows)||rows.length>INVOICE_EVIDENCE_LIMIT||!validPeriod(period))throw Error('Lot de facturi neeligibil.');
 const own=normalizeClientCui(clientCui);if(!own)throw Error('CUI propriu nevalid.');
 const originals=new Map(),adapted=[];
 for(const r of rows){let d;try{d=JSON.parse(r.data)}catch{}if(!d||typeof d!=='object'||Array.isArray(d))d={};originals.set(r.id,{r,d});adapted.push(summaryRow(r,d))}
 const summary=summarizeInvoiceEvidence(adapted,clientCui),lines=[];let excluded=summary.excluded.length,excluded_lines=0;
 for(const invoice of summary.included){
  if(invoice.direction!=='sale')continue;
  const {r,d}=originals.get(invoice.id);
  const canonical=duplicateKey({...d,kind:'invoice'}),buyer_cui=normalizeClientCui(d.buyer?.cui),invoice_identity=JSON.stringify(['RO:'+own,invoice.number.normalize('NFKC').toUpperCase(),invoice.date]);
  if(!uuid(r.id)||r.valid_data!==1||!hash(r.sha256)||!canonical||canonical!==r.duplicate_key||r.duplicate_sha===1||r.duplicate_identity===1||invoice.date.slice(0,7)!==period||invoice.date>accountingDay()||!buyer_cui||invoice.party_id!=='RO:'+buyer_cui||buyer_cui===own){excluded++;continue}
  const source_hash=await digest(JSON.stringify([r.id,r.status,r.sha256,r.duplicate_key,r.data])),invoice_content_hash=await digest(r.data);
  for(const [line_index,l] of d.lines.entries()){
   let quantity_milli;try{quantity_milli=procurementQuantity(String(l?.quantity))}catch{excluded_lines++;continue}
   const unit=normUnit(l?.unit),net_minor=evidenceCents(l?.net),vat_minor=evidenceCents(l?.vat);
   if(!qty(quantity_milli)||!clean(l?.description,240)||!unit||unit!==normUnit(order.unit)||invoice.currency!==order.currency||net_minor===null||vat_minor===null||!Number.isSafeInteger(net_minor+vat_minor)){excluded_lines++;continue}
   lines.push({document_id:r.id,line_index,source_hash,invoice_identity,invoice_content_hash,number:invoice.number,date:invoice.date,buyer:invoice.party,buyer_cui,party_id:invoice.party_id,currency:invoice.currency,description:l.description,unit,quantity_milli,net_minor,gross_minor:net_minor+vat_minor,used_by_order:null});
  }
 }
 if(lines.length>LINE_LIMIT)return {lines:[],withheld:true,excluded,excluded_lines};
 lines.sort((a,b)=>a.date.localeCompare(b.date)||a.document_id.localeCompare(b.document_id)||a.line_index-b.line_index);
 return {lines,withheld:false,excluded,excluded_lines};
}
export function salesMatchSnapshot(source,input){
 const order=source.order,partner_cui=normalizeClientCui(input.partner_cui),partner_reference=clean(input.partner_reference,180);
 if(!order||order.archived||!partner_cui||!partner_reference||!Array.isArray(input.fulfillment_ids)||input.fulfillment_ids.length<1||input.fulfillment_ids.length>SELECTION_LIMIT||!input.fulfillment_ids.every(uuid)||new Set(input.fulfillment_ids).size!==input.fulfillment_ids.length||!Array.isArray(input.lines)||input.lines.length<1||input.lines.length>SELECTION_LIMIT)throw Error('Alege comanda, referința CUI și 1–25 observații și linii de factură.');
 const eventMap=new Map(source.fulfillments.map(e=>[e.id,e])),fulfillments=input.fulfillment_ids.map(id=>eventMap.get(id));
 if(fulfillments.some(e=>!e))throw Error('O observație de livrare selectată nu mai este activă.');
 const candidates=new Map(source.lines.map(l=>[lineKey(l),l])),seen=new Set(),lines=[];
 for(const selected of input.lines){
  if(!shape(selected,['document_id','line_index','source_hash','product_id'])||!uuid(selected.document_id)||!Number.isSafeInteger(selected.line_index)||selected.line_index<0||selected.line_index>199||!hash(selected.source_hash)||selected.product_id!==order.product_id||seen.has(lineKey(selected)))throw Error('Confirmă explicit fiecare linie distinctă pentru articolul comenzii.');
  seen.add(lineKey(selected));
  const l=candidates.get(lineKey(selected));
  if(!l||l.contribution_conflict||l.source_hash!==selected.source_hash||l.buyer_cui!==partner_cui||l.currency!==order.currency||l.unit!==normUnit(order.unit)||l.used_by_order&&l.used_by_order!==order.id)throw Error('Linie indisponibilă, deja asociată, altă monedă/unitate sau CUI neconcordant.');
  const {used_by_order,...line}=l;lines.push({...line,product_id:order.product_id});
 }
 const price_basis=input.price_basis,price_reference=clean(input.price_reference,180);
 if(!['unknown','net','gross'].includes(price_basis)||price_basis==='unknown'&&input.price_reference!==null&&input.price_reference!==''&&input.price_reference!==undefined||price_basis!=='unknown'&&(!price_reference||price_reference===partner_reference))throw Error('Alege baza comparabilă explicit sau necunoscută, cu referință distinctă dacă este declarată.');
 const fulfilled_milli=fulfillments.reduce((n,e)=>add(n,e.quantity_milli),0),invoiced_milli=lines.reduce((n,l)=>add(n,l.quantity_milli),0),quantity_difference_milli=invoiced_milli-fulfilled_milli;
 const expected_minor=price_basis==='unknown'?null:lines.reduce((n,l)=>add(n,commercialTotal(l.quantity_milli,order.unit_price_minor)),0),observed_minor=price_basis==='unknown'?null:lines.reduce((n,l)=>add(n,price_basis==='net'?l.net_minor:l.gross_minor),0),monetary_difference_minor=expected_minor===null?null:observed_minor-expected_minor;
 const comparison=quantity_difference_milli!==0||monetary_difference_minor!==null&&monetary_difference_minor!==0?'mismatch':monetary_difference_minor===null?'incomplete':'matched';
 return {order,fulfillments,lines,partner_cui,partner_reference,price_basis,price_reference:price_basis==='unknown'?null:price_reference,fulfilled_milli,invoiced_milli,quantity_difference_milli,expected_minor,observed_minor,monetary_difference_minor,comparison,basis:'private_explicit_links_only'};
}
const orderSQL="(SELECT json_object('id',id,'mode',mode,'partner',partner,'partner_key',partner_key,'reference',reference,'product_id',product_id,'product_name',product_name,'sku',sku,'unit',unit,'currency',currency,'unit_price_minor',unit_price_minor,'quantity_milli',quantity_milli,'due_on',due_on,'estimate_id',estimate_id,'estimate_revision',estimate_revision,'estimate_title',estimate_title) FROM commercial_work_plans WHERE workspace_id=? AND client_id=? AND id=? AND mode='orders')";
const eventsSQL="(SELECT json_group_array(json_object('id',e.id,'plan_id',e.plan_id,'ordinal',e.ordinal,'kind',e.kind,'quantity_milli',e.quantity_milli,'observed_on',e.observed_on,'reference',e.reference,'reversal_of',e.reversal_of,'reason',e.reason,'created_at',e.created_at)) FROM (SELECT e.* FROM commercial_work_events e JOIN commercial_work_plans p ON p.id=e.plan_id WHERE p.workspace_id=? AND p.client_id=? AND p.id=? AND p.mode='orders' ORDER BY e.ordinal LIMIT 101) e)";
const dateExpr="CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'$.date')='text' AND length(json_extract(d.data,'$.date'))=10 THEN json_extract(d.data,'$.date') END END";
const validDate="issue_date IS NOT NULL AND issue_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(issue_date,'+0 days')=issue_date";
const linesExpr="CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'$.lines')='array' THEN json_array_length(d.data,'$.lines') ELSE 0 END ELSE 0 END";
const invoicesSQL=`(WITH scoped AS(SELECT d.id,substr(d.name,1,240) AS name,d.status,d.sha256,d.duplicate_key,d.data,${dateExpr} AS issue_date,${linesExpr} AS line_count,${documentDataValid('d')} AS valid_data,EXISTS(SELECT 1 FROM documents x WHERE x.client_id=d.client_id AND x.sha256=d.sha256 AND x.workspace_id=d.workspace_id AND x.kind='invoice' AND x.id<>d.id) AS duplicate_sha,EXISTS(SELECT 1 FROM documents x WHERE x.client_id=d.client_id AND x.duplicate_key=d.duplicate_key AND x.workspace_id=d.workspace_id AND x.kind='invoice' AND x.id<>d.id) AS duplicate_identity FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND d.status IN ('approved','exported')), matched AS(SELECT * FROM scoped WHERE coalesce((${validDate}),0)=0 OR substr(issue_date,1,7)=?), counts AS(SELECT count(*) AS n,coalesce(sum(line_count),0) AS lines,coalesce(sum(length(CAST(data AS BLOB))),0) AS bytes FROM matched) SELECT CASE WHEN n<=${INVOICE_EVIDENCE_LIMIT} AND lines<=${INVOICE_EVIDENCE_LINE_LIMIT} AND bytes<=${RAW_LIMIT} THEN (SELECT json_group_array(json_object('id',id,'name',name,'status',status,'sha256',sha256,'duplicate_key',duplicate_key,'data',data,'valid_data',valid_data,'duplicate_sha',duplicate_sha,'duplicate_identity',duplicate_identity)) FROM (SELECT * FROM matched ORDER BY id LIMIT ${INVOICE_EVIDENCE_LIMIT+1})) END FROM counts)`;
async function sourceRaw(env,h,s,orderId,period,clientCui){
 const raw=await h.first(env,'SELECT '+orderSQL+' AS order_json,'+eventsSQL+' AS events_json,'+invoicesSQL+' AS invoices_json',...s,orderId,...s,orderId,...s,period);
 if(!raw?.order_json)return {raw,source_hash:null,missing:true};
 if(!raw?.invoices_json||new TextEncoder().encode(raw.invoices_json).length>650000)return {raw,source_hash:null,withheld:true};
 return {raw,source_hash:await h.sha(JSON.stringify([clientCui,period,raw.order_json,raw.events_json,raw.invoices_json]))};
}
async function loadSource(env,h,s,orderId,period,c){
 const data=await sourceRaw(env,h,s,orderId,period,c.cui);
 if(data.missing)throw h.err(404,'Comandă inexistentă.');
 let plan;try{plan=salesOrderSource(JSON.parse(data.raw.order_json),JSON.parse(data.raw.events_json))}catch(e){throw h.err(409,e.message)}
 if(data.withheld||plan.order.archived)return {...plan,raw:data.raw,source_hash:null,withheld:true,lines:[],excluded:0,excluded_lines:0};
 let invoices;try{invoices=await salesInvoiceCandidates(JSON.parse(data.raw.invoices_json),c.cui,plan.order,period,h.sha)}catch(e){throw h.err(409,e.message)}
 if(invoices.withheld)return {...plan,...invoices,raw:data.raw,source_hash:null};
 if(invoices.lines.length){
  const refs=JSON.stringify(invoices.lines.map(l=>({document_id:l.document_id,line_index:l.line_index,invoice_identity:l.invoice_identity,invoice_content_hash:l.invoice_content_hash})));
  const claims=await h.all(env,"SELECT json_extract(j.value,'$.document_id') AS document_id,json_extract(j.value,'$.line_index') AS line_index,c.order_id FROM json_each(?) j JOIN sales_delivery_line_claims c ON c.workspace_id=? AND c.client_id=? AND ((c.line_index=json_extract(j.value,'$.line_index') AND (c.document_id=json_extract(j.value,'$.document_id') OR c.invoice_identity=json_extract(j.value,'$.invoice_identity'))) OR (c.invoice_identity=json_extract(j.value,'$.invoice_identity') AND c.invoice_content_hash<>json_extract(j.value,'$.invoice_content_hash'))) LIMIT 3001",refs,...s);
  if(claims.length>3000)throw h.err(409,'Limita referințelor deja asociate a fost depășită.');
  const byKey=new Map();for(const claim of claims){const k=lineKey(claim);if(!byKey.has(k)||claim.order_id!==orderId)byKey.set(k,claim.order_id)}
  for(const l of invoices.lines)l.used_by_order=byKey.get(lineKey(l))??null;
  // Contribution evidence has its own immutable claims; a later delivery
  // link may coexist only for unchanged invoice content and identical product.
  const conflicts=await h.all(env,"SELECT DISTINCT json_extract(j.value,'$.document_id') AS document_id,json_extract(j.value,'$.line_index') AS line_index FROM json_each(?) j JOIN product_contribution_line_claims c ON c.workspace_id=? AND c.client_id=? AND (c.document_id=json_extract(j.value,'$.document_id') OR c.invoice_identity=json_extract(j.value,'$.invoice_identity')) JOIN product_contribution_reviews r ON r.id=c.record_id AND r.workspace_id=c.workspace_id AND r.client_id=c.client_id WHERE c.invoice_content_hash<>json_extract(j.value,'$.invoice_content_hash') OR (c.line_index=json_extract(j.value,'$.line_index') AND r.product_id<>?) LIMIT 1501",refs,...s,plan.order.product_id);
  if(conflicts.length>LINE_LIMIT)throw h.err(409,'Limita referințelor de contribuție a fost depășită.');
  const blocked=new Set(conflicts.map(lineKey));for(const l of invoices.lines)l.contribution_conflict=blocked.has(lineKey(l));
  invoices.contribution_conflicts=blocked.size;
 }
 return {...plan,...invoices,raw:data.raw,source_hash:data.source_hash};
}
const guard='('+orderSQL+'=? AND '+eventsSQL+'=? AND '+invoicesSQL+'=?)';
const guardArgs=(s,id,period,live)=>[...s,id,live.raw.order_json,...s,id,live.raw.events_json,...s,period,live.raw.invoices_json];
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const clientGuard='EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=? AND cui=?)';
const claimGuard="NOT EXISTS(SELECT 1 FROM json_each(?) j JOIN sales_delivery_line_claims c ON c.workspace_id=? AND c.client_id=? AND ((c.line_index=json_extract(j.value,'$.line_index') AND (c.document_id=json_extract(j.value,'$.document_id') OR c.invoice_identity=json_extract(j.value,'$.invoice_identity'))) OR (c.invoice_identity=json_extract(j.value,'$.invoice_identity') AND c.invoice_content_hash<>json_extract(j.value,'$.invoice_content_hash'))) WHERE c.order_id<>?)";
const claimArgs=(s,id,lines)=>[JSON.stringify(lines.map(({document_id,line_index,invoice_identity,invoice_content_hash})=>({document_id,line_index,invoice_identity,invoice_content_hash}))),...s,id];
const authArgs=async(req,u,h)=>[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
async function assertOwner(req,env,u,h){if(!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...await authArgs(req,u,h)))throw h.err(403,'Sesiunea proprietarului nu mai este activă.')}
const stored=(env,h,s,id)=>h.first(env,'SELECT * FROM sales_delivery_matches WHERE workspace_id=? AND client_id=? AND id=?',...s,id);
const project=r=>({...r,snapshot:JSON.parse(r.snapshot)});
async function staleRow(env,h,s,row,c){
 const live=await sourceRaw(env,h,s,row.order_id,row.period,c.cui);return {...project(row),stale:!live.source_hash||live.source_hash!==row.source_hash};
}
const orderListSQL="SELECT p.id,p.reference,p.partner,p.product_id,p.product_name,p.sku,p.unit,p.currency,p.quantity_milli,p.unit_price_minor,p.due_on,coalesce((SELECT e.id FROM commercial_work_events e WHERE e.plan_id=p.id ORDER BY e.ordinal DESC LIMIT 1),p.id) AS revision,EXISTS(SELECT 1 FROM commercial_work_events e WHERE e.plan_id=p.id AND e.kind='archive') AS archived,coalesce((SELECT sum(e.quantity_milli) FROM commercial_work_events e WHERE e.plan_id=p.id AND e.kind='fulfill' AND NOT EXISTS(SELECT 1 FROM commercial_work_events r WHERE r.reversal_of=e.id)),0) AS fulfilled_milli FROM commercial_work_plans p WHERE p.workspace_id=? AND p.client_id=? AND p.mode='orders' ORDER BY p.created_at DESC,p.id LIMIT 101";
export async function handleSalesDeliveryMatch(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const match=p.match(/^\/api\/sales-delivery-match\/([a-f0-9-]{36})\/(history|review)$/),id=match?.[1],suffix=match?.[2],preview=p===base+'/preview';
 if(p!==base&&!preview&&!uuid(id))throw h.err(404,'Fișă inexistentă.');
 await assertOwner(req,env,u,h);
 const reply=async(v,status=200)=>{await assertOwner(req,env,u,h);return h.json(v,status)};
 if(m==='GET'){
  const client=q.get('client');h.ok(uuid(client),'Alege firma.');const c=await h.checkClient(env,u,client),s=[u.workspace_id,client];
  if(preview){const order=q.get('order'),period=q.get('period');h.ok(qOK(q,['client','order','period'])&&uuid(order)&&periodOK(period),'Alege comanda și luna facturii.');const {raw,...live}=await loadSource(env,h,s,order,period,c);return reply(live)}
  if(suffix==='history'){
   h.ok(qOK(q,['client']),'Filtru nevalid.');const row=await stored(env,h,s,id);if(!row)throw h.err(404,'Fișă inexistentă.');
   const versions=await h.all(env,'SELECT v.* FROM sales_delivery_versions v JOIN sales_delivery_matches r ON r.id=v.record_id WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY v.version DESC LIMIT 51',...s,id);
   if(versions.length>VERSION_LIMIT)throw h.err(409,'Istoric indisponibil.');
   return reply({row:await staleRow(env,h,s,row,c),versions:versions.map(project)});
  }
  if(id)throw h.err(405,'Metodă nepermisă.');
  const pageText=q.get('page')??'0',page=Number(pageText);h.ok(qOK(q,['client','page'])&&/^\d{1,2}$/.test(pageText)&&page<4,'Alege pagina validă.');
  const orders=await h.all(env,orderListSQL,...s),records=await h.all(env,'SELECT * FROM sales_delivery_matches WHERE workspace_id=? AND client_id=? ORDER BY created_at DESC,id LIMIT 26 OFFSET ?',...s,page*PAGE);
  if(orders.length>LIMIT||page===3&&records.length>PAGE)throw h.err(409,'Registru peste limită.');
  const rows=[];for(const r of records.slice(0,PAGE))rows.push(await staleRow(env,h,s,r,c));
  return reply({orders:orders.map(orderPublic),rows,page,next:records.length>PAGE?page+1:null});
 }
 if(m!=='POST'||preview||suffix==='history')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'sales-delivery-match-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,16000);h.ok(qOK(q,[])&&uuid(b?.client)&&b.confirm===true,'Confirmă explicit firma și datele.');
 const c=await h.checkClient(env,u,b.client),s=[u.workspace_id,b.client],sa=await authArgs(req,u,h);let stmt,action,newId=id,expected;
 if(suffix==='review'){
  h.ok(shape(b,['client','version','state','reason','confirm'])&&version(b.version)&&['pending','reviewed','acknowledged','cancelled'].includes(b.state)&&clean(b.reason,180),'Confirmă starea, versiunea și motivul.');
  const old=await stored(env,h,s,id);if(!old)throw h.err(404,'Fișă inexistentă.');
  if(old.version!==b.version||old.state==='cancelled'||old.state===b.state||old.state!=='pending'&&!['pending','cancelled'].includes(b.state))throw h.err(409,'Stare sau versiune depășită.');
  const snapshot=JSON.parse(old.snapshot);h.ok((b.state!=='reviewed'||snapshot.comparison==='matched')&&(b.state!=='acknowledged'||snapshot.comparison!=='matched'),'Diferențele sau baza necunoscută pot fi consemnate, nu marcate concordante.');
  let liveGuard='',ga=[];
  if(b.state!=='cancelled'){
   const live=await loadSource(env,h,s,old.order_id,old.period,c);
   if(!live.source_hash||live.source_hash!==old.source_hash)throw h.err(409,'Sursa s-a modificat.');
   liveGuard=' AND '+guard;ga=guardArgs(s,old.order_id,old.period,live);
  }
  stmt=h.sql(env,"UPDATE sales_delivery_matches SET state=?,reason=?,changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state<>'cancelled' AND "+owner+' AND '+clientGuard+liveGuard,b.state,b.reason.trim(),u.id,...s,id,b.version,...sa,...s,c.cui,...ga);
  expected=b.version+1;action='sales_delivery.'+({pending:'reopened',reviewed:'reviewed',acknowledged:'acknowledged',cancelled:'cancelled'}[b.state]);
 }else{
  h.ok(shape(b,['client','order_id','period','source_hash','fulfillment_ids','lines','partner_cui','partner_reference','price_basis','price_reference','confirm','id','version'])&&uuid(b.order_id)&&periodOK(b.period)&&hash(b.source_hash),'Alege comanda și sursa previzualizată.');
  const create=b.id===undefined;h.ok(create?b.version===undefined:uuid(b.id)&&version(b.version),'Identificator sau versiune nevalidă.');
  const live=await loadSource(env,h,s,b.order_id,b.period,c);
  if(!live.source_hash||live.source_hash!==b.source_hash)throw h.err(409,'Sursa s-a modificat sau nu este eligibilă.');
  if(Array.isArray(b.lines)&&b.lines.some(x=>x&&typeof x==='object'&&live.lines.some(l=>lineKey(l)===lineKey(x)&&l.contribution_conflict)))throw h.err(409,'Linie în conflict cu o observație de contribuție existentă (articol sau conținut factură modificat).');
  let snapshot;try{snapshot=salesMatchSnapshot(live,b)}catch(e){throw h.err(400,e.message)}
  const json=JSON.stringify(snapshot);h.ok(json.length<=40000,'Fișa depășește limita.');
  newId=create?h.uuid():b.id;
  const ga=guardArgs(s,b.order_id,b.period,live),ca=claimArgs(s,b.order_id,snapshot.lines);
  if(create)stmt=h.sql(env,'INSERT INTO sales_delivery_matches(id,workspace_id,client_id,order_id,period,source_hash,snapshot,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+clientGuard+' AND '+guard+' AND '+claimGuard+' AND (SELECT count(*) FROM sales_delivery_matches WHERE workspace_id=? AND client_id=?)<100 AND NOT EXISTS(SELECT 1 FROM sales_delivery_matches WHERE workspace_id=? AND client_id=? AND order_id=?)',newId,...s,b.order_id,b.period,b.source_hash,json,u.id,u.id,...sa,...s,c.cui,...ga,...ca,...s,...s,b.order_id);
  else{
   const old=await stored(env,h,s,newId);if(!old)throw h.err(404,'Fișă inexistentă.');
   if(old.order_id!==b.order_id||old.version!==b.version||old.state==='cancelled')throw h.err(409,'Comandă, stare sau versiune depășită.');
   stmt=h.sql(env,"UPDATE sales_delivery_matches SET period=?,source_hash=?,snapshot=?,state='pending',reason='Corectură declarată',changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND order_id=? AND id=? AND version=? AND state<>'cancelled' AND "+owner+' AND '+clientGuard+' AND '+guard+' AND '+claimGuard,b.period,b.source_hash,json,u.id,...s,b.order_id,newId,b.version,...sa,...s,c.cui,...ga,...ca);
  }
  expected=create?1:b.version+1;action='sales_delivery.'+(create?'created':'corrected');
 }
 const auditId=h.uuid(),audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",auditId,u.workspace_id,u.id,action,newId);
 try{await env.DB.batch([stmt,audit])}catch(e){if(/sales_delivery_claim|sales_delivery_guard|sales_delivery_contribution_conflict|UNIQUE constraint failed: sales_delivery/.test(String(e.message)))throw h.err(409,'Linie asociată deja sau sursă schimbată.');throw e}
 if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND user_id=? AND action=? AND target=?',auditId,u.workspace_id,u.id,action,newId))throw h.err(409,'Sursa, sesiunea, asocierea sau versiunea s-a modificat.');
 const row=await stored(env,h,s,newId);if(!row||row.version!==expected)throw h.err(409,'Versiune depășită.');
 return reply({row:await staleRow(env,h,s,row,await h.checkClient(env,u,b.client))},expected===1?201:200);
}
