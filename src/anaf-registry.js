import {romanianDay,SPV_MAX_DAYS,parseSpvDateTime} from 'anaf-js/spv';
import {cui} from './documents.js';
export {SPV_MAX_DAYS,parseSpvDateTime};
export const ANAF_REGISTRY='https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva';
export class RegistryError extends Error {
 constructor(message,status=502){super(message);this.status=status;}
}
// Use the global fetch directly in Workers, not an unbound reference.
export async function lookupCompany(cif,{fetcher=(url,opts)=>fetch(url,opts),date=romanianDay(new Date())}={}){
 const code=cui(cif);if(!/^\d{2,10}$/.test(code))throw new RegistryError('CUI invalid.',400);
 let res;
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),15000);
 try{
  res=await fetcher(ANAF_REGISTRY,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json','User-Agent':'Harvest Conta/0.1 (public registry lookup)'},body:JSON.stringify([{cui:Number(code),data:date}]),redirect:'error',signal:controller.signal});
  if(res.status===429)throw new RegistryError('ANAF limitează solicitările. Reîncercați mai târziu.',429);
  if(!res.ok&&res.status!==404)throw new RegistryError('Registrul ANAF a răspuns cu HTTP '+res.status+'. Completați datele manual.');
  let data;
  try{data=await res.json();}catch{throw new RegistryError('Registrul ANAF nu a returnat date JSON (HTTP '+res.status+'). Completați datele manual.');}
  if(!Array.isArray(data.found))throw new RegistryError('Format răspuns ANAF nevalid. Completați datele manual.');
  const record=data.found.find(r=>String(r.date_generale?.cui)===String(Number(code)));
  if(!record){
   if(Array.isArray(data.notFound)&&data.notFound.some(x=>String(x)===String(Number(code))))return null;
   throw new RegistryError('ANAF nu a confirmat rezultatul pentru CUI. Completați datele manual.');
  }
  if(!res.ok||!String(record.date_generale?.denumire??'').trim())throw new RegistryError('Răspuns ANAF incomplet. Completați datele manual.');
  return {name:String(record.date_generale.denumire),cui:code,address:String(record.date_generale.adresa??''),vat:typeof record.inregistrare_scop_Tva?.scpTVA==='boolean'?record.inregistrare_scop_Tva.scpTVA:null,inactive:typeof record.stare_inactiv?.statusInactivi==='boolean'?record.stare_inactiv.statusInactivi:null,lookupDate:date};
 }catch(e){
  if(e instanceof RegistryError)throw e;
  throw new RegistryError(controller.signal.aborted?'Registrul ANAF nu a răspuns în 15 secunde. Completați datele manual.':'Conexiunea către registrul ANAF a eșuat. Completați datele manual.');
 }finally{clearTimeout(timer);}
}
