// Independent read-only report groundwork. No default network transport, no
// existing connector/UI changes, no persistence, no automated tax conclusions.
// Official FGO v2 contract: https://api.fgo.ro/docs/openapi/v2.json
import {validDueDate} from './workflow.js';

const BASE='https://api.fgo.ro';
const MAX_BYTES=500_000,MAX_ROWS=250;
const TRIAL_FIELDS=['sold_initial_debit','sold_initial_credit','rulaje_debitoare','rulaje_creditoare','sold_final_debit','sold_final_credit'];
const invalid=()=>Object.assign(Error('Răspuns FGO nevalid sau nesuportat.'),{httpStatus:null});
const failure=(message,httpStatus=null,retryAfterSeconds=null)=>Object.assign(Error(message),{httpStatus,retryAfterSeconds});
const timestampRE=/^(20\d{2}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,7}))?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/;
function stamp(value){
 if(typeof value!=='string')throw invalid();
 const m=timestampRE.exec(value);
 if(!m||!validDueDate(m[1]))throw invalid();
 // Preserve RFC3339 literal and compare 100-nanosecond ticks; JS Date's
 // millisecond rounding must not collapse two distinct provider timestamps.
 const whole=value.replace(/\.\d+(?=Z|[+-]\d{2}:\d{2}$)/,'');
 const ms=Date.parse(whole);if(!Number.isFinite(ms))throw invalid();
 return BigInt(ms)*10_000n+BigInt((m[2]??'').padEnd(7,'0'));
}
function lexicalMoney(context,value,{nullable=false}={}){
 if(value===null&&nullable)return null;
 if(typeof value!=='number'||typeof context?.source!=='string'||!/^-?(?:0|[1-9]\d{0,12})\.\d{2}$/.test(context.source))throw invalid();
 // Official wire contract emits exactly two decimals, max 15 significant
 // digits; preserve original token rather than JS Number arithmetic.
 return context.source;
}
const moneyString=(value,{nullable=false}={})=>{
 if(value===null&&nullable)return null;
 if(typeof value!=='string'||!/^-?(?:0|[1-9]\d{0,12})\.\d{2}$/.test(value))throw invalid();
 return value;
};
const cents=value=>BigInt(moneyString(value).replace('.',''));
const count=value=>Number.isSafeInteger(value)&&value>=0&&value<=MAX_ROWS;
const currency=value=>value===null||typeof value==='string'&&/^[A-Z]{3}$/.test(value);

async function get(path,headers,fetcher,mode){
 let r;
 try{r=await fetcher(BASE+path,{method:'GET',headers:{Accept:'application/json',...headers},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12_000)})}
 catch{throw failure('Serviciul FGO nu răspunde.')}
 if(!r||typeof r.status!=='number')throw invalid();
 if(r.status!==200){
  await r.body?.cancel().catch(()=>{});
  const retry=r.headers?.get('Retry-After'),after=retry&&/^\d{1,5}$/.test(retry)&&Number(retry)<=86400?Number(retry):null;
  throw failure(r.status===401||r.status===403?'Acces refuzat. Verifică firma, dreptul cheii și abonamentul FGO.':r.status===429?'Limita FGO a fost atinsă. Reîncearcă mai târziu.':'Serviciul FGO nu a returnat un raport.',r.status,after);
 }
 const length=r.headers?.get('content-length');
 if(!/^application\/json(?:\s*;|$)/i.test(r.headers?.get('content-type')??'')||!r.body||length&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES)){
  await r.body?.cancel().catch(()=>{});throw invalid();
 }
 const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>MAX_BYTES){await reader.cancel();throw invalid()}text+=decoder.decode(value,{stream:true})}
  const json=text+decoder.decode();
  const parsed=JSON.parse(json,(key,val,ctx)=>{
   if(mode==='trial'&&TRIAL_FIELDS.includes(key))return lexicalMoney(ctx,val,{nullable:true});
   if(mode==='bank'&&['sold','total_disponibil'].includes(key))return lexicalMoney(ctx,val);
   return val;
  });
  if(!parsed||typeof parsed!=='object'||!parsed.data||typeof parsed.data!=='object'||Array.isArray(parsed.data)||!parsed.meta)throw invalid();
  stamp(parsed.meta.timestamp);
  return {data:parsed.data,serverTimestamp:parsed.meta.timestamp};
 }catch{await reader.cancel().catch(()=>{});throw invalid()}finally{reader.releaseLock()}
}
async function authorize(input,right,fetcher,now){
 if(input?.confirmRead!==true||typeof input?.companyCui!=='string'||!/^[1-9]\d{1,9}$/.test(input.companyCui)||typeof input?.token!=='string'||!/^[\x21-\x7e]{10,2048}$/.test(input.token)||typeof fetcher!=='function'||!(now instanceof Date)||!Number.isFinite(now.valueOf()))throw failure('Selectează și confirmă firma și cheia FGO pentru citire.');
 // FGO docs: the key itself selects firm; Fgo-Cod-Unic confirms it. The
 // identity endpoint intentionally does not echo CUI. Same fixed header on
 // both calls; do not accept user-defined institution path or other firm ID.
 const headers={Authorization:'Bearer '+input.token,'Fgo-Cod-Unic':input.companyCui};
 const identity=await get('/v2/identitate',headers,fetcher,'identity');
 const {drepturi,expira_la}=identity.data;
 if(!Array.isArray(drepturi)||drepturi.length>100||drepturi.some(x=>typeof x!=='string'||x.length>80)||!drepturi.includes(right))throw failure('Cheia FGO nu are dreptul de citire necesar.');
 if(expira_la!==null&&(stamp(expira_la)<=BigInt(now.valueOf())*10_000n||stamp(expira_la)<=stamp(identity.serverTimestamp)))throw failure('Cheia FGO este expirată.');
 return headers;
}

