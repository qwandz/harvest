import {romanianDay,SPV_MAX_DAYS,parseSpvDateTime} from 'anaf-js/spv';
import {cui} from './documents.js';
export {SPV_MAX_DAYS,parseSpvDateTime};
export const ANAF_REGISTRY='https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva';
// Authoritative public registry. Return minimal company fields only after an accountant clicks lookup.
export async function lookupCompany(cif,{fetcher=fetch,date=romanianDay(new Date())}={}){
 const code=cui(cif);if(!/^\d{2,10}$/.test(code))throw Error('CUI invalid.');
 const res=await fetcher(ANAF_REGISTRY,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify([{cui:Number(code),data:date}]),redirect:'error',signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error('Registrul ANAF indisponibil.');const data=await res.json();const record=(data.found??[]).find(r=>String(r.date_generale?.cui)===String(Number(code)));if(!record)return null;
 return {name:String(record.date_generale?.denumire??''),cui:code,address:String(record.date_generale?.adresa??''),vat:record.inregistrare_scop_Tva?.scpTVA??null,inactive:record.stare_inactiv?.statusInactivi??null,lookupDate:date};
}
