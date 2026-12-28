// MF technical contract: https://mfinante.gov.ro/static/10/eFactura/prezentare_decont_precompletat.pdf
// OAuth GET /decont/ws/v1/info?cui=&an=&luna= returns a ZIP of two JSON files.
// Public contract does not identify exact current schema, filenames or how a
// service-specific OAuth application is registered. No token input or live route.
import {inspectBoundedZip,readBoundedZipMembers} from './safe-invoice-zip.js';
import {readBoundedBytes} from './request-limits.js';
export const ETVA_URL='https://api.anaf.ro/decont/ws/v1/info';
export const ETVA_LIMITS=Object.freeze({compressed:2_097_152,entry:2_097_152,total:4_194_304,entries:2,ratio:150});
const err=(status,message)=>Object.assign(Error(message),{status});
const nonemptyObject=v=>v!==null&&typeof v==='object'&&(Array.isArray(v)?v.length>0:Object.keys(v).length>0);
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const jsonName=(bytes,flags)=>{let name;try{name=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{throw err(422,'Nume membru ZIP invalid.');}if(!name||name.length>160||(!(flags&0x800)&&bytes.some(x=>x>127))||name!==name.trim()||name.includes('..')||!(/^[\p{L}\p{N}_][\p{L}\p{N}_. -]*\.json$/iu.test(name)))throw err(422,'Arhiva trebuie să aibă numai două fișiere JSON simple, fără directoare.');return name;};
const policy={limits:ETVA_LIMITS,namePolicy:jsonName,centralBytes:8192};
export async function inspectEtvaPackage(bytes){
 try{const entries=inspectBoundedZip(bytes,policy);if(entries.length!==2)throw Error();const members=await readBoundedZipMembers(bytes,policy);if(members.length!==2||members.some(x=>!nonemptyObject(JSON.parse(x.text))))throw Error();
  return {state:'container_only',archive_sha256:await sha(bytes),archive_bytes:bytes.length,members:entries.map(x=>({name:x.name,bytes:x.size})),schema:'unverified',identity:'not_checked',period:'not_checked'};
 }catch{throw err(422,'Arhiva RO e-TVA nu corespunde verificării locale: exact două fișiere JSON UTF-8, fără conținut suplimentar și în limitele afișate. Verifică originalul în portal.');}
}
export function etvaPeriod(month,today){
 if(typeof month!=='string'||!/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(month)||month<'2024-01'||month>=today.slice(0,7))throw err(400,'Alege o lună încheiată, din 2024 sau ulterior. Confirmă separat perioada oficială aplicabilă.');return {year:Number(month.slice(0,4)),month:Number(month.slice(5,7))};
}
// Isolated server-side transport foundation. Caller must prove explicit service
// authorization and CUI scope independently; never reuse an e-Factura token.
// No production fetch default, no application route or storage.
export async function fetchEtvaPackage({service,accessToken,companyCui,period,today},{fetcher}={}){
 if(service!=='etva'||typeof fetcher!=='function'||typeof accessToken!=='string'||accessToken.length>16000||!(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(accessToken))||typeof companyCui!=='string'||!(/^[1-9]\d{1,9}$/.test(companyCui)))throw err(400,'Sunt necesare un transport autorizat separat RO e-TVA și CUI-ul firmei.');
 const {year,month}=etvaPeriod(period,today);let r;try{r=await fetcher(ETVA_URL+'?'+new URLSearchParams({cui:companyCui,an:String(year),luna:String(month)}),{method:'GET',headers:{Authorization:'Bearer '+accessToken,Accept:'application/zip, application/octet-stream'},redirect:'error',signal:AbortSignal.timeout(20000)});}catch{throw err(502,'RO e-TVA nu a răspuns.');}
 if(r.status!==200){void r.body?.cancel().catch(()=>{});throw err(r.status===429?429:502,'RO e-TVA nu a confirmat arhiva (HTTP '+r.status+'). Verifică autorizarea și perioada; nu presupune lipsa obligației.');}
 let bytes;try{bytes=await readBoundedBytes(r,ETVA_LIMITS.compressed,err);}catch{void r.body?.cancel().catch(()=>{});throw err(502,'RO e-TVA a returnat un fișier peste limită sau incomplet.');}
 return {requested_cui:companyCui,requested_month:period,inspection:await inspectEtvaPackage(bytes),bytes};
}
