import {summarizeCounterparties,exactGross} from './counterparty-register.js';
import {invoiceCents} from './invoice-tracker.js';
import {validDueDate} from './workflow.js';
export const AGING_LIMIT=500;
export const agingToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const ageBucket=(due,today)=>{if(!validDueDate(due)||!validDueDate(today))return null;const n=(Date.parse(today)-Date.parse(due))/86400000;return n<=0?'current':n<=30?'1-30':n<=60?'31-60':n<=90?'61-90':'91+'};
export const AGING_BUCKETS=['current','1-30','31-60','61-90','91+'];
export const AGING_REASONS={source:'Sursa a fost modificată sau nu mai este aprobată.',identity:'Părțile facturii nu sunt identificate fără ambiguitate.',date:'Data emiterii lipsește, este invalidă sau în viitor.',credit:'Notă de credit / valoare negativă; necesită verificare separată.',amount:'Valoare sau monedă neacceptată.',duplicate:'Număr de factură lipsă sau repetat pentru partener.',untracked:'Fără urmărire confirmată ori alocări bancare.',overlap:'Există urmărire manuală și reconciliere bancară: verifică suprapunerea.',legacy:'Asociere bancară integrală veche; valoarea nu este confirmată aici.',stale:'Alocare/sens/bază/monedă neactualizată sau neconcordantă.',due:'Scadență lipsă, invalidă sau anterioară emiterii.'};
const clean=(v,max=160)=>typeof v==='string'?v.trim().slice(0,max):'';
const hash=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))),x=>x.toString(16).padStart(2,'0')).join('');
const parse=value=>{try{return JSON.parse(value)||{}}catch{return {}}};
const safe=n=>Number.isSafeInteger(n)&&n>=0;
export async function summarizeAging(rows,clientCui,today){
 if(!validDueDate(today)||!Array.isArray(rows)||rows.length>AGING_LIMIT)throw Error('Limită sau dată invalidă.');
 const prepared=[],groups=new Map(),excluded=[],keys=new Map(),totals=new Map();
 for(const r of rows){
  const j=parse(r.data),number=clean(j.number,120),base={id:r.id,number:number||clean(r.name,120)||'Fără număr',date:validDueDate(j.date)?j.date:null};
  let party=null,reason=null;
  if(!['approved','exported'].includes(r.status))reason='source';
  else if(!validDueDate(j.date)||j.date>today)reason='date';
  else {
   const a=summarizeCounterparties([{id:r.id,name:r.name,status:r.status,issue_date:j.date,number,seller_name:j.seller?.name,seller_cui:j.seller?.cui,seller_country:j.seller?.country,buyer_name:j.buyer?.name,buyer_cui:j.buyer?.cui,buyer_country:j.buyer?.country,total:j.total,currency:j.currency,credit_note:j.creditNote===true?1:j.creditNote,invoice_type:j.invoiceTypeCode}],clientCui);
   party=a.groups[0]||null;
   const gross=exactGross(j.total,j.currency,!!j.creditNote||String(j.invoiceTypeCode??'')==='381');
   if(gross.issue==='credit'||(typeof j.payable==='number'||typeof j.payable==='string')&&String(j.payable).trim().startsWith('-'))reason='credit';
   else if(!party)reason='identity';
   else if(gross.issue||!gross.cents||j.currency!==gross.currency)reason='amount';
  }
  const key=party&&number?party.key+'\u0000'+number.toLowerCase():null;
  if(key)keys.set(key,(keys.get(key)||0)+1);
  prepared.push({r,j,base,party,reason,key});
 }
 for(const {r,j,base,party,key,reason:prior} of prepared){
  let reason=prior,source=null,amount=null,paid=null,due=null;
  const tracked=r.revision!=null,allocated=Number(r.alloc_count)>0,legacy=Number(r.legacy_count)>0,direction=party?.role==='customer'?'incoming':'outgoing';
  if(!reason&&(!key||keys.get(key)>1))reason='duplicate';
  if(!reason&&legacy)reason='legacy';
  if(!reason&&tracked&&allocated)reason='overlap';
  if(!reason&&tracked){
   source='manual';amount=r.amount_cents;paid=r.paid_cents;due=r.due_date;
   if(r.source_hash!==await hash(r.data))reason='source';
   else if(r.direction!==direction||r.currency!==j.currency||!['total','payable'].includes(r.basis)||invoiceCents(j[r.basis])!==amount||!safe(paid)||paid>amount||r.payment_bad)reason='stale';
  }else if(!reason&&allocated){
   source='bank';amount=r.bank_invoice_cents;paid=r.bank_cents;due=j.due;
   if(j.currency!=='RON'||r.bank_bad||r.bank_direction!==direction||!['total','payable'].includes(r.bank_basis)||invoiceCents(j[r.bank_basis])!==amount||r.bank_hash!==await hash(r.data)||!safe(paid)||paid>amount)reason='stale';
  }else if(!reason)reason='untracked';
  if(!reason&&(!validDueDate(due)||due<j.date))reason='due';
  const group=party&&(groups.get(party.key)||{key:party.key,role:party.role,identity:party.identity,country:party.country,names:[],documents:[],excluded:[],totals:[]});
  if(group){
   for(const n of party.names)if(!group.names.includes(n))group.names.push(n);
   groups.set(group.key,group);
  }
  if(reason){const item={...base,reason};excluded.push(item);if(group)group.excluded.push(item);continue}
  const remaining=amount-paid,bucket=ageBucket(due,today),item={...base,source,currency:j.currency,amount_cents:amount,paid_cents:paid,remaining_cents:remaining,due,bucket};
  group.documents.push(item);
  const accum=(list)=>{let t=list.find(t=>t.source===source&&t.currency===j.currency&&t.role===group.role);if(!t){t={source,role:group.role,currency:j.currency,amount_cents:0,paid_cents:0,remaining_cents:0,buckets:Object.fromEntries(AGING_BUCKETS.map(b=>[b,0])),count:0,open:0};list.push(t)}t.amount_cents+=amount;t.paid_cents+=paid;t.remaining_cents+=remaining;t.buckets[bucket]+=remaining;t.count++;if(remaining)t.open++;};
  accum(group.totals);let t=totals.get('rows');if(!t){t=[];totals.set('rows',t)}accum(t);
 }
 return {groups:[...groups.values()].sort((a,b)=>a.role.localeCompare(b.role)||a.names[0].localeCompare(b.names[0],'ro')||a.key.localeCompare(b.key)),excluded,totals:totals.get('rows')||[],matched:rows.length};
}
