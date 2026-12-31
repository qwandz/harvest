import {liveOwner} from './close-studio.js';
import {readBoundedJSON} from './request-limits.js';
import {validPeriod} from './workflow.js';
import {ACTIVITIES} from './trade-pages.js';
const LIMIT=500,uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const digits=v=>String(v??'').toUpperCase().replace(/\s/g,'').replace(/^RO/,'').replace(/^0+/,''),ref=v=>String(v??'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const cents=n=>typeof n==='number'&&Number.isFinite(n)&&Number.isSafeInteger(Math.round(n*100))?Math.round(n*100):null;
const GOODS=/^(301|302|303|345|371|381|601|602|607|608)/;
/** Sales and goods come from documents only. Platform statements check them and never add to them. */
export function tradeMonth({documents,settlements,clientCui,period}){
 const sales=[],goods=[],left=[],orders=[],byNumber=new Map(),me=digits(clientCui),skip=(d,x,reason)=>left.push({id:d.id,name:x?.number||d.name,date:x?.date||'',reason});
 for(const d of documents){
  const x=d.data;if(!x)continue;const base={id:d.id,name:x.number||d.name,date:x.date};
  const mine=d.kind==='z'||d.kind==='invoice'&&digits(x.seller?.cui)===me;
  if(d.kind==='invoice'&&!mine&&digits(x.buyer?.cui)!==me){skip(d,x,'party');continue}
  if(x.currency!=='RON'){skip(d,x,'currency');continue}
  if(d.kind==='invoice'&&(x.creditNote||x.invoiceTypeCode&&String(x.invoiceTypeCode)!=='380')){skip(d,x,'special');continue}
  const net=cents(x.net);
  if(mine){if(net===null){skip(d,x,'net');continue}sales.push({...base,kind:d.kind,amount:net});if(d.kind==='invoice')byNumber.set(ref(x.number),{id:d.id,total:cents(x.total)});continue}
  const lines=Array.isArray(x.lines)?x.lines:[];
  if(!lines.length||lines.some(l=>!l.account||cents(l.net)===null)){skip(d,x,'account');continue}
  const amount=lines.filter(l=>GOODS.test(String(l.account))).reduce((n,l)=>n+cents(l.net),0);if(amount)goods.push({...base,kind:d.kind,party:x.seller?.name||'',amount});
 }
 const platforms=settlements.map(s=>{
  const t=s.totals;for(const r of s.rows){if(String(r.date).slice(0,7)!==period||!r.gross_cents)continue;const doc=r.order_ref&&byNumber.get(ref(r.order_ref));orders.push({channel:s.channel,order:r.order_ref||r.source_id,date:r.date,gross:r.gross_cents,document:doc?.id||null,difference:doc&&doc.total!==null?doc.total-r.gross_cents:null})}
  return {id:s.id,channel:s.channel,reference:s.reference,gross:t.gross_cents,refunds:t.refund_cents,fees:t.fee_cents,net:t.expected_cents,bank:s.bank_cents,difference:s.bank_cents===null?null:s.bank_cents-t.expected_cents};
 });
 const sum=l=>l.reduce((n,x)=>n+x.amount,0);
 return {period,sales,goods,left,platforms,orders,totals:{sales:sum(sales),goods:sum(goods),difference:sum(sales)-sum(goods),z_and_invoices:sales.some(s=>s.kind==='z')&&sales.some(s=>s.kind==='invoice')}};
}
export async function handleTrade(req,env,u,h){
 const url=new URL(req.url),p=url.pathname;if(p!=='/api/firm-activities'&&p!=='/api/trade-month')return null;await liveOwner(req,env,u,h);
 if(p==='/api/trade-month'){
  if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');const client=url.searchParams.get('client'),period=url.searchParams.get('period');h.ok(uuid(client)&&validPeriod(period),'Alege firma și luna.');
  const c=await h.checkClient(env,u,client),s=[u.workspace_id,client],read=v=>{try{return JSON.parse(v)}catch{return null}};
  const [docs,sets]=await Promise.all([
   h.all(env,"SELECT id,name,kind,data FROM documents WHERE workspace_id=? AND client_id=? AND kind IN ('invoice','receipt','z') AND status IN ('approved','exported') AND CASE WHEN json_valid(data) THEN substr(json_extract(data,'$.date'),1,7) END=? ORDER BY json_extract(data,'$.date'),id LIMIT "+(LIMIT+1),...s,period),
   h.all(env,"SELECT s.id,s.channel,s.reference,s.totals_json,s.rows_json,(SELECT json_extract(e.comparison_json,'$.bank_cents') FROM channel_settlement_events e WHERE e.workspace_id=s.workspace_id AND e.client_id=s.client_id AND e.statement_id=s.id AND e.kind='comparison' ORDER BY e.revision DESC LIMIT 1) AS bank_cents FROM channel_settlement_statements s WHERE s.workspace_id=? AND s.client_id=? AND s.currency='RON' AND EXISTS(SELECT 1 FROM json_each(s.rows_json) r WHERE substr(json_extract(r.value,'$.date'),1,7)=?) ORDER BY s.created_at LIMIT 101",...s,period)]);
  if(docs.length>LIMIT||sets.length>100)throw h.err(409,'Peste 500 de documente în lună: nu calculăm o marjă parțială.');
  return h.json(tradeMonth({period,clientCui:c.cui,documents:docs.map(d=>({...d,data:read(d.data)})),settlements:sets.map(x=>({...x,totals:read(x.totals_json),rows:read(x.rows_json)||[]}))}));
 }
 const list=async()=>({activities:Object.fromEntries((await h.all(env,'SELECT client_id,version,retail,production,online FROM firm_activities a WHERE workspace_id=? AND version=(SELECT max(version) FROM firm_activities b WHERE b.client_id=a.client_id)',u.workspace_id)).map(({client_id,...r})=>[client_id,r]))});
 if(req.method==='GET')return h.json(await list());if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'firm-activities-'+u.workspace_id);const b=await readBoundedJSON(req,h.err,2000);
 h.ok(uuid(b?.client)&&Number.isInteger(b.version)&&b.confirm===true&&Object.keys(ACTIVITIES).every(k=>typeof b[k]==='boolean'),'Alege firma și activitățile.');await h.checkClient(env,u,b.client);
 try{await env.DB.batch([h.sql(env,'INSERT INTO firm_activities(workspace_id,client_id,version,retail,production,online,actor) VALUES(?,?,?,?,?,?,?)',u.workspace_id,b.client,b.version+1,+b.retail,+b.production,+b.online,u.id),h.audit(env,u,'firm_activities.saved',b.client,Object.keys(ACTIVITIES).filter(k=>b[k]).join(', '))])}
 catch(e){if(/firm_activity_guard|UNIQUE constraint|CHECK constraint/.test(String(e.message)))throw h.err(409,'Activitățile s-au schimbat între timp. Reîncarcă.');throw e}
 return h.json(await list(),201);
}
