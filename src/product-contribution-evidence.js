import {readBoundedJSON} from './request-limits.js';
import {validDueDate,validPeriod,accountingDay} from './workflow.js';
import {STOCK_UNITS,quantityMilli} from './stock-work.js';
import {COMMERCIAL_PLAN_CURRENCIES} from './commercial-plans-work.js';
import {salesInvoiceCandidates} from './sales-delivery-match.js';
import {documentDataValid} from './document-integrity.js';
import {INVOICE_EVIDENCE_LIMIT,INVOICE_EVIDENCE_LINE_LIMIT} from './invoice-evidence.js';
const base='/api/product-contribution-evidence',PAGE=25,LIMIT=100,VERSION_LIMIT=50,RAW_LIMIT=300000,CLAIM_LIMIT=3000;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),version=v=>Number.isSafeInteger(v)&&v>=1&&v<VERSION_LIMIT;
const shape=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v)?v.trim():null;
const key=v=>v.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const qOK=(q,keys)=>[...q.keys()].every(k=>keys.includes(k)&&q.getAll(k).length===1);
const periodOK=p=>validPeriod(p)&&p<=accountingDay().slice(0,7);
const lineKey=l=>JSON.stringify([l.document_id,l.line_index]);
const qty=v=>Number.isSafeInteger(v)&&v>=1&&v<=999999999;
export function contributionCostMinor(v){
 if(v===null||v==='')return null;
 if(typeof v!=='string'||!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(v))throw Error('Cost direct net exact, maximum zece cifre întregi și două zecimale, sau necunoscut.');
 const [w,f='']=v.split(/[.,]/);return Number(w)*100+Number(f.padEnd(2,'0'));
}
const related=(claim,line)=>claim.invoice_identity===line.invoice_identity||claim.document_id===line.document_id;
const changedContent=(claim,line)=>related(claim,line)&&claim.invoice_content_hash!==line.invoice_content_hash;
const sameLine=(claim,line)=>related(claim,line)&&claim.line_index===line.line_index;
// D delivery claims remain separate evidence. A changed-content identity may
// have reordered lines, so none of its old indexes establishes product identity.
export function contributionClaimStatus(line,product,deliveryClaims,ownClaims){
 const d=deliveryClaims.filter(c=>changedContent(c,line)||sameLine(c,line));
 const conflict=d.some(c=>changedContent(c,line)||c.product_id!==product.id);
 const own=ownClaims.filter(c=>changedContent(c,line)||sameLine(c,line));
 return {used_by_order:d[0]?.order_id??null,product_conflict:conflict,used_by_contribution:own[0]?.record_id??null,contribution_content_conflict:own.some(c=>changedContent(c,line))};
}
export function productContributionSnapshot(source,input){
 const product=source.product,selected=input.line;
 if(!product||!uuid(product.id)||!shape(selected,['document_id','line_index','source_hash'])||!uuid(selected.document_id)||!Number.isSafeInteger(selected.line_index)||selected.line_index<0||selected.line_index>199||!hash(selected.source_hash))throw Error('Alege explicit articolul și linia întreagă a facturii.');
 const current=source.lines.find(l=>lineKey(l)===lineKey(selected)),product_reference=clean(input.product_reference,180);
 if(!current||current.source_hash!==selected.source_hash||current.product_conflict||current.contribution_content_conflict||current.used_by_contribution&&current.used_by_contribution!==input.id||!product_reference||!hash(current.invoice_content_hash))throw Error('Linie indisponibilă, deja folosită, identitate modificată sau produs neconcordant.');
 const cost_quantity_milli=quantityMilli(input.cost_quantity);
 if(!qty(cost_quantity_milli)||cost_quantity_milli!==current.quantity_milli||input.cost_unit!==current.unit||input.cost_currency!==current.currency||current.unit!==product.unit||current.currency!==source.currency)throw Error('Costul trebuie declarat pentru cantitatea integrală, același articol, aceeași unitate și monedă.');
 const cost_amount_minor=contributionCostMinor(input.cost_amount),cost_source=clean(input.cost_source,180),cost_locator=clean(input.cost_locator,100),cost_date=input.cost_date===''?null:input.cost_date??null;
 const anyCostRef=!!(input.cost_source||input.cost_locator||cost_date);
 if((cost_amount_minor!==null||anyCostRef)&&(!cost_source||!cost_locator||!validDueDate(cost_date)||cost_date>accountingDay()||key(cost_source)===key(product_reference)))throw Error('Declară sursa independentă, poziția unică și data costului; fără cost inferat.');
 const {used_by_contribution,contribution_content_conflict,product_conflict,...line}=current,revenue_minor=line.net_minor;
 if(!Number.isSafeInteger(revenue_minor)||revenue_minor<0)throw Error('Venit net nevalid.');
 const contribution_minor=cost_amount_minor===null?null:revenue_minor-cost_amount_minor;
 return {product,line,product_reference,cost_amount_minor,cost_quantity_milli,cost_unit:input.cost_unit,cost_currency:input.cost_currency,cost_source:cost_source??null,cost_locator:cost_locator??null,cost_date,revenue_minor,contribution_minor,comparison:contribution_minor===null?'incomplete':'complete',basis:'declared_direct_net_cost_only'};
}
const productSQL="(SELECT json_object('id',id,'name',name,'sku',sku,'unit',unit) FROM stock_products WHERE workspace_id=? AND client_id=? AND id=?)";
const dateExpr="CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'$.date')='text' AND length(json_extract(d.data,'$.date'))=10 THEN json_extract(d.data,'$.date') END END";
const validDate="issue_date IS NOT NULL AND issue_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(issue_date,'+0 days')=issue_date";
const linesExpr="CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'$.lines')='array' THEN json_array_length(d.data,'$.lines') ELSE 0 END ELSE 0 END";
const invoicesSQL=`(WITH scoped AS(SELECT d.id,substr(d.name,1,240) AS name,d.status,d.sha256,d.duplicate_key,d.data,${dateExpr} AS issue_date,${linesExpr} AS line_count,${documentDataValid('d')} AS valid_data,EXISTS(SELECT 1 FROM documents x WHERE x.client_id=d.client_id AND x.sha256=d.sha256 AND x.workspace_id=d.workspace_id AND x.kind='invoice' AND x.id<>d.id) AS duplicate_sha,EXISTS(SELECT 1 FROM documents x WHERE x.client_id=d.client_id AND x.duplicate_key=d.duplicate_key AND x.workspace_id=d.workspace_id AND x.kind='invoice' AND x.id<>d.id) AS duplicate_identity FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND d.status IN ('approved','exported')), matched AS(SELECT * FROM scoped WHERE coalesce((${validDate}),0)=0 OR substr(issue_date,1,7)=?), counts AS(SELECT count(*) AS n,coalesce(sum(line_count),0) AS lines,coalesce(sum(length(CAST(data AS BLOB))),0) AS bytes FROM matched) SELECT CASE WHEN n<=${INVOICE_EVIDENCE_LIMIT} AND lines<=${INVOICE_EVIDENCE_LINE_LIMIT} AND bytes<=${RAW_LIMIT} THEN (SELECT json_group_array(json_object('id',id,'name',name,'status',status,'sha256',sha256,'duplicate_key',duplicate_key,'data',data,'valid_data',valid_data,'duplicate_sha',duplicate_sha,'duplicate_identity',duplicate_identity)) FROM (SELECT * FROM matched ORDER BY id LIMIT ${INVOICE_EVIDENCE_LIMIT+1})) END FROM counts)`;
// D claim source includes old re-import identities and same document IDs whose
// saved invoice date has since changed. Hash+order product are read together.
const deliverySQL=`(SELECT json_group_array(json_object('document_id',c.document_id,'invoice_identity',c.invoice_identity,'invoice_content_hash',c.invoice_content_hash,'line_index',c.line_index,'order_id',c.order_id,'product_id',c.product_id)) FROM (SELECT c.document_id,c.invoice_identity,c.invoice_content_hash,c.line_index,c.order_id,p.product_id FROM sales_delivery_line_claims c LEFT JOIN commercial_work_plans p ON p.id=c.order_id AND p.workspace_id=c.workspace_id AND p.client_id=c.client_id WHERE c.workspace_id=? AND c.client_id=? AND ((CASE WHEN json_valid(c.invoice_identity) THEN substr(json_extract(c.invoice_identity,'$[2]'),1,7) END)=? OR EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=c.workspace_id AND d.client_id=c.client_id AND d.id=c.document_id AND substr(${dateExpr},1,7)=?)) ORDER BY c.document_id,c.line_index,c.invoice_identity,c.invoice_content_hash LIMIT ${CLAIM_LIMIT+1}) c)`;
const deliveryArgs=(s,p)=>[...s,p,p];
async function sourceRaw(env,h,s,product,period,currency,cui){
 const raw=await h.first(env,'SELECT '+productSQL+' AS product_json,'+invoicesSQL+' AS invoices_json,'+deliverySQL+' AS delivery_json',...s,product,...s,period,...deliveryArgs(s,period));
 if(!raw?.product_json)return {raw,source_hash:null,missing:true};
 if(!raw?.invoices_json||!raw.delivery_json||new TextEncoder().encode(raw.invoices_json).length>650000||JSON.parse(raw.delivery_json).length>CLAIM_LIMIT)return {raw,source_hash:null,withheld:true};
 return {raw,source_hash:await h.sha(JSON.stringify([period,currency,cui,raw.product_json,raw.invoices_json,raw.delivery_json]))};
}
async function loadSource(env,h,s,productId,period,currency,c){
 const data=await sourceRaw(env,h,s,productId,period,currency,c.cui);
 if(data.missing)throw h.err(404,'Articol inexistent.');
 const product=JSON.parse(data.raw.product_json);
 if(!uuid(product.id)||!clean(product.name,120)||!clean(product.sku,48)||!STOCK_UNITS.includes(product.unit))throw h.err(409,'Articol nevalid.');
 if(data.withheld)return {product,period,currency,source_hash:null,raw:data.raw,lines:[],withheld:true,excluded:0,excluded_lines:0};
 let candidates;const rows=JSON.parse(data.raw.invoices_json);
 try{candidates=await salesInvoiceCandidates(rows,c.cui,{unit:product.unit,currency},period,h.sha)}catch(e){throw h.err(409,e.message)}
 if(candidates.withheld)return {product,period,currency,...candidates,source_hash:null,raw:data.raw};
 const ownClaims=await h.all(env,'SELECT document_id,invoice_identity,invoice_content_hash,line_index,record_id FROM product_contribution_line_claims WHERE workspace_id=? AND client_id=? LIMIT 5001',...s);
 if(ownClaims.length>5000)throw h.err(409,'Registrul referințelor depășește limita.');
 const dClaims=JSON.parse(data.raw.delivery_json),rawMap=new Map(rows.map(r=>[r.id,r.data]));
 for(const l of candidates.lines){
  // Final D source provides this digest. Recompute from raw JSON if absent.
  l.invoice_content_hash=l.invoice_content_hash??await h.sha(rawMap.get(l.document_id));
  Object.assign(l,contributionClaimStatus(l,product,dClaims,ownClaims));
 }
 return {product,period,currency,...candidates,source_hash:data.source_hash,raw:data.raw};
}
const guard='('+productSQL+'=? AND '+invoicesSQL+'=? AND '+deliverySQL+'=?)';
const guardArgs=(s,product,period,live)=>[...s,product,live.raw.product_json,...s,period,live.raw.invoices_json,...deliveryArgs(s,period),live.raw.delivery_json];
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const clientGuard='EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=? AND cui=?)';
const authArgs=async(req,u,h)=>[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
async function assertOwner(req,env,u,h){if(!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...await authArgs(req,u,h)))throw h.err(403,'Sesiunea proprietarului nu mai este activă.')}
const ownGuard="NOT EXISTS(SELECT 1 FROM product_contribution_line_claims c WHERE c.workspace_id=? AND c.client_id=? AND ((c.line_index=? AND (c.document_id=? OR c.invoice_identity=?)) OR ((c.document_id=? OR c.invoice_identity=?) AND c.invoice_content_hash<>?)) AND c.record_id<>?)";
const ownArgs=(s,l,id)=>[...s,l.line_index,l.document_id,l.invoice_identity,l.document_id,l.invoice_identity,l.invoice_content_hash,id];
const costGuard="(? IS NULL OR NOT EXISTS(SELECT 1 FROM product_contribution_cost_claims c WHERE c.workspace_id=? AND c.client_id=? AND c.cost_key=? AND c.record_id<>?))";
const costArgs=(s,k,id)=>[k,...s,k,id];
const stored=(env,h,s,id)=>h.first(env,'SELECT * FROM product_contribution_reviews WHERE workspace_id=? AND client_id=? AND id=?',...s,id);
const project=r=>({...r,snapshot:JSON.parse(r.snapshot)});
async function staleRow(env,h,s,row,c){const live=await sourceRaw(env,h,s,row.product_id,row.period,row.currency,c.cui);return {...project(row),stale:!live.source_hash||live.source_hash!==row.source_hash}}
export async function handleProductContributionEvidence(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const match=p.match(/^\/api\/product-contribution-evidence\/([a-f0-9-]{36})\/(history|review)$/),id=match?.[1],suffix=match?.[2],preview=p===base+'/preview';
 if(p!==base&&!preview&&!uuid(id))throw h.err(404,'Fișă inexistentă.');
 await assertOwner(req,env,u,h);const reply=async(v,status=200)=>{await assertOwner(req,env,u,h);return h.json(v,status)};
 if(m==='GET'){
  const client=q.get('client');h.ok(uuid(client),'Alege firma.');const c=await h.checkClient(env,u,client),s=[u.workspace_id,client];
  if(preview){
   const product=q.get('product'),period=q.get('period'),currency=q.get('currency');
   h.ok(qOK(q,['client','period','product','currency'])&&uuid(product)&&periodOK(period)&&COMMERCIAL_PLAN_CURRENCIES.includes(currency),'Alege articolul, luna și moneda.');
   const {raw,...live}=await loadSource(env,h,s,product,period,currency,c);return reply(live);
  }
  if(suffix==='history'){
   h.ok(qOK(q,['client']),'Filtru nevalid.');const row=await stored(env,h,s,id);if(!row)throw h.err(404,'Fișă inexistentă.');
   const versions=await h.all(env,'SELECT v.* FROM product_contribution_versions v JOIN product_contribution_reviews r ON r.id=v.record_id WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY v.version DESC LIMIT 51',...s,id);
   if(versions.length>VERSION_LIMIT)throw h.err(409,'Istoric indisponibil.');
   return reply({row:await staleRow(env,h,s,row,c),versions:versions.map(project)});
  }
  if(id)throw h.err(405,'Metodă nepermisă.');
  const pageText=q.get('page')??'0',page=Number(pageText);h.ok(qOK(q,['client','page'])&&/^\d{1,2}$/.test(pageText)&&page<4,'Alege pagina validă.');
  const products=await h.all(env,'SELECT id,name,sku,unit FROM stock_products WHERE workspace_id=? AND client_id=? ORDER BY sku_key,id LIMIT 101',...s),records=await h.all(env,'SELECT * FROM product_contribution_reviews WHERE workspace_id=? AND client_id=? ORDER BY created_at DESC,id LIMIT 26 OFFSET ?',...s,page*PAGE);
  if(products.length>LIMIT||page===3&&records.length>PAGE)throw h.err(409,'Registru peste limită.');
  const rows=[];for(const row of records.slice(0,PAGE))rows.push(await staleRow(env,h,s,row,c));
  return reply({products,rows,page,next:records.length>PAGE?page+1:null});
 }
 if(m!=='POST'||preview||suffix==='history')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'product-contribution-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,8192);h.ok(qOK(q,[])&&uuid(b?.client)&&b.confirm===true,'Confirmă firma și observația.');
 const c=await h.checkClient(env,u,b.client),s=[u.workspace_id,b.client],sa=await authArgs(req,u,h);let stmt,action,newId=id,expected;
 if(suffix==='review'){
  h.ok(shape(b,['client','version','state','reason','confirm'])&&version(b.version)&&['pending','reviewed','acknowledged','cancelled'].includes(b.state)&&clean(b.reason,180),'Confirmă starea, versiunea și motivul.');
  const old=await stored(env,h,s,id);if(!old)throw h.err(404,'Fișă inexistentă.');
  if(old.version!==b.version||old.state==='cancelled'||old.state===b.state||old.state!=='pending'&&!['pending','cancelled'].includes(b.state))throw h.err(409,'Stare sau versiune depășită.');
  const snap=JSON.parse(old.snapshot);h.ok((b.state!=='reviewed'||snap.comparison==='complete')&&(b.state!=='acknowledged'||snap.comparison==='incomplete'),'Costul necunoscut poate fi consemnat, nu marcat complet.');
  let liveGuard='',ga=[];
  if(b.state!=='cancelled'){
   const live=await loadSource(env,h,s,old.product_id,old.period,old.currency,c),line=live.lines.find(l=>l.document_id===old.document_id&&l.line_index===old.line_index);
   if(!live.source_hash||live.source_hash!==old.source_hash||!line||line.product_conflict||line.contribution_content_conflict)throw h.err(409,'Sursa s-a schimbat.');
   liveGuard=' AND '+guard;ga=guardArgs(s,old.product_id,old.period,live);
  }
  stmt=h.sql(env,"UPDATE product_contribution_reviews SET state=?,reason=?,changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state<>'cancelled' AND "+owner+' AND '+clientGuard+liveGuard,b.state,b.reason.trim(),u.id,...s,id,b.version,...sa,...s,c.cui,...ga);
  expected=b.version+1;action='product_contribution.'+({pending:'reopened',reviewed:'reviewed',acknowledged:'acknowledged',cancelled:'cancelled'}[b.state]);
 }else{
  h.ok(shape(b,['client','period','product_id','currency','source_hash','line','product_reference','cost_amount','cost_quantity','cost_unit','cost_currency','cost_source','cost_locator','cost_date','confirm','id','version'])&&uuid(b.product_id)&&periodOK(b.period)&&COMMERCIAL_PLAN_CURRENCIES.includes(b.currency)&&hash(b.source_hash),'Alege articolul, luna, moneda și sursa.');
  const create=b.id===undefined;h.ok(create?b.version===undefined:uuid(b.id)&&version(b.version),'Identificator sau versiune nevalidă.');
  const live=await loadSource(env,h,s,b.product_id,b.period,b.currency,c);
  if(!live.source_hash||live.source_hash!==b.source_hash)throw h.err(409,'Sursa s-a modificat sau nu este eligibilă.');
  let snap;try{snap=productContributionSnapshot(live,b)}catch(e){throw h.err(400,e.message)}
  const line=snap.line,json=JSON.stringify(snap),cost_key=snap.cost_source&&snap.cost_locator?JSON.stringify([key(snap.cost_source),key(snap.cost_locator)]):null;
  newId=create?h.uuid():b.id;
  const ga=guardArgs(s,b.product_id,b.period,live),oa=ownArgs(s,line,newId),ca=costArgs(s,cost_key,newId);
  if(create)stmt=h.sql(env,'INSERT INTO product_contribution_reviews(id,workspace_id,client_id,product_id,document_id,invoice_identity,invoice_content_hash,line_index,period,currency,source_hash,cost_key,snapshot,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+clientGuard+' AND '+guard+' AND '+ownGuard+' AND '+costGuard+' AND (SELECT count(*) FROM product_contribution_reviews WHERE workspace_id=? AND client_id=?)<100',newId,...s,b.product_id,line.document_id,line.invoice_identity,line.invoice_content_hash,line.line_index,b.period,b.currency,b.source_hash,cost_key,json,u.id,u.id,...sa,...s,c.cui,...ga,...oa,...ca,...s);
  else{
   const old=await stored(env,h,s,newId);if(!old)throw h.err(404,'Fișă inexistentă.');
   if(old.version!==b.version||old.state==='cancelled'||old.product_id!==b.product_id||old.invoice_identity!==line.invoice_identity||old.invoice_content_hash!==line.invoice_content_hash||old.line_index!==line.line_index||old.period!==b.period||old.currency!==b.currency)throw h.err(409,'Identitatea, conținutul facturii, articolul și linia sunt stabile. Nu se reasociază o sursă modificată.');
   stmt=h.sql(env,"UPDATE product_contribution_reviews SET document_id=?,source_hash=?,cost_key=?,snapshot=?,state='pending',reason='Corectură declarată',changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state<>'cancelled' AND "+owner+' AND '+clientGuard+' AND '+guard+' AND '+ownGuard+' AND '+costGuard,line.document_id,b.source_hash,cost_key,json,u.id,...s,newId,b.version,...sa,...s,c.cui,...ga,...oa,...ca);
  }
  expected=create?1:b.version+1;action='product_contribution.'+(create?'created':'corrected');
 }
 const auditId=h.uuid(),audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",auditId,u.workspace_id,u.id,action,newId);
 try{await env.DB.batch([stmt,audit])}catch(e){if(/product_contribution_claim|product_contribution_guard|UNIQUE constraint failed: product_contribution/.test(String(e.message)))throw h.err(409,'Linie sau referință de cost deja folosită.');throw e}
 if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND user_id=? AND action=? AND target=?',auditId,u.workspace_id,u.id,action,newId))throw h.err(409,'Sursa, sesiunea, asocierea sau versiunea s-a modificat.');
 const row=await stored(env,h,s,newId);if(!row||row.version!==expected)throw h.err(409,'Versiune depășită.');
 return reply({row:await staleRow(env,h,s,row,await h.checkClient(env,u,b.client))},expected===1?201:200);
}
