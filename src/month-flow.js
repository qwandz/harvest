import {readBoundedJSON} from './request-limits.js';
import {validPeriod} from './workflow.js';
import {controlDocumentPeriod} from './control-centre.js';
import {receiptCollisionSQL} from './saga-receipt.js';
import {documentData} from './document-integrity.js';
import {validateInvoice,duplicateKey,cui} from './documents.js';
const PAGE=200,APPROVE=40,account=/^[0-9][0-9.]{1,24}$/;
/** Fills only what is missing. A line already recognised keeps its own account. */
export function applyRule(data,rule){
 if(!rule)return data;
 return {...data,reverse:data.reverse??rule.reverse,cashVAT:data.cashVAT??rule.cash_vat,lines:(data.lines||[]).map(l=>l.account?l:{...l,account:rule.account,deduction:l.deduction||rule.deduction})};
}
/** clean: may be approved in a group. teach: only the supplier decision is missing. check: a person must open it. */
export function classifyInvoice(doc,client,rule){
 const raw=documentData(doc.data);if(!raw)return {state:'check',reason:'Date indisponibile'};
 if(doc.status==='approved'){
  const issue=doc.draft?'Are o ciornă contabilă activă':doc.collision?'Bonul ei este deja exportat':validateInvoice(raw,client)[0];
  return issue?{state:'check',reason:issue,data:raw}:{state:'ready',data:raw};
 }
 if(!['application/xml','application/zip'].includes(doc.mime)||!raw.lines?.length||['ocr','manual'].includes(raw.extraction))return {state:'check',reason:'Poză sau scan: compară cu originalul',data:raw};
 if(doc.duplicate)return {state:'check',reason:'Posibil duplicat',data:raw};
 if(raw.flags?.length)return {state:'check',reason:String(raw.flags[0]),data:raw};
 const data=applyRule(raw,rule),probe=applyRule(raw,{account:'600',deduction:'',reverse:'no',cash_vat:'no'});
 const hard=validateInvoice(probe,client)[0];if(hard)return {state:'check',reason:hard,data:raw};
 // A zero VAT line needs a reason that the invoice file does not state in our data.
 if((data.reverse??'no')==='no'&&raw.lines.some(l=>l.vatRate===0))return {state:'check',reason:'Are linii cu TVA 0%: verifică motivul',data:raw};
 return validateInvoice(data,client).length?{state:'teach',data:raw}:{state:'clean',data};
}
const select=`SELECT d.id,d.client_id,d.data,d.mime,d.status,d.updated_at,d.intake_period,d.name,c.name firm,c.cui,
 ${receiptCollisionSQL('d',{exportedReceiptsOnly:true})} AS collision,
 EXISTS(SELECT 1 FROM journal_drafts_source_view j WHERE j.workspace_id=d.workspace_id AND j.client_id=d.client_id AND j.archived_at IS NULL AND (j.source_document_id=d.id OR j.legacy_source_document_id=d.id)) AS draft,
 (d.duplicate_key IS NOT NULL AND EXISTS(SELECT 1 FROM documents o WHERE o.client_id=d.client_id AND o.duplicate_key=d.duplicate_key AND o.kind='invoice' AND o.id<>d.id AND o.status<>'rejected')) AS duplicate
 FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND d.kind='invoice' AND d.status IN ('review','approved')`;
