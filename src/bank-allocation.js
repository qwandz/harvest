import {invoiceCents} from './invoice-tracker.js';
import {validDueDate} from './workflow.js';
export const REMAINDER_KINDS=Object.freeze({advance:'Avans fără factură',refund:'Retur',fx:'Diferență de curs',fee:'Comision bancar'});
const normalize=x=>typeof x==='string'?x.trim().toUpperCase().replace(/^RO\s*/,'').replace(/\s/g,''):'';
export function allocationSource(row,data,clientCui){
 if(!row||!Number.isSafeInteger(row.cents)||!row.cents||Math.abs(row.cents)>100000000000||!validDueDate(row.date)||!data||data.currency!=='RON'||!validDueDate(data.date)||data.date>row.date||Date.parse(row.date)-Date.parse(data.date)>180*86400000)return null;
 const own=normalize(clientCui),seller=normalize(data.seller?.cui),buyer=normalize(data.buyer?.cui);
 if(!/^\d{2,10}$/.test(own)||!seller||!buyer||seller===buyer)return null;
 const direction=row.cents>0?'incoming':'outgoing',party=direction==='incoming'?data.seller:data.buyer;
 if(normalize(party?.cui)!==own||(party?.country&&String(party.country).toUpperCase()!=='RO'))return null;
 // Prefer the documented payable amount when present; an invalid payable
 // value must not silently fall back to gross. Positive exact cents only.
 if((data.creditNote===true||data.creditNote===1)||String(data.invoiceTypeCode??'')==='381'||invoiceCents(data.total)===null)return null;
 const basis=data.payable!==null&&data.payable!==undefined&&data.payable!==''?'payable':'total',invoice_cents=invoiceCents(data[basis]);
 if(invoice_cents===null)return null;
 return {direction,basis,invoice_cents};
}
export function allocationConflict(error){const s=String(error?.message??'');return /bank_allocation_|UNIQUE constraint failed/i.test(s)}
export const allocationCap={row:20,invoice:50,statement:1000,candidates:50};
