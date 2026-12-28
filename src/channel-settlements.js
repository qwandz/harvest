import Papa from 'papaparse';
import {readBoundedJSON} from './request-limits.js';
import {validDueDate} from './workflow.js';
import {bankStatementHash,bankStoredTotals} from './bank-coverage-controls.js';

const BASE='/api/channel-settlements';
export const CHANNEL_SETTLEMENT_LIMITS=Object.freeze({bytes:96*1024,rows:100,page:25,statements:500,history:100,bank_rows:10});
export const CHANNEL_SETTLEMENT_CURRENCIES=Object.freeze(['RON','EUR','USD','GBP','CHF','PLN','CZK','SEK','NOK','DKK','CAD','AUD','NZD']);
export const CHANNEL_SETTLEMENT_DECISIONS=Object.freeze({investigate:'De investigat',request_evidence:'De solicitat dovezi',reviewed:'Revizuit intern'});
export const CHANNEL_SETTLEMENT_HEADERS=Object.freeze({
 courier:'source_id;date;order_ref;awb;gross_cod;fee;refund;adjustment',
 marketplace:'source_id;date;order_ref;gross;commission;refund;other_fee'
});
const L=CHANNEL_SETTLEMENT_LIMITS,MAX=100_000_000_000n,keys=['gross_cents','fee_cents','refund_cents','adjustment_cents','expected_cents'];
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const shape=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>ks.includes(k));
const text=(x,max,optional=false)=>{
 if(typeof x!=='string'||x.length>max||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x)||!optional&&!x.trim())throw Error('Referință lipsă, nevalidă sau prea lungă.');
 return x.trim();
};
export function channelMinor(value,signed=false){
 if(typeof value!=='string')throw Error('Sumă nevalidă.');
 const s=value.trim();
 if(!(signed?/^(?:0(?:\.0{1,2})?|[+-]\d{1,10}(?:\.\d{1,2})?)$/:/^\d{1,10}(?:\.\d{1,2})?$/).test(s))throw Error('Introdu suma explicită, cu punct zecimal și semn explicit numai pentru ajustări.');
 const [whole,part='']=s.replace(/^[+-]/,'').split('.');
 const n=(BigInt(whole)*100n+BigInt(part.padEnd(2,'0')))*(s.startsWith('-')?-1n:1n);
 if(n>MAX||n< -MAX)throw Error('Sumă prea mare.');
 return Number(n);
}
export function parseChannelCSV(kind,raw){
 if(!Object.hasOwn(CHANNEL_SETTLEMENT_HEADERS,kind)||typeof raw!=='string'||new TextEncoder().encode(raw).length>L.bytes)throw Error('Format necunoscut sau CSV prea mare.');
 const parsed=Papa.parse(raw.replace(/^\uFEFF/,''),{delimiter:';',skipEmptyLines:true,dynamicTyping:false});
 const expected=CHANNEL_SETTLEMENT_HEADERS[kind].split(';'),[header,...records]=parsed.data;
 if(parsed.errors.length||!header||header.length!==expected.length||header.some((x,i)=>x!==expected[i])||!records.length||records.length>L.rows)throw Error('Antet CSV exact obligatoriu; maximum 100 poziții.');
 const totalKeys=kind==='marketplace'?[...keys,'commission_cents','other_fee_cents']:keys;
 const seen=new Set(),rows=[],totals=Object.fromEntries(totalKeys.map(k=>[k,0]));
 for(let i=0;i<records.length;i++){
  try{
   const r=records[i];if(r.length!==expected.length)throw Error('Număr de coloane greșit.');
   const source_id=text(r[0],120),date=r[1],order_ref=text(r[2],120,true);
   if(seen.has(source_id)||!validDueDate(date))throw Error('Identitate duplicată sau dată invalidă.');
   seen.add(source_id);
   let awb=null,gross_cents,fee_cents,refund_cents,adjustment_cents=0,commission_cents=null,other_fee_cents=null;
   if(kind==='courier'){
    awb=text(r[3],120,true);
    gross_cents=channelMinor(r[4]);fee_cents=channelMinor(r[5]);refund_cents=channelMinor(r[6]);adjustment_cents=channelMinor(r[7],true);
   }else{
    gross_cents=channelMinor(r[3]);commission_cents=channelMinor(r[4]);refund_cents=channelMinor(r[5]);other_fee_cents=channelMinor(r[6]);fee_cents=commission_cents+other_fee_cents;
   }
   if(!gross_cents&&!fee_cents&&!refund_cents&&!adjustment_cents)throw Error('Poziție fără valoare.');
   const expected_cents=gross_cents-fee_cents-refund_cents+adjustment_cents;
   const row={source_id,date,order_ref,awb,gross_cents,fee_cents,refund_cents,adjustment_cents,expected_cents,commission_cents,other_fee_cents};
   rows.push(row);
   for(const k of totalKeys){
    const total=BigInt(totals[k])+BigInt(row[k]);if(total>MAX*100n||total< -MAX*100n)throw Error('Total prea mare.');
    totals[k]=Number(total);
   }
  }catch(e){throw Error('Poziția '+(i+2)+': '+e.message);}
 }
 return {rows,totals,row_count:rows.length};
}
const sourceFields=['client','kind','channel','reference','currency','raw'];
async function prepare(body,h){
 try{
  if(!CHANNEL_SETTLEMENT_CURRENCIES.includes(body.currency))throw Error('Moneda trebuie declarată explicit, dintre cele acceptate cu două zecimale.');
  const channel=text(body.channel,80),reference=text(body.reference,120),kind=body.kind,currency=body.currency;
  const data=parseChannelCSV(kind,body.raw),raw_hash=await h.sha(body.raw);
  // Content identity excludes reference and row ordering; source identity includes exact raw hash.
  const sorted=[...data.rows].sort((a,b)=>a.source_id<b.source_id?-1:a.source_id>b.source_id?1:0);
  const content_hash=await h.sha(JSON.stringify([kind,currency,sorted]));
  const source_hash=await h.sha(JSON.stringify([kind,channel,reference,currency,raw_hash,content_hash]));
  return {kind,channel,reference,currency,raw_hash,content_hash,source_hash,...data};
 }catch(e){throw h.err(400,e.message)}
}
const ownerGuard="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const stmtMeta='s.id,s.kind,s.channel,s.reference,s.currency,s.source_hash,s.row_count,s.totals_json,s.created_at';
const revisionSQL='COALESCE((SELECT MAX(e.revision) FROM channel_settlement_events e WHERE e.workspace_id=s.workspace_id AND e.client_id=s.client_id AND e.statement_id=s.id),0)';
const eventMeta='id,statement_id,revision,kind,decision,note,comparison_json,created_at';
function publicStatement(s){if(!s)return null;const {totals_json,rows_json,raw_hash,content_hash,workspace_id,client_id,created_by,...rest}=s;return {...rest,totals:JSON.parse(totals_json)};}
function publicEvent(e){if(!e)return null;const {comparison_json,...rest}=e;return {...rest,comparison:comparison_json===null?null:JSON.parse(comparison_json)}}
const currentBankJSON='json_array(s.id,s.account,s.format,s.source_format,s.signature,s.source,s.rows,s.row_count,s.date_from,s.date_to,s.credit,s.debit,s.mt940_statement_key,s.mt940_fingerprint)';
const bankAccountJSON='json_array(a.id,a.account_key,a.currency,a.expected_from,a.expected_to,a.version)';
const eligibleAccount="a.currency='RON' AND a.expected_from<=s.date_from AND (a.expected_to IS NULL OR a.expected_to>=s.date_to) AND NOT EXISTS(SELECT 1 FROM bank_expected_accounts z WHERE z.workspace_id=a.workspace_id AND z.client_id=a.client_id AND z.account_key=a.account_key AND z.currency<>'RON')";
const bankJoin='JOIN bank_expected_accounts a ON a.workspace_id=s.workspace_id AND a.client_id=s.client_id AND a.account_key=s.account';
async function bankSource(env,h,scope,id){
 const st=await h.first(env,'SELECT s.*,'+currentBankJSON+' AS guard_raw,'+bankAccountJSON+' AS account_raw,a.id AS account_id,a.version AS account_version FROM bank_statements s '+bankJoin+' WHERE s.workspace_id=? AND s.client_id=? AND s.id=? AND '+eligibleAccount,...scope,id);
 if(!st)throw h.err(404,'Extrasul nu are cont RON declarat fără ambiguitate în perioada sursei.');
 try{bankStoredTotals(st)}catch{throw h.err(409,'Sursa bancară este nevalidă sau depășită.')}
 return st;
}
async function bankRows(st,h,from=0,to=st.row_count){
 const rows=JSON.parse(st.rows),statement_hash=await bankStatementHash(st,h),out=[];
 for(let index=from;index<Math.min(to,rows.length);index++){
  const r=rows[index];if(r.cents<=0)continue;
  // Same-account exports can repeat a transaction with a different statement id
  // or row index. Compare a conservative normalized identity as well as the
  // source-specific revision hash. If two actual payments are indistinguishable
  // by these stored fields, refuse the duplicate instead of claiming a match.
  if((r.description!=null&&typeof r.description!=='string')||(r.reference!=null&&typeof r.reference!=='string'))throw h.err(409,'Identitate bancară nevalidă.');
  const normalized=v=>String(v??'').normalize('NFC').trim().replace(/\s+/g,' ');
  const fingerprint=await h.sha(JSON.stringify([normalized(st.account).toUpperCase(),r.date,r.cents,normalized(r.reference),normalized(r.description)]));
  out.push({statement_id:st.id,row_index:index,fingerprint,source_hash:await h.sha(JSON.stringify([st.account_raw,statement_hash,index,r])),
   account_id:st.account_id,date:r.date,cents:r.cents,reference:String(r.reference??'').slice(0,160),description:String(r.description??'').slice(0,500)});
 }
 return out;
}
const MAX_OFFSET=10000;
function offset(q,h){
 const x=q.get('offset')??'0';h.ok(/^\d{1,5}$/.test(x)&&Number(x)<=MAX_OFFSET,'Pagină nevalidă.');return Number(x);
}
function strict(q,h,ks){h.ok([...q.keys()].every(k=>ks.includes(k)&&q.getAll(k).length===1),'Parametri nevalizi.')}
function clientCheck(c,h){h.ok(typeof c==='string'&&c.length>0&&c.length<=80,'Alege firma.');return c;}
async function sourceStatement(env,h,scope,id){
 const s=await h.first(env,'SELECT s.*,'+revisionSQL+' AS revision FROM channel_settlement_statements s WHERE s.workspace_id=? AND s.client_id=? AND s.id=?',...scope,id);
 if(!s)throw h.err(404,'Centralizator inexistent.');
 try{
  const rows=JSON.parse(s.rows_json),totals=JSON.parse(s.totals_json),totalKeys=s.kind==='marketplace'?[...keys,'commission_cents','other_fee_cents']:keys;
  if(!Array.isArray(rows)||rows.length!==s.row_count||totalKeys.some(k=>!Number.isSafeInteger(totals[k])||rows.some(r=>!Number.isSafeInteger(r[k]))||rows.reduce((n,r)=>n+BigInt(r[k]),0n)!==BigInt(totals[k])))throw Error('total');
  const sorted=[...rows].sort((a,b)=>a.source_id<b.source_id?-1:a.source_id>b.source_id?1:0);
  if(await h.sha(JSON.stringify([s.kind,s.currency,sorted]))!==s.content_hash||await h.sha(JSON.stringify([s.kind,s.channel,s.reference,s.currency,s.raw_hash,s.content_hash]))!==s.source_hash)throw Error('hash');
 }catch{throw h.err(409,'Instantaneul sursei ori totalurile nu mai corespund amprentei salvate.');}
 return s;
}
async function latestEvent(env,h,scope,id,kind=null){
 return publicEvent(await h.first(env,'SELECT '+eventMeta+' FROM channel_settlement_events WHERE workspace_id=? AND client_id=? AND statement_id=?'+(kind?' AND kind=?':'')+' ORDER BY revision DESC LIMIT 1',...scope,id,...(kind?[kind]:[])));
}
async function comparisonStale(env,h,scope,event){
 if(!event)return false;
 const cache=new Map();
 for(const row of event.comparison.bank_rows){
  try{
   let st=cache.get(row.statement_id);if(!st){st=await bankSource(env,h,scope,row.statement_id);cache.set(row.statement_id,st);}
   const [current]=await bankRows(st,h,row.row_index,row.row_index+1);
   if(!current||current.source_hash!==row.source_hash)return true;
  }catch(e){if([404,409].includes(e.status))return true;throw e;}
 }
 return false;
}
export async function handleChannelSettlements(req,env,u,h){
 const url=new URL(req.url),q=url.searchParams,p=url.pathname,m=req.method;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const sessionArgs=async()=>[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS active WHERE '+ownerGuard,...await sessionArgs()))throw h.err(403,'Sesiunea proprietarului nu mai este activă.')};
 const reply=async(value,status=200)=>{await live();return h.json(value,status)};
 const audit=(id,action)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,id);
 await live();
 if(m==='GET'){
  strict(q,h,p===BASE+'/bank-rows'?['client','statement','offset']:['client','offset']);
  const client=clientCheck(q.get('client'),h),scope=[u.workspace_id,client],off=offset(q,h);
  await h.checkClient(env,u,client);
  if(p===BASE){
   const rows=await h.all(env,'SELECT '+stmtMeta+','+revisionSQL+' AS revision FROM channel_settlement_statements s WHERE s.workspace_id=? AND s.client_id=? ORDER BY s.created_at DESC,s.id LIMIT ? OFFSET ?',...scope,L.page+1,off);
   return reply({statements:rows.slice(0,L.page).map(publicStatement),next:rows.length>L.page?off+L.page:null,limits:L});
  }
  if(p===BASE+'/bank-statements'){
   const rows=await h.all(env,'SELECT s.id,s.name,s.account,s.date_from,s.date_to,s.row_count,a.id AS account_id FROM bank_statements s '+bankJoin+' WHERE s.workspace_id=? AND s.client_id=? AND '+eligibleAccount+' ORDER BY s.date_to DESC,s.id LIMIT ? OFFSET ?',...scope,L.page+1,off);
   return reply({statements:rows.slice(0,L.page),next:rows.length>L.page?off+L.page:null});
  }
  if(p===BASE+'/bank-rows'){
   const sid=q.get('statement');h.ok(uuid(sid)&&off<=500,'Extras nevalid.');
   const st=await bankSource(env,h,scope,sid),rows=await bankRows(st,h,off,off+L.page);
   return reply({rows,next:off+L.page<st.row_count?off+L.page:null});
  }
  const [id,action,...rest]=p.slice(BASE.length+1).split('/');
  h.ok(uuid(id)&&!rest.length&&(!action||action==='history'),'Centralizator nevalid.');
  const s=await sourceStatement(env,h,scope,id);
  if(action==='history'){
   const rows=await h.all(env,'SELECT '+eventMeta+' FROM channel_settlement_events WHERE workspace_id=? AND client_id=? AND statement_id=? ORDER BY revision DESC LIMIT ? OFFSET ?',...scope,id,L.page+1,off);
   return reply({history:rows.slice(0,L.page).map(publicEvent),next:rows.length>L.page?off+L.page:null});
  }
  const latest=await latestEvent(env,h,scope,id),latest_comparison=await latestEvent(env,h,scope,id,'comparison'),rows=JSON.parse(s.rows_json);
  return reply({statement:publicStatement(s),rows:rows.slice(off,off+L.page),next:off+L.page<rows.length?off+L.page:null,latest,latest_comparison,comparison_stale:await comparisonStale(env,h,scope,latest_comparison)});
 }
 if(m!=='POST')throw h.err(405,'Operațiune nepermisă.');
 strict(q,h,[]);await h.limit(req,env,'channel-settlements-'+u.workspace_id);
 const body=await readBoundedJSON(req,h.err,128*1024),client=clientCheck(body?.client,h),scope=[u.workspace_id,client];
 await h.checkClient(env,u,client);
 if(p===BASE||p===BASE+'/preview'){
  const preview=p.endsWith('/preview');
  h.ok(shape(body,preview?sourceFields:[...sourceFields,'source_hash','confirm'])&&(preview||hash(body.source_hash)&&body.confirm===true),'Confirmă sursa și datele declarate.');
  const data=await prepare(body,h);
  if(preview){const {raw_hash,content_hash,...view}=data;return reply(view);}
  h.ok(data.source_hash===body.source_hash,'Previzualizarea nu mai corespunde sursei.');
  // source_id must identify a unique transaction in the declared channel,
  // not merely a line number within a single statement. Within the same
  // firm/kind, channel labels are trimmed and compare ASCII case-insensitively
  // (SQLite NOCASE); source_id itself is trimmed and exact/case-sensitive.
  // Check partial overlaps in the same atomic INSERT as the revision/session guard.
  const id=h.uuid(),{kind,channel,reference,currency,source_hash,content_hash,raw_hash,rows,totals,row_count}=data;
  let result;
  try{
   result=await env.DB.batch([h.sql(env,"INSERT INTO channel_settlement_statements(id,workspace_id,client_id,kind,channel,reference,currency,source_hash,content_hash,raw_hash,row_count,rows_json,totals_json,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE "+ownerGuard+
    " AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?) AND (SELECT COUNT(*) FROM channel_settlement_statements WHERE workspace_id=? AND client_id=?)<? AND NOT EXISTS(SELECT 1 FROM channel_settlement_statements s WHERE s.workspace_id=? AND s.client_id=? AND s.kind=? AND s.channel=? COLLATE NOCASE AND (s.reference=? OR s.content_hash=? OR EXISTS(SELECT 1 FROM json_each(s.rows_json) stored WHERE json_extract(stored.value,'$.source_id') IN (SELECT value FROM json_each(?))))) RETURNING id",
   id,...scope,kind,channel,reference,currency,source_hash,content_hash,raw_hash,row_count,JSON.stringify(rows),JSON.stringify(totals),u.id,...await sessionArgs(),...scope,...scope,L.statements,...scope,kind,channel,reference,content_hash,JSON.stringify(rows.map(r=>r.source_id))),audit(id,'channel_settlement.imported')]);
  }catch(e){if(/UNIQUE constraint failed/.test(e.message))throw h.err(409,'Centralizator duplicat.');throw e;}
  if(!result[0]?.results?.[0])throw h.err(409,'Sursă sau ID de poziție deja importat în același canal, limită atinsă sau sesiune modificată.');
  return reply({statement:publicStatement(await sourceStatement(env,h,scope,id))},201);
 }
 const [id,action,...rest]=p.slice(BASE.length+1).split('/');
 h.ok(uuid(id)&&!rest.length&&['compare','review'].includes(action),'Operațiune nevalidă.');
 const s=await sourceStatement(env,h,scope,id),compare=action==='compare';
 h.ok(shape(body,compare?['client','revision','rows','confirm']:['client','revision','decision','note','confirm'])&&body.confirm===true&&Number.isSafeInteger(body.revision)&&body.revision>=0&&body.revision<L.history,'Confirmă revizia și operațiunea internă.');
 if(body.revision!==s.revision)throw h.err(409,'Revizia s-a modificat. Reîncarcă.');
 let decision=null,note='',comparison=null,guards=[],args=[];
 if(compare){
  const expected_cents=JSON.parse(s.totals_json).expected_cents;
  h.ok(s.currency==='RON'&&expected_cents>0&&Array.isArray(body.rows)&&body.rows.length>=1&&body.rows.length<=L.bank_rows,'Comparația este permisă doar pentru un net pozitiv RON și 1–10 rânduri pozitive.');
  const cache=new Map(),seen=new Set(),fingerprints=new Set(),bank_rows=[];
  for(const selection of body.rows){
   h.ok(shape(selection,['statement_id','row_index','source_hash'])&&uuid(selection.statement_id)&&Number.isSafeInteger(selection.row_index)&&selection.row_index>=0&&selection.row_index<500&&hash(selection.source_hash),'Poziție bancară nevalidă.');
   const key=selection.statement_id+':'+selection.row_index;h.ok(!seen.has(key),'Poziție bancară duplicată.');seen.add(key);
   let st=cache.get(selection.statement_id);
   if(!st){
    st=await bankSource(env,h,scope,selection.statement_id);cache.set(st.id,st);
    guards.push('EXISTS(SELECT 1 FROM bank_statements s '+bankJoin+' WHERE s.workspace_id=? AND s.client_id=? AND s.id=? AND '+eligibleAccount+' AND '+currentBankJSON+'=? AND '+bankAccountJSON+'=?)');
    args.push(...scope,st.id,st.guard_raw,st.account_raw);
   }
   const [r]=await bankRows(st,h,selection.row_index,selection.row_index+1);
   if(!r||r.source_hash!==selection.source_hash)throw h.err(409,'Poziția bancară nu este pozitivă sau sursa s-a modificat.');
   h.ok(!fingerprints.has(r.fingerprint),'Poziții bancare indistincte ca identitate; compară o singură dovadă sau investighează.');fingerprints.add(r.fingerprint);
   bank_rows.push(r);
  }
  const bank_cents=bank_rows.reduce((n,r)=>n+r.cents,0);
  comparison={bank_rows,bank_cents,expected_cents,difference_cents:expected_cents-bank_cents};
  // Conservative no-reuse policy: even a superseded comparison of another
  // source cannot be reused; this is evidence, not payment allocation.
  guards.push("NOT EXISTS(SELECT 1 FROM channel_settlement_events e,json_each(e.comparison_json,'$.bank_rows') b,json_each(?) n WHERE e.workspace_id=? AND e.client_id=? AND e.statement_id<>? AND e.kind='comparison' AND ((json_extract(b.value,'$.statement_id')=json_extract(n.value,'$.statement_id') AND json_extract(b.value,'$.row_index')=json_extract(n.value,'$.row_index')) OR json_extract(b.value,'$.fingerprint')=json_extract(n.value,'$.fingerprint')))");
  args.push(JSON.stringify(bank_rows),...scope,id);
 }else{
  h.ok(Object.hasOwn(CHANNEL_SETTLEMENT_DECISIONS,body.decision),'Alege decizia de revizuire.');
  try{note=text(body.note,400)}catch(e){throw h.err(400,e.message)}
  decision=body.decision;
 }
 const eventId=h.uuid(),rev=body.revision+1,kind=compare?'comparison':'review';
 let result;
 try{
  result=await env.DB.batch([h.sql(env,"INSERT INTO channel_settlement_events(id,workspace_id,client_id,statement_id,revision,kind,decision,note,comparison_json,created_by) SELECT ?,?,?,?,?,?,?,?,?,? WHERE "+ownerGuard+
   " AND EXISTS(SELECT 1 FROM channel_settlement_statements s WHERE s.workspace_id=? AND s.client_id=? AND s.id=? AND s.source_hash=? AND "+revisionSQL+"=?)"+(guards.length?' AND '+guards.join(' AND '):'')+" RETURNING id",
   eventId,...scope,id,rev,kind,decision,note,comparison?JSON.stringify(comparison):null,u.id,...await sessionArgs(),...scope,id,s.source_hash,body.revision,...args),
   audit(eventId,compare?'channel_settlement.compared':'channel_settlement.reviewed')]);
 }catch(e){if(/UNIQUE constraint failed/.test(e.message))throw h.err(409,'Revizia s-a modificat.');throw e;}
 if(!result[0]?.results?.[0])throw h.err(409,'Sursă, revizie ori sesiune modificată sau poziție bancară identică/indistinctă deja folosită de alt centralizator.');
 return reply({event:publicEvent(await h.first(env,'SELECT '+eventMeta+' FROM channel_settlement_events WHERE workspace_id=? AND client_id=? AND id=?',...scope,eventId))},201);
}