async function rulesFor(env,h,u,docs){
 const keys=[...new Set(docs.map(d=>cui(documentData(d.data)?.seller?.cui)).filter(Boolean))];
 const rows=keys.length?await h.all(env,'SELECT client_id,supplier_cui,account,deduction,reverse,cash_vat FROM supplier_rules WHERE workspace_id=? AND supplier_cui IN (SELECT value FROM json_each(?))',u.workspace_id,JSON.stringify(keys)):[];
 return new Map(rows.map(r=>[r.client_id+'|'+r.supplier_cui,r]));
}
async function view(docs,rules,h){
 return Promise.all(docs.map(async d=>{
  const raw=documentData(d.data),seller=cui(raw?.seller?.cui),rule=rules.get(d.client_id+'|'+seller),client={id:d.client_id,cui:d.cui,name:d.firm},r=classifyInvoice(d,client,rule);
  return {doc:d,...r,seller,version:await h.sha(JSON.stringify([d.id,d.status,d.updated_at,d.intake_period,d.data,rule||null]))};
 }));
}
export async function handleMonthFlow(req,env,u,h){
 const url=new URL(req.url),p=url.pathname;if(!p.startsWith('/api/month-flow'))return null;h.accountant(u);
 if(p==='/api/month-flow'&&req.method==='GET'){
  const period=url.searchParams.get('period'),after=(url.searchParams.get('after')||'|').split('|');h.ok(validPeriod(period)&&after.length===2,'Alege luna.');
  const docs=await h.all(env,select+` AND (${controlDocumentPeriod('d')})=? AND (d.client_id>? OR d.client_id=? AND d.id>?) ORDER BY d.client_id,d.id LIMIT ${PAGE+1}`,u.workspace_id,period,after[0],after[0],after[1]);
  const page=docs.slice(0,PAGE),items=await view(page,await rulesFor(env,h,u,page),h),last=page.at(-1);
  const teach=[...new Set(items.filter(x=>x.state==='teach').map(x=>x.seller))];
  const used=teach.length?await h.all(env,"SELECT supplier_cui,account,count(DISTINCT client_id) firms FROM (SELECT supplier_cui,account,client_id FROM supplier_rules WHERE workspace_id=?1 UNION SELECT supplier_cui,account,client_id FROM mappings WHERE workspace_id=?1) WHERE supplier_cui IN (SELECT value FROM json_each(?2)) GROUP BY supplier_cui,account ORDER BY firms DESC,account",u.workspace_id,JSON.stringify(teach)):[];
  const hint={};for(const r of used)hint[r.supplier_cui]??={account:r.account,firms:r.firms};
  return h.json({items:items.map(({doc,data,state,reason,seller,version})=>({id:doc.id,client_id:doc.client_id,firm:doc.firm,state,reason,version,seller,own:seller===cui(doc.cui),partner:String((seller===cui(doc.cui)?data?.buyer:data?.seller)?.name||'—').slice(0,120),number:String(data?.number||doc.name).slice(0,80),total:data?.total??null})),hint,next:docs.length>PAGE?last.client_id+'|'+last.id:null});
 }
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,65536);h.ok(b.confirm===true,'Confirmă acțiunea.');
 if(p==='/api/month-flow/rules'){
  const clients=b.clients,supplier=cui(b.supplier_cui);
  h.ok(/^\d{2,13}$/.test(supplier)&&typeof b.account==='string'&&account.test(b.account)&&['','N50','I'].includes(b.deduction)&&['yes','no'].includes(b.reverse)&&['yes','no'].includes(b.cash_vat)&&Array.isArray(clients)&&clients.length>0&&clients.length<=500&&new Set(clients).size===clients.length&&clients.every(x=>typeof x==='string'),'Completează contul și tratamentul TVA.');
  const known=new Set((await h.all(env,'SELECT id FROM clients WHERE workspace_id=?',u.workspace_id)).map(c=>c.id));if(!clients.every(c=>known.has(c)))throw h.err(404,'O firmă nu mai este disponibilă.');
  await env.DB.batch([h.sql(env,'INSERT INTO supplier_rules(workspace_id,client_id,supplier_cui,account,deduction,reverse,cash_vat,actor) SELECT ?,value,?,?,?,?,?,? FROM json_each(?) WHERE true ON CONFLICT(client_id,supplier_cui) DO UPDATE SET account=excluded.account,deduction=excluded.deduction,reverse=excluded.reverse,cash_vat=excluded.cash_vat,actor=excluded.actor,updated_at=CURRENT_TIMESTAMP',u.workspace_id,supplier,b.account,b.deduction,b.reverse,b.cash_vat,u.id,JSON.stringify(clients)),h.audit(env,u,'supplier_rule.saved',supplier,clients.length+' firme · cont '+b.account)]);
  return h.json({saved:clients.length},201);
 }
 if(p==='/api/month-flow/approve'){
  h.ok(Array.isArray(b.items)&&b.items.length>0&&b.items.length<=APPROVE&&b.items.every(x=>typeof x?.id==='string'&&/^[a-f0-9]{64}$/.test(x.version))&&new Set(b.items.map(x=>x.id)).size===b.items.length,'Reîncarcă lista.');
  const docs=await h.all(env,select+" AND d.status='review' AND d.id IN (SELECT value FROM json_each(?))",u.workspace_id,JSON.stringify(b.items.map(x=>x.id)));
  const now=new Map((await view(docs,await rulesFor(env,h,u,docs),h)).map(x=>[x.doc.id,x]));let approved=0;const seen=new Set();
  for(const x of b.items){
   const v=now.get(x.id),dup=v?.data&&duplicateKey(v.data);if(!v||v.state!=='clean'||v.version!==x.version||seen.has(v.doc.client_id+dup))continue;seen.add(v.doc.client_id+dup);
   const d=v.doc,event=h.uuid();
   try{
    const r=await env.DB.batch([h.sql(env,"UPDATE documents SET data=?,duplicate_key=?,status='approved',updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND status='review' AND data IS ? AND updated_at IS ? AND NOT EXISTS(SELECT 1 FROM bank_links WHERE document_id=documents.id) AND NOT EXISTS(SELECT 1 FROM bank_allocations WHERE document_id=documents.id) AND NOT EXISTS(SELECT 1 FROM documents o WHERE o.client_id=documents.client_id AND o.duplicate_key=? AND o.kind='invoice' AND o.id<>documents.id AND o.status IN ('approved','exported'))",JSON.stringify(v.data),dup,d.id,u.workspace_id,d.data,d.updated_at,dup),h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'document.approved',?,'Flux lunar' WHERE changes()=1",event,u.workspace_id,u.id,d.id)]);
    if((r[0].meta?.changes??r[0].changes??0)>0)approved++;
   }catch(e){if(!/invoice_origin_already_approved/.test(String(e.message)))throw e}
  }
  return h.json({approved,skipped:b.items.length-approved});
 }
 if(p==='/api/month-flow/prepare'){
  h.ok(validPeriod(b.period)&&typeof b.client_id==='string'&&Array.isArray(b.ids)&&b.ids.length>0&&b.ids.length<=100&&b.ids.every(x=>typeof x?.id==='string'&&typeof x.version==='string'),'Alege firma și luna.');
  const c=await h.checkClient(env,u,b.client_id),ids=b.ids.map(x=>x.id),preview=await h.exportPreview(env,u,c,b.period,ids);
  const docs=await h.all(env,select+" AND d.status='approved' AND d.client_id=? AND d.id IN (SELECT value FROM json_each(?))",u.workspace_id,c.id,JSON.stringify(ids)),seen=new Map((await view(docs,await rulesFor(env,h,u,docs),h)).map(x=>[x.doc.id,x]));
  if(!b.ids.every(x=>seen.get(x.id)?.state==='ready'&&seen.get(x.id).version===x.version))throw h.err(409,'Facturile s-au modificat. Reîncarcă lista.');
  return h.json(await h.createExport(env,u,c,b.period,preview.map(x=>({id:x.id,version:x.version}))),201);
 }
 throw h.err(404,'Endpoint inexistent.');
}
