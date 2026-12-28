import {quantityMilli} from './stock-work.js';
import {validDueDate,accountingDay} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';
export const COMMERCIAL_PLAN_CURRENCIES=['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN'];
const modes=new Set(['orders','prices']),plansLimit=100,eventLimit=100;
const uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const clean=(v,n)=>typeof v==='string'&&v.trim()&&v.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v)?v.trim():null;
const key=v=>v.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const allowed=(b,k)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(x=>k.includes(x));
export function commercialMinor(v){
 if(typeof v!=='string'||!/^(0|[1-9]\d{0,7})([.,]\d{1,2})?$/.test(v))throw Error('Preț nevalid: maximum 8 cifre întregi și 2 zecimale.');
 const [a,b='']=v.split(/[.,]/);return Number(a)*100+Number(b.padEnd(2,'0'));
}
const positiveQty=v=>{const n=quantityMilli(v);if(n<=0)throw Error('Cantitatea trebuie să fie pozitivă.');return n};
const safe=n=>{if(n<0n||n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Valoarea depășește limita exactă.');return Number(n)};
const halfUp=(n,d)=>(2n*n+d)/(2n*d);
export function commercialTotal(quantity,unitPrice){
 if(!Number.isSafeInteger(quantity)||quantity<=0||!Number.isSafeInteger(unitPrice)||unitPrice<0)throw Error('Cantitate sau preț nevalid.');
 return safe(halfUp(BigInt(quantity)*BigInt(unitPrice),1000n));
}
export function simulatePlanPrice(plan,qty,date){
 if(plan.mode!=='prices'||plan.archived||!validDueDate(date)||date<plan.valid_from||date>plan.valid_until)throw Error('Alege un plan activ și o dată în intervalul de valabilitate.');
 const quantity_milli=positiveQty(qty),gross_minor=commercialTotal(quantity_milli,plan.unit_price_minor);
 if(!['none','bps','fixed'].includes(plan.discount_kind)||!Number.isSafeInteger(plan.discount_value)||plan.discount_value<0||plan.discount_kind==='bps'&&plan.discount_value>10000||plan.discount_kind==='none'&&plan.discount_value!==0)throw Error('Reducere nevalidă.');
 const discount_minor=plan.discount_kind==='bps'?safe(halfUp(BigInt(gross_minor)*BigInt(plan.discount_value),10000n)):plan.discount_kind==='fixed'?plan.discount_value:0;
 if(discount_minor>gross_minor)throw Error('Reducerea fixă totală depășește valoarea estimată.');
 return {plan_id:plan.id,date,quantity_milli,unit:plan.unit,currency:plan.currency,unit_price_minor:plan.unit_price_minor,gross_minor,discount_minor,net_minor:gross_minor-discount_minor};
}
export function projectCommercialPlan(p,events){
 const reversed=new Set(events.filter(x=>x.kind==='reverse').map(x=>x.reversal_of));
 const fulfilled_milli=events.filter(x=>x.kind==='fulfill'&&!reversed.has(x.id)).reduce((n,x)=>n+x.quantity_milli,0);
 const archived=events.some(x=>x.kind==='archive'),revision=events.at(-1)?.id||p.id;
 if(p.mode==='orders'&&(!Number.isSafeInteger(fulfilled_milli)||fulfilled_milli<0||fulfilled_milli>p.quantity_milli))throw Error('Istoric cantitativ nevalid.');
 return {...p,archived,revision,event_count:events.length,fulfilled_milli:p.mode==='orders'?fulfilled_milli:null,remaining_milli:p.mode==='orders'?p.quantity_milli-fulfilled_milli:null,total_minor:p.mode==='orders'?commercialTotal(p.quantity_milli,p.unit_price_minor):null};
}
const scope='workspace_id=? AND client_id=? AND mode=?';
const planProjectionSQL="SELECT p.*,coalesce((SELECT e.id FROM commercial_work_events e WHERE e.plan_id=p.id ORDER BY e.ordinal DESC LIMIT 1),p.id) AS revision,(SELECT count(*) FROM commercial_work_events e WHERE e.plan_id=p.id) AS event_count,EXISTS(SELECT 1 FROM commercial_work_events e WHERE e.plan_id=p.id AND e.kind='archive') AS archived,coalesce((SELECT sum(e.quantity_milli) FROM commercial_work_events e WHERE e.plan_id=p.id AND e.kind='fulfill' AND NOT EXISTS(SELECT 1 FROM commercial_work_events r WHERE r.reversal_of=e.id)),0) AS fulfilled_milli,CASE WHEN p.estimate_id IS NULL THEN NULL ELSE EXISTS(SELECT 1 FROM commercial_drafts d WHERE d.id=p.estimate_id AND d.workspace_id=p.workspace_id AND d.client_id=p.client_id AND d.revision=p.estimate_revision AND d.archived_at IS NULL) END AS estimate_current FROM commercial_work_plans p";
const projection=p=>({...p,archived:!!p.archived,fulfilled_milli:p.mode==='orders'?p.fulfilled_milli:null,remaining_milli:p.mode==='orders'?p.quantity_milli-p.fulfilled_milli:null,total_minor:p.mode==='orders'?commercialTotal(p.quantity_milli,p.unit_price_minor):null});
export async function handleCommercialPlansWork(req,env,u,h){
 const url=new URL(req.url),base='/api/commercial-plans-work';if(url.pathname!==base)return null;h.accountant(u);
 const m=req.method,today=accountingDay();let b;
 if(m==='GET'){const q=url.searchParams;h.ok([...q.keys()].every(k=>['client','mode','plan'].includes(k)&&q.getAll(k).length===1)&&q.has('client')&&q.has('mode'),'Alege firma și modul.');b={client:q.get('client'),mode:q.get('mode'),plan:q.get('plan')||''}}
 else if(m==='POST'&&!url.search){await h.limit(req,env,'commercial-work-'+u.workspace_id);b=await readBoundedJSON(req,h.err,8192)}else throw h.err(405,'Metodă nepermisă.');
 h.ok(typeof b?.client==='string'&&b.client.length>0&&b.client.length<=128&&modes.has(b.mode),'Alege firma și modul.');await h.checkClient(env,u,b.client);
 const args=[u.workspace_id,b.client,b.mode],common=['client','mode','action','confirm'],session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
 const find=async id=>{h.ok(uuid(id),'Alege planul.');const p=await h.first(env,planProjectionSQL+' WHERE p.id=? AND p.workspace_id=? AND p.client_id=? AND p.mode=?',id,...args);if(!p)throw h.err(404,'Plan inexistent.');return projection(p)};
 const getEvents=async id=>{const e=await h.all(env,'SELECT * FROM commercial_work_events WHERE plan_id=? ORDER BY ordinal LIMIT 101',id);if(e.length>eventLimit)throw h.err(409,'Prea multe observații.');return e};
 if(m==='GET'){
  const products=await h.all(env,'SELECT id,name,sku,unit FROM stock_products WHERE workspace_id=? AND client_id=? ORDER BY sku_key LIMIT 101',u.workspace_id,b.client);
  const estimates=b.mode==='orders'?await h.all(env,'SELECT id,title,revision FROM commercial_drafts WHERE workspace_id=? AND client_id=? AND archived_at IS NULL ORDER BY created_at DESC,id LIMIT 51',u.workspace_id,b.client):[];
  const plans=await h.all(env,planProjectionSQL+' WHERE p.workspace_id=? AND p.client_id=? AND p.mode=? ORDER BY p.created_at DESC,p.id LIMIT 101',...args);
  if(products.length>100||estimates.length>50||plans.length>plansLimit)throw h.err(409,'Limita registrului a fost depășită.');
  const plan=b.plan?await find(b.plan):null,events=plan?await getEvents(plan.id):[];
  return h.json({today,products,estimates,plans:plans.map(projection),detail:plan?{plan,events}:null,limits:{plans:plansLimit,events:eventLimit}});
 }
 h.ok(b.confirm===true&&['create','fulfill','reverse','archive','simulate'].includes(b.action),'Confirmă operațiunea.');
 const id=h.uuid(),sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const fail=e=>{throw h.err(400,e.message)};
 const audit=event=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,id);
 if(b.action==='create'){
  const order=b.mode==='orders',partner=clean(b.partner,160),reference=clean(b.reference,100);
  h.ok(allowed(b,[...common,'partner','reference','product_id','unit_price','currency',...(order?['quantity','due_on','estimate_id']:['valid_from','valid_until','discount_kind','discount_value'])])&&partner&&reference&&uuid(b.product_id)&&COMMERCIAL_PLAN_CURRENCIES.includes(b.currency),'Completează partenerul, referința, articolul și moneda.');
  let price,qty=null,discount=null;
  try{price=commercialMinor(b.unit_price);if(order){qty=positiveQty(b.quantity);commercialTotal(qty,price)}else if(b.discount_kind==='none'){if(b.discount_value!==''&&b.discount_value!=null)throw Error('Fără reducere: lasă valoarea goală.');discount=0}else if(b.discount_kind==='bps'){if(typeof b.discount_value!=='string'||!/^\d{1,5}$/.test(b.discount_value)||Number(b.discount_value)>10000)throw Error('Reducere în puncte de bază: 0–10000.');discount=Number(b.discount_value)}else if(b.discount_kind==='fixed')discount=commercialMinor(b.discount_value);else throw Error('Alege tipul de reducere.')}catch(e){fail(e)}
  h.ok(order?validDueDate(b.due_on):validDueDate(b.valid_from)&&validDueDate(b.valid_until)&&b.valid_from<=b.valid_until,'Alege datele explicite.');
  const product=await h.first(env,'SELECT id,name,sku,unit FROM stock_products WHERE id=? AND workspace_id=? AND client_id=?',b.product_id,u.workspace_id,b.client);if(!product)throw h.err(404,'Articol inexistent.');
  let est=null;if(order&&b.estimate_id){h.ok(uuid(b.estimate_id),'Ciornă nevalidă.');est=await h.first(env,'SELECT id,title,revision FROM commercial_drafts WHERE id=? AND workspace_id=? AND client_id=? AND archived_at IS NULL',b.estimate_id,u.workspace_id,b.client);if(!est)throw h.err(404,'Ciornă inexistentă.')}
  const estimateGuard=est?' AND EXISTS(SELECT 1 FROM commercial_drafts d WHERE d.id=? AND d.workspace_id=s.workspace_id AND d.client_id=s.client_id AND d.revision=? AND d.archived_at IS NULL)':'';
  // Explicit single partner/item/currency rule: overlapping active price proposals would make their validity ambiguous.
  const overlap=order?'':' AND NOT EXISTS(SELECT 1 FROM commercial_work_plans p WHERE p.workspace_id=s.workspace_id AND p.client_id=s.client_id AND p.mode=\'prices\' AND p.product_id=s.id AND p.partner_key=? AND p.currency=? AND p.valid_from<=? AND p.valid_until>=? AND NOT EXISTS(SELECT 1 FROM commercial_work_events e WHERE e.plan_id=p.id AND e.kind=\'archive\'))';
  const stmt=h.sql(env,'INSERT INTO commercial_work_plans(id,workspace_id,client_id,mode,partner,partner_key,reference,product_id,product_name,sku,unit,currency,unit_price_minor,quantity_milli,due_on,estimate_id,estimate_title,estimate_revision,valid_from,valid_until,discount_kind,discount_value,created_by) SELECT ?,?,?,?,?,?,?,s.id,s.name,s.sku,s.unit,?,?,?,?,?,?,?,?,?,?,?,? FROM stock_products s WHERE s.id=? AND s.workspace_id=? AND s.client_id=? AND '+session+' AND (SELECT count(*) FROM commercial_work_plans p WHERE p.workspace_id=s.workspace_id AND p.client_id=s.client_id AND p.mode=?)<?'+estimateGuard+overlap,id,u.workspace_id,b.client,b.mode,partner,key(partner),reference,b.currency,price,qty,order?b.due_on:null,est?.id||null,est?.title||null,est?.revision||null,order?null:b.valid_from,order?null:b.valid_until,order?null:b.discount_kind,discount,u.id,product.id,u.workspace_id,b.client,...sa,b.mode,plansLimit,...(est?[est.id,est.revision]:[]),...(order?[]:[key(partner),b.currency,b.valid_until,b.valid_from]));
  await env.DB.batch([stmt,audit('commercial_work.created')]);
  if(!await h.first(env,'SELECT id FROM commercial_work_plans WHERE id=? AND '+scope,id,...args))throw h.err(409,'Sesiunea, sursa sau planul s-au modificat, limita a fost atinsă ori perioada se suprapune. Reîncarcă.');
  return h.json({id,revision:id},201);
 }
 const plan=await find(b.plan);
 if(b.action==='simulate'){
  h.ok(allowed(b,[...common,'plan','revision','quantity','date'])&&b.mode==='prices','Simulare nevalidă.');
  if(plan.revision!==b.revision)throw h.err(409,'Planul s-a modificat. Reîncarcă.');
  let result;try{result=simulatePlanPrice(plan,b.quantity,b.date)}catch(e){fail(e)}return h.json({result});
 }
 h.ok(uuid(b.revision),'Reîncarcă planul.');
 if(plan.archived||plan.revision!==b.revision||plan.event_count>=eventLimit)throw h.err(409,'Planul a fost modificat, arhivat sau limita a fost atinsă.');
 let qty=null,date=null,reference=null,reversal=null,reason=null;
 if(b.action==='fulfill'){
  h.ok(allowed(b,[...common,'plan','revision','quantity','observed_on','reference'])&&b.mode==='orders'&&validDueDate(b.observed_on)&&b.observed_on<=today&&(reference=clean(b.reference,120)),'Declară data, referința și cantitatea.');
  try{qty=positiveQty(b.quantity)}catch(e){fail(e)}
  if(qty>plan.remaining_milli)throw h.err(400,'Cantitatea observată depășește restul declarat.');date=b.observed_on;
 }else if(b.action==='reverse'){
  h.ok(allowed(b,[...common,'plan','revision','entry_id','reason'])&&b.mode==='orders'&&uuid(b.entry_id)&&(reason=clean(b.reason,180)),'Alege observația și motivul.');
  const events=await getEvents(plan.id),target=events.find(x=>x.id===b.entry_id&&x.kind==='fulfill');
  if(!target||events.some(x=>x.reversal_of===target.id))throw h.err(409,'Observația nu mai este activă.');reversal=target.id;
 }else{
  h.ok(allowed(b,[...common,'plan','revision','reason'])&&(reason=clean(b.reason,180)),'Introdu motivul arhivării.');
 }
 const stmt=h.sql(env,'INSERT INTO commercial_work_events(id,plan_id,ordinal,kind,quantity_milli,observed_on,reference,reversal_of,reason,created_by) SELECT ?,p.id,?,?,?,?,?,?,?,? FROM commercial_work_plans p WHERE p.id=? AND p.workspace_id=? AND p.client_id=? AND p.mode=? AND '+session+' AND coalesce((SELECT e.id FROM commercial_work_events e WHERE e.plan_id=p.id ORDER BY ordinal DESC LIMIT 1),p.id)=? AND NOT EXISTS(SELECT 1 FROM commercial_work_events e WHERE e.plan_id=p.id AND e.kind=\'archive\')',id,plan.event_count+1,b.action,qty,date,reference,reversal,reason,u.id,plan.id,...args,...sa,b.revision);
 try{await env.DB.batch([stmt,audit('commercial_work.'+b.action)])}catch(e){if(/UNIQUE constraint failed: commercial_work_events/.test(e.message))throw h.err(409,'Istoricul s-a modificat. Reîncarcă.');throw e}
 if(!await h.first(env,'SELECT id FROM commercial_work_events WHERE id=? AND plan_id=?',id,plan.id))throw h.err(409,'Sesiunea sau planul s-au modificat. Reîncarcă.');
 return h.json({id,revision:id},201);
}
