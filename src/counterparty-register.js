import {validDueDate} from './workflow.js';
export const COUNTERPARTY_LIMIT=500;
const supported=new Set(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
const MAX=999999999999;
const clean=(v,max=240)=>typeof v==='string'?v.trim().slice(0,max):'';
const localId=v=>{if(typeof v!=='string'||v.length>40)return null;const m=v.trim().match(/^(?:RO\s*)?(\d{2,10})$/i);if(!m)return null;const n=m[1].replace(/^0+/,'');return /^\d{2,10}$/.test(n)?n:null};
function identity(cui,country){
 const raw=clean(cui,80),cc=clean(country,10).toUpperCase();
 if(!raw)return null;
 // Only combine numeric Romanian CUI variants; foreign IDs require an
 // explicit two-letter country and an exact documented identifier.
 if(!cc||cc==='RO'){const id=localId(raw),documentedCountry=cc==='RO'||/^RO\s*\d/i.test(raw)?'RO':null;return id?{key:(documentedCountry||'CUI')+':'+id,id,country:documentedCountry}:null}
 if(!/^[A-Z]{2}$/.test(cc)||!/^[A-Z0-9][A-Z0-9.-]{1,39}$/i.test(raw))return null;
 const id=raw;return {key:cc+':'+id,id,country:cc};
}
export function counterpartyRange(from,to){
 if(!validDueDate(from)||!validDueDate(to)||from>to)return null;
 const days=(Date.parse(to)-Date.parse(from))/86400000+1;return days<=31?{from,to}:null;
}
export function exactGross(value,currency,credit=false){
 const curr=typeof currency==='string'?currency.trim().toUpperCase():null;
 const raw=(typeof value==='number'||typeof value==='string')?String(value).trim():'';
 if(credit||/^-\d/.test(raw))return {cents:null,currency:curr,issue:'credit'};
 if(value==null||raw==='')return {cents:null,currency:curr,issue:'missing'};
 if(!supported.has(curr))return {cents:null,currency:curr,issue:'currency'};
 const m=raw.match(/^(\d{1,10})(?:[.,](\d{1,2}))?$/);if(!m)return {cents:null,currency:curr,issue:'precision'};
 const n=Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n<0||n>MAX)return {cents:null,currency:curr,issue:'precision'};
 return {cents:n,currency:curr,issue:null};
}
const identityReasons={own:'CUI-ul firmei nu apare la una dintre părți.',ambiguous:'Ambele părți corespund aceleiași firme.',counterparty:'Identificatorul sau denumirea celeilalte părți lipsește ori este neclară.'};
export const COUNTERPARTY_REASONS=identityReasons;
export const AMOUNT_REASONS={credit:'Valoare negativă / notă de credit',missing:'Total lipsă',currency:'Monedă nesuportată sau lipsă',precision:'Valoare prea mare ori precizie neacceptată'};
const identityOf=(r,prefix)=>identity(r[prefix+'_cui'],r[prefix+'_country']);
const documentRow=r=>({id:r.id,number:clean(r.number,120)||clean(r.name,120)||'Fără număr',date:r.issue_date,status:r.status});
export function summarizeCounterparties(rows,clientCui){
 const own=localId(clientCui);if(!own)throw Error('CUI-ul firmei selectate este invalid.');
 if(!Array.isArray(rows)||rows.length>COUNTERPARTY_LIMIT)throw Error('Limita registrului a fost depășită.');
 const groups=new Map(),excluded=[],totals=new Map(),amountIssues={credit:0,missing:0,currency:0,precision:0};
 const addTotal=(map,key,amount,currency,role)=>{const total=map.get(key)||{currency,role,cents:0,count:0};total.cents+=amount;total.count++;if(!Number.isSafeInteger(total.cents))throw Error('Total prea mare pentru calcul exact.');map.set(key,total)};
 for(const row of rows){
  if(!['approved','exported'].includes(row.status)||!validDueDate(row.issue_date))throw Error('Document neeligibil în registru.');
  const seller=identityOf(row,'seller'),buyer=identityOf(row,'buyer');
  const ownParty=p=>!!p&&p.id===own&&(p.country==='RO'||p.country===null);
  const sell=ownParty(seller),buy=ownParty(buyer);
  const doc=documentRow(row);
  if(sell===buy){excluded.push({...doc,reason:sell?'ambiguous':'own'});continue}
  const other=sell?buyer:seller,prefix=sell?'buyer':'seller',name=clean(row[prefix+'_name']);
  if(!other||!name){excluded.push({...doc,reason:'counterparty'});continue}
  const role=sell?'customer':'supplier',key=role+':'+other.key,g=groups.get(key)||{key,role,identity:other.id,country:other.country,names:new Set(),documents:[],amounts:new Map(),missing:0};
  g.names.add(name);
  const a=exactGross(row.total,row.currency,row.credit_note===1||String(row.invoice_type??'')==='381');
  g.documents.push({...doc,currency:a.currency,cents:a.cents,amount_issue:a.issue});
  if(a.issue){g.missing++;amountIssues[a.issue]++}else{
   addTotal(g.amounts,a.currency,a.cents,a.currency,role);
   addTotal(totals,role+':'+a.currency,a.cents,a.currency,role);
  }
  groups.set(key,g);
 }
 const result=[...groups.values()].map(g=>({...g,names:[...g.names],amounts:[...g.amounts.values()],count:g.documents.length}));
 result.sort((a,b)=>a.role.localeCompare(b.role)||a.names[0].localeCompare(b.names[0],'ro')||a.identity.localeCompare(b.identity));
 return {groups:result,excluded,classified:rows.length-excluded.length,amount_issues:amountIssues,amount_excluded:Object.values(amountIssues).reduce((a,b)=>a+b,0),totals:[...totals.values()].sort((a,b)=>a.role.localeCompare(b.role)||a.currency.localeCompare(b.currency))};
}
