import {readBoundedJSON} from './request-limits.js';
import {quantityMilli,stockProjection} from './stock-work.js';
import {validDueDate,accountingDay} from './workflow.js';
export const STOCK_EVIDENCE_LIMITS=Object.freeze({records:100,lines:20,versions:50,documents:100});
export const EVIDENCE_CURRENCIES=['RON','EUR','USD','GBP','CHF'];
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const shape=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k));
const pos=x=>{let n=quantityMilli(x);if(n<=0)throw Error('Cantitate pozitivă necesară.');return n};
export function costMinor(x){
 if(typeof x!=='string'||!/^\d{1,8}([.,]\d{1,2})?$/.test(x))throw Error('Sumă nevalidă: maximum 8 cifre și 2 zecimale.');
 const [w,f='']=x.split(/[.,]/);return Number(w)*100+Number(f.padEnd(2,'0'));
}
// Largest remainder using integer arithmetic; stable source order breaks ties.
export function allocateLandedCost(extra,weights){
 if(!Number.isSafeInteger(extra)||extra<=0||extra>9999999999||!Array.isArray(weights)||weights.length<1||weights.length>20||weights.some(x=>!Number.isSafeInteger(x)||x<0||x>9999999999))throw Error('Bază de repartizare nevalidă.');
 const w=weights.map(BigInt),total=w.reduce((a,b)=>a+b,0n);
 if(total<=0n)throw Error('Baza de repartizare trebuie să fie pozitivă.');
 const e=BigInt(extra),parts=w.map((v,i)=>({i,amount:Number(e*v/total),rem:e*v%total}));
 const left=extra-parts.reduce((n,p)=>n+p.amount,0);
 const order=[...parts].sort((a,b)=>a.rem===b.rem?a.i-b.i:a.rem>b.rem?-1:1);
 for(let i=0;i<left;i++)order[i].amount++;
 return parts.map(p=>p.amount);
}
export function normalizeStockEvidence(mode,d,products,locations,today){
 const lot=mode==='lot',landed=mode==='landed';
 if(!lot&&!landed||!shape(d,lot?['product_id','location_id','lot_code','observed_date','expiry_date','quantity','source_reference','document_id']:['receipt_reference','receipt_date','currency','basis','extra_cost','lines','document_id']))throw Error('Date nevalide.');
 const doc=d.document_id||null;if(doc&&!uuid(doc))throw Error('Document nevalid.');
 const product=id=>{const p=products.find(x=>x.id===id);if(!uuid(id)||!p)throw Error('Articol inexistent în firmă.');return {product_id:p.id,product_name:p.name,sku:p.sku,unit:p.unit}};
 if(lot){
  const p=product(d.product_id),l=locations.find(x=>x.id===d.location_id),code=clean(d.lot_code,80),ref=clean(d.source_reference,180),expiry=d.expiry_date||null;
  if(!l||!uuid(l.id)||!code||!ref||!validDueDate(d.observed_date)||d.observed_date>today||expiry&&!validDueDate(expiry))throw Error('Completează lotul, gestiunea, data observației și sursa.');
  return {...p,location_id:l.id,location_name:l.name,lot_code:code,observed_date:d.observed_date,expiry_date:expiry,quantity:pos(d.quantity),source_reference:ref,document_id:doc};
 }
 const ref=clean(d.receipt_reference,180);
 if(!ref||!validDueDate(d.receipt_date)||d.receipt_date>today||!EVIDENCE_CURRENCIES.includes(d.currency)||!['value','quantity'].includes(d.basis)||!Array.isArray(d.lines)||d.lines.length<1||d.lines.length>20)throw Error('Completează recepția, data, moneda, baza și 1–20 de linii.');
 const extra=costMinor(d.extra_cost);if(extra<=0)throw Error('Cost suplimentar pozitiv necesar.');
 const lines=d.lines.map(l=>{
  if(!shape(l,['product_id','quantity','declared_value']))throw Error('Linie nevalidă.');
  return {...product(l.product_id),quantity:pos(l.quantity),declared_value:costMinor(l.declared_value)};
 });
 if(d.basis==='quantity'&&new Set(lines.map(l=>l.unit)).size!==1)throw Error('Repartizarea după cantitate cere aceeași unitate pe toate liniile.');
 const allocations=allocateLandedCost(extra,lines.map(l=>d.basis==='value'?l.declared_value:l.quantity));
 return {receipt_reference:ref,receipt_date:d.receipt_date,currency:d.currency,basis:d.basis,extra_cost:extra,document_id:doc,lines:lines.map((l,i)=>({...l,allocated_cost:allocations[i],simulated_value:l.declared_value+allocations[i]}))};
}
const project=r=>({...r,data:JSON.parse(r.data)});
async function snapshot(env,u,h,client,mode){
 const s=[u.workspace_id,client];
 const row=await h.first(env,`SELECT
 (SELECT json_group_array(json_object('id',p.id,'name',p.name,'sku',p.sku,'unit',p.unit,'minimum',p.minimum)) FROM (SELECT id,name,sku,unit,minimum FROM stock_products WHERE workspace_id=? AND client_id=? ORDER BY sku_key,id LIMIT 101) p) AS products,
 (SELECT json_group_array(json_object('id',l.id,'name',l.name)) FROM (SELECT id,name FROM stock_locations WHERE workspace_id=? AND client_id=? ORDER BY name_key,id LIMIT 21) l) AS locations,
 (SELECT json_group_array(json_object('id',m.id,'ordinal',m.ordinal,'product_id',m.product_id,'from_location',m.from_location,'to_location',m.to_location,'quantity',m.quantity,'reversal_of',m.reversal_of)) FROM (SELECT id,ordinal,product_id,from_location,to_location,quantity,reversal_of FROM stock_moves WHERE workspace_id=? AND client_id=? ORDER BY ordinal LIMIT 1001) m) AS moves,
 (SELECT json_group_array(json_object('id',d.id,'name',d.name)) FROM (SELECT id,name FROM documents WHERE workspace_id=? AND client_id=? ORDER BY created_at DESC,id LIMIT 101) d) AS documents,
 (SELECT json_group_array(json_object('id',r.id,'client_id',r.client_id,'mode',r.mode,'data',json(r.data),'revision',r.revision,'archived_at',r.archived_at,'created_at',r.created_at,'updated_at',r.updated_at)) FROM (SELECT * FROM stock_evidence_work WHERE workspace_id=? AND client_id=? AND mode=? ORDER BY archived_at IS NOT NULL,updated_at DESC,id LIMIT 101) r) AS records`,...s,...s,...s,...s,...s,mode);
 const products=JSON.parse(row.products),locations=JSON.parse(row.locations),records=JSON.parse(row.records),documents=JSON.parse(row.documents);
 if(products.length>100||locations.length>20||records.length>100)throw h.err(409,'Limita registrului a fost depășită.');
 let stock=null;try{stock=stockProjection(products,locations,JSON.parse(row.moves))}catch{}
 return {records,products:stock?.items??products,locations,documents:documents.slice(0,100),documents_truncated:documents.length>100,stock_revision:stock?.revision??null,stock_available:!!stock,today:accountingDay(),limits:STOCK_EVIDENCE_LIMITS};
}
export async function handleStockEvidenceWork(req,env,u,h){
 const url=new URL(req.url),base='/api/stock-evidence-work',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const q=url.searchParams,keys=[...q.keys()];
 if(p===base&&m==='GET'){
  const client=q.get('client'),mode=q.get('mode');
  h.ok(keys.length===2&&q.getAll('client').length===1&&q.getAll('mode').length===1&&client&&client.length<=80&&['lot','landed'].includes(mode),'Alege firma și registrul.');
  await h.checkClient(env,u,client);return h.json(await snapshot(env,u,h,client,mode));
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 const match=p.match(/^\/api\/stock-evidence-work\/([a-f0-9-]{36})(?:\/(archive|history))?$/),id=match?.[1],suffix=match?.[2];
 if(id&&suffix==='history'&&m==='GET'){
  if(!await h.first(env,'SELECT id FROM stock_evidence_work WHERE id=? AND workspace_id=?',id,u.workspace_id))throw h.err(404,'Fișă inexistentă.');
  const rows=await h.all(env,'SELECT version_no,revision,changed_at,reason,snapshot FROM stock_evidence_versions WHERE record_id=? ORDER BY version_no DESC LIMIT 51',id);
  if(rows.length>50)throw h.err(409,'Istoric indisponibil.');
  return h.json({versions:rows.map(r=>({...r,snapshot:JSON.parse(r.snapshot)}))});
 }
 const create=p===base&&m==='POST',update=!!id&&!suffix&&m==='PATCH',archive=!!id&&suffix==='archive'&&m==='POST';
 if(!create&&!update&&!archive)throw h.err(405,'Operațiune nepermisă.');
 await h.limit(req,env,'stock-evidence-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,12000),newId=id||h.uuid(),revision=h.uuid();
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 let current,client,mode,reason='';
 if(create){
  h.ok(shape(b,['client','mode','data','confirm'])&&b.confirm===true&&typeof b.client==='string'&&b.client.length<=80&&['lot','landed'].includes(b.mode),'Confirmă firma și registrul.');
  client=(await h.checkClient(env,u,b.client)).id;mode=b.mode;
 }else{
  reason=clean(b?.reason,180);h.ok(shape(b,archive?['revision','reason','confirm']:['revision','reason','data','confirm'])&&b.confirm===true&&uuid(b.revision)&&reason,'Confirmă revizia și motivul.');
  current=await h.first(env,'SELECT * FROM stock_evidence_work WHERE id=? AND workspace_id=?',id,u.workspace_id);
  if(!current)throw h.err(404,'Fișă inexistentă.');
  if(current.archived_at||current.revision!==b.revision)throw h.err(409,'Fișa s-a modificat sau este anulată.');
  client=current.client_id;mode=current.mode;await h.checkClient(env,u,client);
 }
 let data;
 if(!archive){
  const st=await snapshot(env,u,h,client,mode);
  try{data=normalizeStockEvidence(mode,b.data,st.products,st.locations,st.today)}catch(e){throw h.err(400,e.message)}
  if(data.document_id&&!await h.first(env,'SELECT id FROM documents WHERE id=? AND workspace_id=? AND client_id=?',data.document_id,u.workspace_id,client))throw h.err(404,'Document inexistent în firmă.');
 }
 let stmt;
 if(create)stmt=h.sql(env,'INSERT INTO stock_evidence_work(id,workspace_id,client_id,mode,data,created_by,changed_by,revision) SELECT ?,?,?,?,?,?,?,? WHERE '+session,newId,u.workspace_id,client,mode,JSON.stringify(data),u.id,u.id,revision,...sa);
 else if(archive)stmt=h.sql(env,'UPDATE stock_evidence_work SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,reason=?,changed_by=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session,reason,u.id,revision,id,u.workspace_id,b.revision,...sa);
 else stmt=h.sql(env,'UPDATE stock_evidence_work SET data=?,updated_at=CURRENT_TIMESTAMP,reason=?,changed_by=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session,JSON.stringify(data),reason,u.id,revision,id,u.workspace_id,b.revision,...sa);
 const event=(mode==='lot'?'stocklot':'landedcost')+'.'+(create?'created':archive?'archived':'updated');
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,newId);
 try{await env.DB.batch([stmt,audit])}catch(e){if(/stock_evidence_guard|stock_evidence_immutable/.test(String(e.message)))throw h.err(409,'Referință nevalidă sau limită atinsă.');throw e}
 const saved=await h.first(env,'SELECT * FROM stock_evidence_work WHERE id=? AND workspace_id=?',newId,u.workspace_id);
 if(!saved||saved.revision!==revision)throw h.err(409,'Fișa sau sesiunea s-a modificat.');
 return h.json({record:project(saved)},create?201:200);
}
