// Private observations only: never stock, dispatch, fulfillment, credit or refund actions.
// Concepts: https://easy-sales.com/en/pick-and-pack
// https://easy-sales.com/en/guides/how-to-process-returns
// https://www.docs.nexuserp.ro/articol/gestiune-comanda-client-prin-intermediul-depozitului-aplicatii-mobile-nexus-livrari-online-si-nexus-depozit-online/4988
// InvenTree MIT project return-order concept only, no external code copied.
// https://docs.inventree.org/en/stable/sales/return_order/
import {readBoundedJSON} from './request-limits.js';
import {accountingDay,validDueDate} from './workflow.js';
const BASE='/api/sales-warehouse-evidence';
export const SALES_WAREHOUSE_EVIDENCE_LIMITS=Object.freeze({page:25,records_per_mode:200,revisions:50,reference:100,note:300});
const L=SALES_WAREHOUSE_EVIDENCE_LIMITS, modes=['pickpack','rma'];
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const segment=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const controls=/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
// Safety screening is deliberately conservative, not a promise of PII detection.
// User must use opaque local aliases and synthetic/anonymized notes.
const sensitive=/@|https?:|www\.|\b\d{13}\b|\b07\d{8}\b|(?:\+40)\s*\d|\b(?:bearer\s+|sk_live_|sk_test_|ghp_|github_pat_|eyJ[a-zA-Z0-9_-]+\.)|\b(?:password|parola|parolă|token|secret|pin|cnp)\s*[:=]/iu;
function opaque(value){
 if(typeof value!=='string'||!value.trim()||value.trim().length>L.reference||controls.test(value)||sensitive.test(value)||!/^[\p{L}\p{N}][\p{L}\p{N} ._:/-]*$/u.test(value.trim()))throw Error('Folosește o referință opacă, fără date personale, URL sau credențiale.');
 return value.trim().normalize('NFC');
}
function noteText(value){
 if(typeof value!=='string'||value.trim().length>L.note||controls.test(value)||sensitive.test(value))throw Error('Observație nevalidă; nu include date personale, credențiale sau URL-uri.');
 return value.trim();
}

export function warehouseQuantity(value){
 if(typeof value!=='string'||! /^(?:0|[1-9]\d{0,5})(?:[.,]\d{1,3})?$/.test(value))throw Error('Cantitate nevalidă: maximum 3 zecimale, zero numai explicit.');
 const [a,b='']=value.split(/[.,]/);return Number(a)*1000+Number(b.padEnd(3,'0'));
}
const quantityText=v=>String(Math.floor(v/1000))+'.'+String(v%1000).padStart(3,'0');
export function warehouseEvidenceInput(mode,b,today=accountingDay()){
 if(!modes.includes(mode))throw Error('Mod nevalid.');
 const fields=mode==='pickpack'?['picked','packed','missing','damaged']:['accepted','rejected','unknown'];
 if(!exact(b,['order_id','order_revision','observed_on','reference','note',...fields,...(mode==='rma'?['event_id']:[])])||!uuid(b.order_id)||!uuid(b.order_revision)||mode==='rma'&&!uuid(b.event_id)||!validDueDate(b.observed_on)||b.observed_on>today)throw Error('Alege sursa curentă și data observată.');
 const q=Object.fromEntries(fields.map(k=>[k,warehouseQuantity(b[k])]));
 const total=mode==='pickpack'?q.picked+q.missing+q.damaged:q.accepted+q.rejected+q.unknown;
 if(mode==='pickpack'&&q.packed>q.picked||mode==='rma'&&total===0||total>999999999)throw Error('Cantitățile nu formează o observație validă.');
 return {data:{order_id:b.order_id,order_revision:b.order_revision,...(mode==='rma'?{event_id:b.event_id}:{}),observed_on:b.observed_on,reference:opaque(b.reference),note:noteText(b.note),...Object.fromEntries(fields.map(k=>[k,quantityText(q[k])]))},total};
}
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";

