import {REMAINDER_KINDS,allocationSource,allocationConflict,allocationCap} from './bank-allocation.js';
import {bankReferenceMatch} from './bank.js';
const route=/^\/api\/bank\/statements\/([a-f0-9-]+)\/allocations$/;
const BODY_LIMIT=16_000;
async function body(req,h){h.ok((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()==='application/json','Cerere JSON necesară.');if(Number(req.headers.get('Content-Length'))>BODY_LIMIT)throw h.err(413,'Cererea este prea mare.');if(!req.body)throw h.err(400,'Date invalide.');const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>BODY_LIMIT){await reader.cancel();throw h.err(413,'Cererea este prea mare.')}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}catch(e){if(e.status)throw e;throw h.err(400,'Date invalide.')}finally{reader.releaseLock()}try{const b=JSON.parse(text);h.ok(b&&typeof b==='object'&&!Array.isArray(b),'Cerere invalidă.');return b}catch(e){if(e.status)throw e;throw h.err(400,'Date JSON invalide.')}}
const parse=s=>{try{return JSON.parse(s)}catch{return null}};
export async function readBankAllocations(env,u,h,statement,index=null){
 const rows=await h.all(env,`SELECT a.id,a.row_index,a.document_id,a.amount_cents,a.invoice_cents,a.basis,a.direction,a.source_revision,a.row_cents,a.created_at,
  CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.number') END AS number,
  (d.bank_revision<>a.source_revision OR d.kind<>'invoice' OR d.status NOT IN ('approved','exported') OR
   json_extract(s.rows,'$['||a.row_index||'].cents') IS NOT a.row_cents) AS stale
  FROM bank_allocations a JOIN bank_statements s ON s.id=a.statement_id AND s.workspace_id=a.workspace_id AND s.client_id=a.client_id
  JOIN documents d ON d.id=a.document_id AND d.workspace_id=a.workspace_id AND d.client_id=a.client_id
  WHERE a.workspace_id=? AND a.statement_id=?${index===null?'':' AND a.row_index=?'} ORDER BY a.row_index,a.created_at,a.id`,u.workspace_id,statement,...(index===null?[]:[index]));
 return rows.map(({source_revision,row_cents,...a})=>({...a,stale:!!a.stale}));
}
export function allocationsByRow(rows){const result={};for(const a of rows){(result[a.row_index]??=[]).push(a)}return result}
const activeOwner="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
const conflict=(h,e)=>{if(allocationConflict(e))throw h.err(409,'Alocarea nu mai este disponibilă: verifică limita, asocierea integrală, dublurile și documentele modificate.');throw e};
export async function handleBankAllocations(req,env,u,h){
 const url=new URL(req.url),m=url.pathname.match(route);if(!m)return null;h.accountant(u);
 if(!['GET','POST'].includes(req.method))return h.json({error:'Metodă neacceptată.'},405);
 const st=await h.first(env,'SELECT id,workspace_id,client_id,rows,row_count FROM bank_statements WHERE id=? AND workspace_id=?',m[1],u.workspace_id);if(!st)throw h.err(404,'Extras inexistent.');
 const client=await h.checkClient(env,u,st.client_id),rows=parse(st.rows),b=req.method==='POST'?await body(req,h):null;
 const rawIndex=req.method==='POST'?b.index:url.searchParams.get('index');
 h.ok((typeof rawIndex==='number'||typeof rawIndex==='string')&&/^\d+$/.test(String(rawIndex))&&Array.isArray(rows)&&Number(rawIndex)<rows.length,'Tranzacție invalidă.');
 const i=Number(rawIndex),row=rows[i];h.ok(row&&Number.isSafeInteger(row.cents)&&row.cents!==0,'Tranzacție invalidă.');
 await h.limit(req,env,'bank-allocation-'+u.workspace_id);
 const current=await readBankAllocations(env,u,h,st.id,i),total=current.reduce((n,a)=>n+a.amount_cents,0),legacy=await h.first(env,'SELECT document_id FROM bank_links WHERE statement_id=? AND row_index=?',st.id,i);
 const rest=await h.first(env,'SELECT id,kind,amount_cents,note,created_at FROM bank_remainders WHERE statement_id=? AND row_index=? AND workspace_id=?',st.id,i,u.workspace_id);
 if(req.method==='GET'){
  const base={rest,allocations:current,recorded_cents:total,remaining_cents:Math.max(0,Math.abs(row.cents)-total),legacy:!!legacy,blocked_stale:current.some(a=>a.stale)};
  if(legacy||rest||base.blocked_stale||base.remaining_cents<=0||current.length>=allocationCap.row)return h.json({...base,candidates:[],truncated:false});
  const q=String(url.searchParams.get('q')??'').trim().slice(0,100);
  const candidates=await h.all(env,`SELECT d.id,d.data,d.bank_revision,
    coalesce(sum(a.amount_cents),0) AS allocated,min(a.source_hash) AS min_hash,max(a.source_hash) AS max_hash,
    min(a.source_revision) AS min_rev,max(a.source_revision) AS max_rev,min(a.invoice_cents) AS min_cap,max(a.invoice_cents) AS max_cap,
    min(a.basis) AS min_basis,max(a.basis) AS max_basis, count(a.id) AS alloc_count
   FROM documents d LEFT JOIN bank_allocations a ON a.document_id=d.id AND a.workspace_id=d.workspace_id AND a.client_id=d.client_id
   WHERE d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND d.status IN ('approved','exported') AND json_valid(d.data)
   AND json_extract(d.data,'$.currency')='RON' AND json_extract(d.data,'$.date') BETWEEN date(?,'-180 days') AND ?
   AND NOT EXISTS(SELECT 1 FROM bank_links l WHERE l.document_id=d.id)
   AND NOT EXISTS(SELECT 1 FROM bank_allocations z WHERE z.document_id=d.id AND z.statement_id=? AND z.row_index=?)
   AND (?='' OR instr(lower(coalesce(json_extract(d.data,'$.number'),'')),lower(?))>0 OR d.id=?)
   GROUP BY d.id ORDER BY json_extract(d.data,'$.date') DESC,d.id LIMIT ?`,u.workspace_id,client.id,row.date,row.date,st.id,i,q,q,q,allocationCap.candidates+1);
  const eligible=[];let stale_count=0;
  for(const d of candidates.slice(0,allocationCap.candidates)){
   const data=parse(d.data),src=allocationSource(row,data,client.cui);if(!src)continue;
   if(d.alloc_count){const hash=await h.sha(d.data);if(d.min_hash!==hash||d.max_hash!==hash||d.min_rev!==d.bank_revision||d.max_rev!==d.bank_revision||d.min_cap!==src.invoice_cents||d.max_cap!==src.invoice_cents||d.min_basis!==src.basis||d.max_basis!==src.basis){stale_count++;continue}}
   if(d.alloc_count>=allocationCap.invoice||d.allocated>=src.invoice_cents)continue;
   eligible.push({id:d.id,number:String(data.number??'').slice(0,120),date:data.date,party:String((row.cents>0?data.buyer?.name:data.seller?.name)??'').slice(0,160),reference:bankReferenceMatch(row,data),source_revision:d.bank_revision,...src,allocated_cents:d.allocated,available_cents:src.invoice_cents-d.allocated});
  }
  eligible.sort((a,b)=>Number(b.reference)-Number(a.reference)||b.date.localeCompare(a.date));
  return h.json({...base,candidates:eligible,truncated:candidates.length>allocationCap.candidates,stale_count});
 }
 h.ok(b.confirm===true,'Confirmă operațiunea.');
 const session=await h.sha(h.tokenFrom(req)),guardArgs=[session,u.id,h.now(),u.workspace_id];
 const reason=typeof b.reason==='string'?b.reason.trim():'',reasonOk=reason.length>=3&&reason.length<=300;
 if(b.remove_rest===true){
  if(!rest)throw h.err(404,'Restul nu este explicat.');h.ok(reasonOk,'Introdu motivul corecției (3–300 caractere).');
  await env.DB.batch([h.sql(env,'DELETE FROM bank_remainders WHERE id=? AND workspace_id=? AND '+activeOwner,rest.id,u.workspace_id,...guardArgs),h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'bank.rest_removed',?,? WHERE changes()=1",h.uuid(),u.workspace_id,u.id,rest.id,JSON.stringify({row:i,kind:rest.kind,amount_cents:rest.amount_cents,reason}))]);
  return h.json({ok:true});
 }
 if(b.rest_kind!==undefined){
  const left=Math.abs(row.cents)-total;h.ok(Object.hasOwn(REMAINDER_KINDS,b.rest_kind)&&reasonOk&&b.amount_cents===left&&left>0,'Alege tipul restului și explică-l (3–300 caractere). Suma trebuie să fie exact restul nealocat.');
  if(legacy||rest||current.some(a=>a.stale))throw h.err(409,'Tranzacția este deja explicată sau are alocări de reverificat.');
  const id=h.uuid();
  try{await env.DB.batch([h.sql(env,'INSERT INTO bank_remainders(id,statement_id,row_index,workspace_id,kind,amount_cents,note,user_id) SELECT ?,?,?,?,?,?,?,? WHERE '+activeOwner,id,st.id,i,u.workspace_id,b.rest_kind,left,reason,u.id,...guardArgs),h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'bank.rest_explained',?,? WHERE changes()=1",h.uuid(),u.workspace_id,u.id,id,JSON.stringify({row:i,kind:b.rest_kind,amount_cents:left}))])}catch(e){conflict(h,e)}
  return h.json({id},201);
 }
 if(b.remove_id!==undefined){
  if(rest)throw h.err(409,'Elimină întâi explicația restului, apoi alocarea.');
  const entry=current.find(a=>a.id===b.remove_id);
  if(!entry)throw h.err(404,'Alocare inexistentă.');
  h.ok(reason.length>=3&&reason.length<=500,'Introdu motivul corecției (3–500 caractere).');
  const detail=JSON.stringify({row:i,document_id:entry.document_id,amount_cents:entry.amount_cents,reason});
  await env.DB.batch([h.sql(env,'DELETE FROM bank_allocations WHERE id=? AND statement_id=? AND row_index=? AND workspace_id=? AND client_id=? AND '+activeOwner,entry.id,st.id,i,u.workspace_id,client.id,...guardArgs),h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'bank.allocation_removed',?,? WHERE changes()=1",h.uuid(),u.workspace_id,u.id,entry.id,detail)]);
  if(await h.first(env,'SELECT id FROM bank_allocations WHERE id=? AND workspace_id=?',entry.id,u.workspace_id))throw h.err(409,'Alocarea nu a fost eliminată. Reautentifică-te și verifică.');
  return h.json({ok:true});
 }
 if(rest)throw h.err(409,'Elimină întâi explicația restului.');
 if(legacy||current.some(a=>a.stale))throw h.err(409,'Elimină asocierea integrală sau alocările neactualizate înainte de o alocare nouă.');
 h.ok(typeof b.document_id==='string'&&/^[a-f0-9-]{1,80}$/.test(b.document_id)&&Number.isSafeInteger(b.amount_cents)&&b.amount_cents>0&&b.amount_cents<=100000000000&&['incoming','outgoing'].includes(b.direction),'Selectează factura, sensul și suma exactă în bani pozitivi.');
 const d=await h.first(env,"SELECT id,data,bank_revision FROM documents WHERE id=? AND workspace_id=? AND client_id=? AND kind='invoice' AND status IN ('approved','exported')",b.document_id,u.workspace_id,client.id);
 if(!d)throw h.err(404,'Factură inexistentă sau neaprobată.');
 const data=parse(d.data),src=allocationSource(row,data,client.cui);
 h.ok(src&&b.direction===src.direction&&b.basis===src.basis&&b.invoice_cents===src.invoice_cents,'Factura, sensul sau baza nu corespund tranzacției.');
 if(b.source_revision!==d.bank_revision)throw h.err(409,'Factura s-a modificat. Verifică originalul și reîncarcă lista.');
 const sourceHash=await h.sha(d.data),id=h.uuid(),detail=JSON.stringify({row:i,document_id:d.id,amount_cents:b.amount_cents,basis:src.basis,direction:src.direction});
 try{await env.DB.batch([
  h.sql(env,`INSERT INTO bank_allocations(id,statement_id,row_index,document_id,workspace_id,client_id,user_id,direction,row_cents,amount_cents,invoice_cents,basis,source_hash,source_revision)
   SELECT ?,s.id,?,d.id,s.workspace_id,s.client_id,?,?,?,?,?,?,?,d.bank_revision FROM bank_statements s JOIN documents d ON d.workspace_id=s.workspace_id AND d.client_id=s.client_id
   WHERE s.id=? AND s.workspace_id=? AND s.rows=? AND d.id=? AND d.data=? AND d.bank_revision=? AND d.status IN ('approved','exported') AND `+activeOwner,
   id,i,u.id,src.direction,row.cents,b.amount_cents,src.invoice_cents,src.basis,sourceHash,st.id,u.workspace_id,st.rows,d.id,d.data,d.bank_revision,...guardArgs),
  h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'bank.allocation_created',?,? WHERE changes()=1",h.uuid(),u.workspace_id,u.id,id,detail)
 ])}catch(e){conflict(h,e)}
 if(!await h.first(env,'SELECT id FROM bank_allocations WHERE id=? AND workspace_id=?',id,u.workspace_id))throw h.err(409,'Datele s-au modificat. Reîncarcă extrasul.');
 return h.json({id},201);
}