export async function previewFgoTrialBalance(input,{fetcher,now=new Date()}={}){
 const period=input?.period;
 if(typeof period!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(period))throw failure('Alege anul și luna balanței.');
 const year=Number(period.slice(0,4)),month=Number(period.slice(5));
 const headers=await authorize(input,'contabilitate:citire',fetcher,now);
 const {data,serverTimestamp}=await get('/v2/balante/balanta-contabila?'+new URLSearchParams({an:String(year),luna:String(month)}),headers,fetcher,'trial');
 const {an,luna,data_de_la:from,data_pana_la:to,conturi}=data;
 if(!Array.isArray(conturi)||conturi.length>MAX_ROWS)throw invalid();
 const absent=conturi.length===0&&an===null&&luna===null&&from===null&&to===null;
 if(!absent&&(an!==year||luna!==month||!validDueDate(from)||!validDueDate(to)||from>to||to.slice(0,7)!==period))throw invalid();
 const accounts=new Set();
 const rows=conturi.map(row=>{
  if(!row||typeof row.cont!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,31}$/.test(row.cont)||accounts.has(row.cont))throw invalid();
  accounts.add(row.cont);
  const result={account:row.cont};
  for(const field of TRIAL_FIELDS)result[field]=moneyString(row[field],{nullable:true});
  return result;
 });
 // Explicitly unknown: this endpoint does not document a currency field.
 // Preserve actual interval (may start earlier than selected month); no
 // monthly flow inference, account-name exposure, statutory totals or posting.
 return {source:'FGO',kind:'trial-balance',status:rows.length?'available':'no_balance',selectedPeriod:period,from:absent?null:from,to:absent?null:to,currency:null,currencyStatus:'not_in_provider_schema',serverTimestamp,rows};
}

export async function previewFgoBankBalanceSummary(input,{fetcher,now=new Date()}={}){
 const headers=await authorize(input,'solduri:citire',fetcher,now);
 const {data,serverTimestamp}=await get('/v2/solduri-conturi-bancare',headers,fetcher,'bank');
 const {numar_conturi:n,actualizat_la:updatedAt,totaluri:totals,conturi:accounts}=data;
 if(!count(n)||!Array.isArray(totals)||totals.length>50||!Array.isArray(accounts)||accounts.length!==n)throw invalid();
 const groups=new Map(),ids=new Set();let unknownAccountIdentity=false,latest=null;
 const responseTicks=stamp(serverTimestamp);
 for(const row of accounts){
  if(!row||!currency(row.valuta)||typeof row.sold!=='string')throw invalid();
  const amount=cents(row.sold);
  if(row.iban===null){unknownAccountIdentity=true}
  else{
   if(typeof row.iban!=='string'||!row.iban.trim()||row.iban.length>64||/[\u0000-\u001f\u007f]/.test(row.iban))throw invalid();
   const key=row.iban.replace(/\s+/g,'').toUpperCase();if(ids.has(key))throw invalid();ids.add(key);
  }
  let ticks=null;
  if(row.actualizat_la!==null){ticks=stamp(row.actualizat_la);if(ticks>responseTicks)throw invalid();if(latest===null||ticks>latest)latest=ticks}
  const g=groups.get(row.valuta)??{count:0,sum:0n,missingTime:0,manualOrUnknown:0,min:null,max:null,minText:null,maxText:null};
  g.count++;g.sum+=amount;
  if(ticks===null)g.missingTime++;
  else {
   if(g.min===null||ticks<g.min){g.min=ticks;g.minText=row.actualizat_la}
   if(g.max===null||ticks>g.max){g.max=ticks;g.maxText=row.actualizat_la}
  }
  if(row.sursa!=='open_banking')g.manualOrUnknown++;
  groups.set(row.valuta,g);
 }
 if(updatedAt===null?latest!==null:stamp(updatedAt)!==latest)throw invalid();
 if(totals.length!==groups.size)throw invalid();
 const currencies=new Set();
 const result=totals.map(row=>{
  if(!row||!currency(row.valuta)||currencies.has(row.valuta)||!count(row.numar_conturi))throw invalid();
  currencies.add(row.valuta);
  const g=groups.get(row.valuta),raw=moneyString(row.total_disponibil);
  if(!g||g.count!==row.numar_conturi)throw invalid();
  // A null currency is a provider group of unspecified denomination, not a
  // known currency. Do not compare/sum it as though a common denomination.
  if(row.valuta!==null&&cents(raw)!==g.sum)throw invalid();
  return {currency:row.valuta,providerTotal:raw,accountCount:g.count,knownCurrencySumMatches:row.valuta===null?null:true,oldestKnownUpdateAt:g.minText,latestKnownUpdateAt:g.maxText,missingUpdateCount:g.missingTime,manualOrUnknownSourceCount:g.manualOrUnknown};
 });
 // No names/IBANs/individual account data, no conversion or cross-currency
 // totals, no assertion that FGO-recorded balances equal current bank funds.
 return {source:'FGO',kind:'bank-balance-summary',status:n?'available':'no_accounts',serverTimestamp,latestProviderUpdateAt:updatedAt,accountCount:n,unknownAccountIdentity,totals:result};
}
