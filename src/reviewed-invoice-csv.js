import {COUNTERPARTY_REASONS,AMOUNT_REASONS} from './counterparty-register.js';
export const CSV_FORMAT='HARVEST-INVOICE-REVIEW-1';
const state={approved:'Aprobat',exported:'Exportat'};
const direction={customer:'Emisă',supplier:'Primită'};
const text=(v,n=240)=>{const s=typeof v==='string'?v:'';return s.length>n?s.slice(0,n-1)+'…':s};
// Neutralize formula prefixes after invisible characters or whitespace;
// quote every field, and replace controls including newlines/tabs so a
// user-provided value cannot introduce a formula or another record.
export function csvCell(v){
 let s=String(v??'').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g,' ');
 if(/^[\s\p{Cf}]*[=+@＝＋＠－-]/u.test(s))s="'"+s;
 return '"'+s.replaceAll('"','""')+'"';
}
// Private ledgers may contain negative exact integer movements. Keep those numeric;
// all user-controlled text uses the same invisible/fullwidth formula guard.
export function privateCsvCell(v){return typeof v==='number'&&Number.isSafeInteger(v)?'"'+String(v)+'"':csvCell(v);}
export function romanianMinor(cents){
 if(!Number.isSafeInteger(cents)||cents<0)throw Error('Valoare neeligibilă.');
 return String(Math.floor(cents/100))+','+String(cents%100).padStart(2,'0');
}
const header=['Versiune CSV','ID firmă Harvest','Firmă','CUI firmă','Luna selecției','Emiterea de la','Emiterea până la','Monedă selectată','Facturi în interval (total raport repetat)','Incluse (total raport repetat)','Excluse (total raport repetat)','Alte monede (total raport repetat)','Fără dată validă în firmă, toate perioadele (total repetat)','ID document Harvest','Stare sursă (cod)','Stare în Harvest','Data emiterii','Număr document (max. 240 caractere)','Sens','Partener documentat','Identificator partener','Țară partener documentată','Monedă document','Total brut eligibil (unități minore)','Total brut eligibil (format RO)','Rezultat','Motiv'];
export function reviewedInvoiceCSV(meta,summary,input,sourceReasons){
 const all=[...summary.documents.map(d=>({d,result:'INCLUS'})),...summary.excluded.map(d=>({d,result:'EXCLUS'})),...summary.other_currency_documents.map(d=>({d,result:'ALTĂ_MONEDĂ'}))].sort((a,b)=>a.d.date.localeCompare(b.d.date)||a.d.id.localeCompare(b.d.id));
 if(all.length!==meta.matched||new Set(all.map(x=>x.d.id)).size!==all.length)throw Error('Raportul nu poate fi exportat integral.');
 const raw=new Map(input.map(r=>[r.id,r])),prefix=[CSV_FORMAT,meta.client.id,text(meta.client.name),text(meta.client.cui,80),meta.period,meta.range.from,meta.range.to,meta.currency,meta.matched,summary.documents.length,summary.excluded.length,summary.other_currency_count,meta.invalid_dates];
 const rows=all.map(({d,result})=>{
  const r=raw.get(d.id);if(!r)throw Error('Document sursă inexistent.');
  const included=result==='INCLUS',classified=result!=='EXCLUS',partyPrefix=d.role==='customer'?'buyer':'seller';
  const reason=included?'':result==='ALTĂ_MONEDĂ'?'Document eligibil în altă monedă; valoare neexportată.':(d.scope==='identity'?COUNTERPARTY_REASONS[d.reason]:d.scope==='source'?sourceReasons[d.reason]:AMOUNT_REASONS[d.reason])||'Date neeligibile';
  // Never fill financial amounts or infer parties for excluded sources.
  const currency=included||result==='ALTĂ_MONEDĂ'?d.currency:text(r.currency,16);
  if(included&&(currency!==meta.currency||!Number.isSafeInteger(d.cents)||d.cents<0))throw Error('Valoare neeligibilă.');
  return [...prefix,d.id,d.status,state[d.status]||'',d.date,text(r.number,240),classified?direction[d.role]||'':'',classified?text(r[partyPrefix+'_name']):'',classified?text(r[partyPrefix+'_cui'],80):'',classified?text(r[partyPrefix+'_country'],10):'',currency,included?d.cents:'',included?romanianMinor(d.cents):'',result,reason];
 });
 return '\uFEFF'+[header,...rows].map(r=>r.map(csvCell).join(';')).join('\r\n')+'\r\n';
}
