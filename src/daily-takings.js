import {liveOwner} from './close-studio.js';
import {summarizeZEvidence} from './z-evidence.js';
import {exactGross} from './counterparty-register.js';
import {validPeriod} from './workflow.js';
const DOC_LIMIT=500;
const cents=v=>{if(typeof v!=='number')return null;const x=exactGross(v,'RON');return x.issue?null:x.cents};
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
/** A bank credit that looks like a card payout. Only a hint: the accountant sees each row. */
export const cardPayout=r=>r.cents>0&&/\b(pos|e-?pos|card|carduri|acceptare|comerciant|merchant|decontare (card|pos))\b/.test(norm(r.description)+' '+norm(r.reference));
/** Exports of the same account overlap; two equal payments inside one export are still two payments. */
export function distinctRows(statements,period){
 const best=new Map();
 for(const s of statements){const here=new Map();for(const r of s.rows){if(String(r.date).slice(0,7)!==period)continue;const k=JSON.stringify([norm(s.account),r.date,r.cents,norm(r.reference),norm(r.description)]);here.set(k,[...(here.get(k)||[]),r])}for(const [k,v] of here)if(v.length>(best.get(k)?.length||0))best.set(k,v)}
 return [...best.values()].flat();
}
export function compareTakings({period,docs,cash,statements,settlements}){
 const byId=new Map(docs.map(d=>[d.id,d])),days=new Map(),skipped=[],day=d=>{if(!days.has(d))days.set(d,{date:d,z:0,z_cash:0,z_card:0,z_other:0,cash:0,pos:0,split:true});return days.get(d)};
 for(const s of summarizeZEvidence(docs,period).sources){
  const d=byId.get(s.id)?.data;
  // Only checked, unambiguous reports are money; the rest are listed, never guessed.
  if(s.cents==null||s.flags.some(f=>f!=='dossier_mismatch')){if(byId.get(s.id)?.status!=='rejected')skipped.push({id:s.id,name:s.name||'',date:s.date||null});continue}
  const x=day(d.date),parts=[cents(d.cash),cents(d.card),cents(d.other)??0];x.z+=s.cents;
  if(parts[0]===null||parts[1]===null||parts[0]+parts[1]+parts[2]!==s.cents)x.split=false;
  x.z_cash+=parts[0]||0;x.z_card+=parts[1]||0;x.z_other+=parts[2];
 }
 for(const e of cash){if(e.direction!=='in')continue;if(e.kind==='cash')day(e.entry_date).cash+=e.amount;if(e.kind==='pos')day(e.entry_date).pos+=e.amount}
 const rows=[...days.values()].sort((a,b)=>a.date<b.date?-1:1).map(x=>({...x,cash_difference:x.z&&x.split?x.cash-x.z_cash:null,pos_difference:x.z&&x.split?x.pos-x.z_card:null}));
 const sum=k=>rows.reduce((n,x)=>n+x[k],0),payouts=distinctRows(statements,period).filter(cardPayout),bank=payouts.reduce((n,r)=>n+r.cents,0);
 const platforms=settlements.map(s=>({id:s.id,channel:s.channel,reference:s.reference,gross:s.totals.gross_cents,fees:s.totals.fee_cents,refunds:s.totals.refund_cents,adjustments:s.totals.adjustment_cents,net:s.totals.expected_cents,bank:s.bank_cents,sales:s.totals.gross_cents-s.totals.refund_cents,difference:s.bank_cents===null?null:s.bank_cents-s.totals.expected_cents}));
 return {period,days:rows,skipped,totals:{z:sum('z'),z_cash:sum('z_cash'),z_card:sum('z_card'),z_other:sum('z_other'),cash:sum('cash'),pos:sum('pos'),bank_card:bank,bank_rows:payouts.length,
   // What the card terminal sold but the bank has not shown yet: fee plus days still on the way.
   card_open:sum('z_card')-bank,platform_sales:platforms.reduce((n,p)=>n+p.sales,0),platform_fees:platforms.reduce((n,p)=>n+p.fees,0),platform_net:platforms.reduce((n,p)=>n+p.net,0)},
  payouts:payouts.slice(0,60).map(r=>({date:r.date,cents:r.cents,description:String(r.description||r.reference||'').slice(0,120)})),platforms};
}
export async function handleDailyTakings(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/daily-takings')return null;await liveOwner(req,env,u,h);if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const client=url.searchParams.get('client'),period=url.searchParams.get('period');h.ok(client&&client.length<=80&&validPeriod(period),'Alege firma și luna.');await h.checkClient(env,u,client);
 const s=[u.workspace_id,client];
 const [docs,cash,statements,settlements]=await Promise.all([
  h.all(env,`SELECT d.id,d.kind,d.status,substr(d.name,1,120) AS name,d.intake_period,d.duplicate_key,CASE WHEN length(CAST(d.data AS BLOB))<=16384 THEN d.data END AS data,(SELECT count(*) FROM documents x WHERE x.workspace_id=d.workspace_id AND x.client_id=d.client_id AND x.kind='z' AND x.duplicate_key=d.duplicate_key) AS identity_count FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='z' AND (d.intake_period=? OR CASE WHEN json_valid(d.data) THEN substr(json_extract(d.data,'$.date'),1,7) END=?) LIMIT ?`,...s,period,period,DOC_LIMIT+1),
  h.all(env,'SELECT e.entry_date,e.direction,e.amount,e.kind FROM cash_work_entries e JOIN cash_workbooks b ON b.id=e.book_id WHERE b.workspace_id=? AND b.client_id=? AND b.period=? AND e.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM cash_work_entries r WHERE r.reversal_of=e.id)',...s,period),
  h.all(env,'SELECT account,rows FROM bank_statements WHERE workspace_id=? AND client_id=? AND date_from<=? AND date_to>=? ORDER BY id LIMIT 61',...s,period+'-31',period+'-01'),
  h.all(env,`SELECT s.id,s.channel,s.reference,s.totals_json,(SELECT json_extract(e.comparison_json,'$.bank_cents') FROM channel_settlement_events e WHERE e.workspace_id=s.workspace_id AND e.client_id=s.client_id AND e.statement_id=s.id AND e.kind='comparison' ORDER BY e.revision DESC LIMIT 1) AS bank_cents FROM channel_settlement_statements s WHERE s.workspace_id=? AND s.client_id=? AND s.currency='RON' AND EXISTS(SELECT 1 FROM json_each(s.rows_json) r WHERE substr(json_extract(r.value,'$.date'),1,7)=?) ORDER BY s.created_at LIMIT 101`,...s,period)]);
 if(docs.length>DOC_LIMIT||statements.length>60||settlements.length>100)throw h.err(409,'Prea multe surse pentru o singură lună. Verifică extrasele dublate.');
 const read=v=>{try{const x=JSON.parse(v);return x&&typeof x==='object'?x:null}catch{return null}};
 return h.json(compareTakings({period,docs:docs.map(d=>({...d,data:read(d.data)})),cash,statements:statements.map(x=>({account:x.account,rows:read(x.rows)||[]})),settlements:settlements.map(x=>({...x,totals:read(x.totals_json)}))}));
}