const rev=p=>"COALESCE((SELECT e.id FROM commercial_work_events e WHERE e.plan_id="+p+".id ORDER BY e.ordinal DESC LIMIT 1),"+p+".id)";
const archived=p=>"EXISTS(SELECT 1 FROM commercial_work_events a WHERE a.plan_id="+p+".id AND a.kind='archive')";
const active=e=>e+".kind='fulfill' AND NOT EXISTS(SELECT 1 FROM commercial_work_events z WHERE z.reversal_of="+e+".id)";
const orderCols="p.id,p.reference,p.product_id,p.product_name,p.sku,p.unit,p.quantity_milli,"+rev('p')+" AS revision,"+archived('p')+" AS archived,COALESCE((SELECT SUM(f.quantity_milli) FROM commercial_work_events f WHERE f.plan_id=p.id AND "+active('f')+"),0) AS fulfilled_milli";
const orderPublic=o=>({...o,archived:!!o.archived});
export const validWarehouseOrder=o=>!!o&&Number.isSafeInteger(o.quantity_milli)&&o.quantity_milli>=1&&o.quantity_milli<=999999999&&Number.isSafeInteger(o.fulfilled_milli)&&o.fulfilled_milli>=0&&o.fulfilled_milli<=o.quantity_milli;
export const validWarehouseEvent=(f,o,today=accountingDay())=>validWarehouseOrder(o)&&!!f&&Number.isSafeInteger(f.quantity_milli)&&f.quantity_milli>0&&f.quantity_milli<=o.quantity_milli&&f.quantity_milli<=o.fulfilled_milli&&validDueDate(f.observed_on)&&f.observed_on<=today;
const latest="NOT EXISTS(SELECT 1 FROM sales_warehouse_evidence n WHERE n.id=r.id AND n.revision>r.revision)";
const stale="NOT EXISTS(SELECT 1 FROM commercial_work_plans p WHERE p.id=r.order_id AND p.workspace_id=r.workspace_id AND p.client_id=r.client_id AND p.mode='orders' AND "+rev('p')+"=r.order_revision AND (r.event_id IS NOT NULL OR NOT "+archived('p')+") AND (r.event_id IS NULL OR EXISTS(SELECT 1 FROM commercial_work_events f WHERE f.id=r.event_id AND f.plan_id=p.id AND "+active('f')+")))";
const cols="r.id,r.mode,r.revision,r.data_json,r.source_json,r.created_at,"+stale+" AS source_stale";
const record=r=>({id:r.id,mode:r.mode,revision:r.revision,data:JSON.parse(r.data_json),source:JSON.parse(r.source_json),source_stale:!!r.source_stale,created_at:r.created_at});
const strict=(q,h,ks)=>h.ok([...q.keys()].every(k=>ks.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.');
const offset=(q,h)=>{const v=q.get('offset')??'0';h.ok(/^\d{1,5}$/.test(v)&&Number(v)<=10000,'Pagină nevalidă.');return Number(v)};
const page=(rows,off,map)=>({rows:rows.slice(0,L.page).map(map),next:rows.length>L.page?off+L.page:null});
export async function handleSalesWarehouseEvidence(req,env,u,h){
 const {pathname:p,searchParams:q}=new URL(req.url),m=req.method;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const sessionHash=await h.sha(h.tokenFrom(req)),sessionArgs=()=>[sessionHash,u.id,h.now(),u.workspace_id];
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS active WHERE '+ownerGuard,...sessionArgs()))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');};
 const reply=async(value,status=200)=>{await live();return h.json(value,status)};
 async function scopeFor(client){h.ok(segment(client),'Alege firma.');await h.checkClient(env,u,client);return [u.workspace_id,client]}
 async function order(scope,id){
  const o=await h.first(env,'SELECT '+orderCols+" FROM commercial_work_plans p WHERE p.workspace_id=? AND p.client_id=? AND p.id=? AND p.mode='orders'",...scope,id);
  if(!o)throw h.err(404,'Comandă inexistentă.');
  if(!validWarehouseOrder(o))throw h.err(409,'Cantități sursă nevalide.');return orderPublic(o);
 }
 async function current(scope,id){
  const r=await h.first(env,'SELECT '+cols+' FROM sales_warehouse_evidence r WHERE r.workspace_id=? AND r.client_id=? AND r.id=? AND '+latest,...scope,id);
  if(!r)throw h.err(404,'Fișă inexistentă.');return record(r);
 }
 await live();
 if(m==='GET'){
  strict(q,h,p===BASE?['client','mode','offset']:['client','offset']);const scope=await scopeFor(q.get('client')),off=offset(q,h);
  if(p===BASE){
   const mode=q.get('mode');h.ok(modes.includes(mode),'Alege tipul de fișă.');
   const pg=page(await h.all(env,'SELECT '+cols+' FROM sales_warehouse_evidence r WHERE r.workspace_id=? AND r.client_id=? AND r.mode=? AND '+latest+' ORDER BY r.id LIMIT ? OFFSET ?',...scope,mode,L.page+1,off),off,record);
   return reply({records:pg.rows,next:pg.next,limits:L});
  }
  if(p===BASE+'/orders'){
   const pg=page(await h.all(env,'SELECT '+orderCols+" FROM commercial_work_plans p WHERE p.workspace_id=? AND p.client_id=? AND p.mode='orders' ORDER BY p.id LIMIT ? OFFSET ?",...scope,L.page+1,off),off,orderPublic);
   return reply({orders:pg.rows,next:pg.next});
  }
  const ep=p.match(/^\/api\/sales-warehouse-evidence\/orders\/([a-f0-9-]{36})\/events$/);
  if(ep&&uuid(ep[1])){
   const o=await order(scope,ep[1]),pg=page(await h.all(env,'SELECT f.id,f.quantity_milli,f.observed_on FROM commercial_work_events f WHERE f.plan_id=? AND '+active('f')+' ORDER BY f.ordinal LIMIT ? OFFSET ?',o.id,L.page+1,off),off,x=>x);
   const again=await order(scope,o.id);if(o.revision!==again.revision)throw h.err(409,'Comanda s-a modificat.');
   if(pg.rows.some(f=>!validWarehouseEvent(f,o)))throw h.err(409,'Observație sursă nevalidă.');
   return reply({events:pg.rows,next:pg.next,order:o});
  }
  const [id,action,...rest]=p.slice(BASE.length+1).split('/');h.ok(uuid(id)&&!rest.length&&(!action||action==='history'),'Fișă nevalidă.');
  const r=await current(scope,id);if(!action)return reply({record:r});
  const pg=page(await h.all(env,'SELECT '+cols+' FROM sales_warehouse_evidence r WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY r.revision DESC LIMIT ? OFFSET ?',...scope,id,L.page+1,off),off,record);
  return reply({history:pg.rows,next:pg.next});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');strict(q,h,[]);await h.limit(req,env,'sales-warehouse-evidence-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,8192),create=p===BASE,match=p.match(/^\/api\/sales-warehouse-evidence\/([a-f0-9-]{36})\/revision$/);
 h.ok((create||match&&uuid(match[1]))&&exact(b,create?['client','mode','data','confirm']:['client','revision','data','confirm'])&&b.confirm===true,'Confirmă observația privată.');
 const scope=await scopeFor(b.client),id=create?h.uuid():match[1],prior=create?null:await current(scope,id),mode=create?b.mode:prior.mode,revision=create?0:b.revision;
 h.ok(modes.includes(mode)&&Number.isSafeInteger(revision)&&revision>=0&&revision<L.revisions,'Revizie nevalidă.');
 if(prior&&prior.revision!==revision)throw h.err(409,'Revizia s-a modificat.');
 let input;try{input=warehouseEvidenceInput(mode,b.data)}catch(e){throw h.err(400,e.message)}
 const {data,total}=input,eventId=data.event_id??null;
 if(prior&&(!data.note||prior.data.order_id!==data.order_id||(prior.data.event_id??null)!==eventId))throw h.err(400,'Sursa este fixă; consemnează motivul reviziei.');
 const o=await order(scope,data.order_id);
 if(o.revision!==data.order_revision||mode==='pickpack'&&o.archived)throw h.err(409,'Comanda nu mai este disponibilă la revizia aleasă.');
 let event=null;
 if(mode==='rma'){
  event=await h.first(env,'SELECT f.id,f.quantity_milli,f.observed_on FROM commercial_work_events f WHERE f.plan_id=? AND f.id=? AND '+active('f'),o.id,eventId);
  if(!event)throw h.err(409,'Observația de livrare declarată nu mai este activă.');
  if(!validWarehouseEvent(event,o))throw h.err(409,'Observație sursă nevalidă.');
  if(data.observed_on<event.observed_on)throw h.err(400,'Inspecția nu poate preceda observația sursă.');
 }
 if(total>(event?.quantity_milli??o.quantity_milli))throw h.err(400,'Cantitatea depășește sursa declarată.');
 const source={order_id:o.id,order_revision:o.revision,reference:o.reference,product_id:o.product_id,product_name:o.product_name,sku:o.sku,unit:o.unit,quantity_milli:o.quantity_milli,fulfilled_milli:o.fulfilled_milli,event_id:eventId,event_quantity_milli:event?.quantity_milli??null,event_observed_on:event?.observed_on??null};
 const cap=create?" AND (SELECT COUNT(*) FROM sales_warehouse_evidence r WHERE r.workspace_id=? AND r.client_id=? AND r.mode=? AND r.revision=1)<?":"";
 const sourceGuard="EXISTS(SELECT 1 FROM commercial_work_plans p WHERE p.id=? AND p.workspace_id=? AND p.client_id=? AND p.mode='orders' AND "+rev('p')+"=? AND "+(eventId===null?"NOT "+archived('p')+" AND p.quantity_milli>=?":"EXISTS(SELECT 1 FROM commercial_work_events f WHERE f.plan_id=p.id AND f.id=? AND "+active('f')+" AND f.quantity_milli>=? AND f.observed_on<=?)")+")";
 const query="INSERT INTO sales_warehouse_evidence(id,revision,workspace_id,client_id,mode,order_id,order_revision,event_id,total_milli,data_json,source_json,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE "+ownerGuard+" AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?) AND COALESCE((SELECT MAX(r.revision) FROM sales_warehouse_evidence r WHERE r.id=? AND r.workspace_id=? AND r.client_id=? AND r.mode=?),0)=?"+cap+" AND "+sourceGuard+" RETURNING id,revision";
 let result;try{
 result=await env.DB.batch([h.sql(env,query,id,revision+1,...scope,mode,o.id,o.revision,eventId,total,JSON.stringify(data),JSON.stringify(source),u.id,...sessionArgs(),...scope,id,...scope,mode,revision,...(create?[...scope,mode,L.records_per_mode]:[]),o.id,...scope,o.revision,...(eventId===null?[total]:[eventId,total,data.observed_on])),
 h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,create?'sales_warehouse_evidence.created':'sales_warehouse_evidence.revised',id)]);
 }catch(e){if(/sales_warehouse_evidence_guard|UNIQUE constraint failed/.test(String(e.message)))throw h.err(409,'Fișă existentă ori sursă modificată.');throw e}
 if(!result[0]?.results?.[0])throw h.err(409,'Sursa, sesiunea, revizia ori limita s-a modificat.');
 const inserted=await h.first(env,'SELECT '+cols+' FROM sales_warehouse_evidence r WHERE r.workspace_id=? AND r.client_id=? AND r.id=? AND r.revision=?',...scope,id,revision+1);
 if(!inserted)throw h.err(409,'Revizia nu mai este disponibilă.');
 return reply({record:record(inserted)},201);
}
