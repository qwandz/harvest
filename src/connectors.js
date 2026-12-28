// Read-only adapters. URLs are fixed by us, not by user input. Do not follow remote links.
// Catalogue status differs from a working verified connection; no provider is auto-enrolled.
import {accountingDay,validDueDate} from './workflow.js';
export const CONNECTOR_CATALOG=Object.freeze([
 {id:'fgo',name:'FGO',type:'api',description:'Previzualizare facturi emise; balanță și solduri FGO cu drepturi distincte, activare reală separată.',docs:'https://api.fgo.ro/docs',how:'Setări → Utilizatori → utilizator API v2 pentru firma exactă. Acordă facturi:citire numai pentru facturi; pentru raportul ales, contabilitate:citire sau solduri:citire. Abonament eligibil FGO.',fields:'token',preview:'Facturi emise · primele 25 din ultimele 30 de zile'},
 {id:'oblio',name:'Oblio',type:'api',description:'Facturare, nomenclatoare și documente.',docs:'https://www.oblio.eu/api/',how:'Setări → Date Cont → API secret. Folosește contul autorizat pentru firma selectată.',fields:'email-token',preview:'Facturi emise · maximum 25 din ultimele 7 zile'},
 {id:'smartbill',name:'SmartBill Facturare / Gestiune',type:'api',description:'Acces API v3; nomenclator TVA, produse și parteneri.',docs:'https://api.smartbill.ro/',how:'Contul SmartBill → Integrări → token API pentru firma selectată. Alege exact CUI-ul din SmartBill.',fields:'token-vat',preview:'Cote TVA configurate în firma selectată · maximum 25'},
 {id:'smartbill-conta',name:'SmartBill Conta',type:'planned',description:'Rapoarte, balanță, fișe și plan de conturi prin API separat; necesită cont autorizat și validare.',docs:'https://ajutorconta.smartbill.ro/article/1276-integrare-api-smartbill-conta'},
 {id:'facturis',name:'Facturis Online',type:'planned',description:'API de facturare și gestiune; exporturi compatibile cu contabilitatea.',docs:'https://facturis-online.ro/apidoc/'},
 {id:'winmentor',name:'WinMENTOR / Enterprise',type:'planned',description:'Importuri documentate TXT/XLS, REST pentru Enterprise; necesită configurare locală.',docs:'https://portal.winmentor.ro/wme/produse/web-rest-server/'},
 {id:'nexus',name:'Nexus ERP',type:'planned',description:'API de citire și import ERP; instanța proprie necesită o punte autorizată.',docs:'https://www.docs.nexuserp.ro/articol/citire-facturi-clienti/4340'},
 {id:'ciel',name:'CIEL',type:'planned',description:'Schimburi prin fișiere; confirmă produsul și versiunea înainte de mapare.',docs:'https://ciel.ro/'},
 {id:'nextup',name:'Symfonia / NextUp ERP',type:'planned',description:'API JSON-RPC documentat în sandbox; accesul și ediția necesită confirmare.',docs:'https://sandbox.nextup.ro/intro/'},
 {id:'keez',name:'Keez',type:'planned',description:'API facturi OAuth2 și schimb de fișiere; necesită verificarea drepturilor și a formatului.',docs:'https://app.keez.ro/help/api/auth.html'},
 {id:'seniorerp',name:'SeniorERP',type:'planned',description:'Exporturi în fișiere; contract API general neconfirmat.',docs:'https://seniorsoftware.ro/erp/seniorerp/'},
 {id:'standard',name:'Fișiere standard',type:'files',description:'XML UBL e-Factura, arhive ANAF, PDF, CSV și CAMT bancar; deja disponibile în Harvest.',docs:'https://www.anaf.ro/'}
]);
export const activeConnector=id=>CONNECTOR_CATALOG.find(x=>x.id===id&&x.type==='api');
const asCui=v=>String(v??'').trim().replace(/^RO/i,'').replace(/\s+/g,'');
const safeToken=v=>typeof v==='string'&&v.length>=10&&v.length<=2048&&/^[\x21-\x7e]+$/.test(v);
const emailOk=v=>typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export function connectorCredentials(provider,input){
 if(!activeConnector(provider)||!safeToken(input?.token))throw Error('Introdu cheia API validă.');
 if(provider==='oblio'&&!emailOk(input.email))throw Error('Introdu emailul contului Oblio.');
 return {token:input.token,...(provider==='oblio'?{email:input.email.trim()}:{}),...(provider==='smartbill'?{vatPrefix:input.vatPrefix===true}:{})};
}
const fixed=(message,status=null)=>Object.assign(Error(message),{httpStatus:status});
async function boundedJSON(url,opts,fetcher){
 let r;
 try{r=await fetcher(url,{...opts,redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json',...opts.headers}})}catch{throw fixed('Serviciul nu răspunde. Reîncearcă mai târziu.')}
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw fixed(r.status===401||r.status===403?'Acces refuzat. Verifică cheia, CUI-ul și drepturile.':r.status===429?'Limita API a fost atinsă. Reîncearcă mai târziu.':'Serviciul a răspuns cu HTTP '+r.status+'.',r.status)}
 if(!r.body||Number(r.headers.get('content-length')||0)>500_000)throw fixed('Răspuns prea mare sau nevalid.');
 const reader=r.body.getReader(),decoder=new TextDecoder();let size=0,s='';
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>500_000){await reader.cancel();throw fixed('Răspuns prea mare. Redu perioada.')}s+=decoder.decode(value,{stream:true})}s+=decoder.decode();return JSON.parse(s)}catch(e){throw e.httpStatus!==undefined?e:fixed('Răspunsul nu a putut fi validat.')}finally{reader.releaseLock()}
}
function invoiceRef(series,number,day,total,currency,status){
 if(!String(series??'').trim()||!String(number??'').trim()||!validDueDate(day)||!/^[A-Z]{3}$/.test(String(currency??'')))throw fixed('Structură factură nevalidă; nu au fost preluate date.');
 const amount=typeof total==='number'||typeof total==='string'&&total.trim()!==''?Number(total):NaN;
 if(!Number.isFinite(amount)||Math.abs(amount)>1e12)throw fixed('Sumă factură nevalidă.');
 return {reference:String(series).slice(0,50)+' '+String(number).slice(0,50),day,total:amount,currency,status:String(status??'').slice(0,40)};
}
const auth=token=>({Authorization:'Bearer '+token});
const ago=(today,days)=>{let d=new Date(today+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-days+1);return d.toISOString().slice(0,10)};
const docsUrl=(base,query)=>base+'?'+new URLSearchParams(query);
export async function readConnector(provider,cred,company,{preview=false,fetcher=fetch,today=accountingDay()}={}){
 const code=asCui(company);if(!/^\d{2,10}$/.test(code)||!activeConnector(provider))throw fixed('Selectează o firmă și un conector valid.');
 const key=connectorCredentials(provider,cred);
 if(provider==='fgo'){
  const headers={...auth(key.token),'Fgo-Cod-Unic':code};
  const identity=await boundedJSON('https://api.fgo.ro/v2/identitate',{method:'GET',headers},fetcher);
  const scopes=identity?.data?.drepturi;
  if(!Array.isArray(scopes)||!scopes.includes('facturi:citire'))throw fixed('Cheia FGO nu are dreptul facturi:citire.');
  if(!preview)return {message:'Firma și dreptul de citire FGO sunt confirmate.'};
  const q={data_emitere_de_la:ago(today,30),data_emitere_pana_la:today,fields:'serie,numar,data_emitere,valoare_totala,valuta,status',limit:'25'};
  const data=await boundedJSON(docsUrl('https://api.fgo.ro/v2/facturi',q),{method:'GET',headers},fetcher);
  if(!Array.isArray(data?.data)||!data.meta?.pagination)throw fixed('Listă FGO nevalidă.');
  return {message:'Facturi emise FGO · numai previzualizare.',from:q.data_emitere_de_la,to:today,rows:data.data.slice(0,25).map(x=>invoiceRef(x.serie,x.numar,x.data_emitere,x.valoare_totala,x.valuta,x.status)),more:!!data.meta.pagination.next_cursor||data.data.length>25,kind:'invoices'};
 }
 if(provider==='oblio'){
  const token=await boundedJSON('https://www.oblio.eu/api/authorize/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:key.email,client_secret:key.token})},fetcher);
  if(!safeToken(token?.access_token)||String(token.token_type).toLowerCase()!=='bearer')throw fixed('Autorizare Oblio nevalidă.');
  const headers=auth(token.access_token);
  const companies=await boundedJSON('https://www.oblio.eu/api/nomenclature/companies',{method:'GET',headers},fetcher);
  if(Number(companies?.status)!==200||!Array.isArray(companies.data))throw fixed('Lista firmelor Oblio nu a putut fi verificată.');
  const match=companies.data.filter(x=>asCui(x.cif)===code);if(match.length!==1)throw fixed('CUI-ul selectat nu este autorizat în Oblio.');
  const q={cif:String(match[0].cif),issuedAfter:ago(today,7),issuedBefore:today};
  // Even connection verification exercises the exact selected company's read path.
  if(!preview){const series=await boundedJSON(docsUrl('https://www.oblio.eu/api/nomenclature/series',{cif:q.cif}),{method:'GET',headers},fetcher);if(Number(series?.status)!==200||!Array.isArray(series.data))throw fixed('Accesul la firma Oblio nu a fost confirmat.');return {message:'Firma și accesul la nomenclator Oblio sunt confirmate.'}}
  const list=await boundedJSON(docsUrl('https://www.oblio.eu/api/docs/invoice/list',q),{method:'GET',headers},fetcher);
  if(Number(list?.status)!==200||!Array.isArray(list.data))throw fixed('Listă Oblio nevalidă.');
  return {message:'Facturi emise Oblio · numai previzualizare.',from:q.issuedAfter,to:today,rows:list.data.slice(0,25).map(x=>invoiceRef(x.seriesName,x.number,x.issueDate,x.total,x.currency,String(x.canceled)==='1'?'anulată':String(x.draft)==='1'?'ciornă':'emisă')),more:list.data.length>25,kind:'invoices'};
 }
 const cif=(key.vatPrefix?'RO':'')+code;
 const data=await boundedJSON('https://ws.smartbill.ro/SBORO/api/v3/companies/'+encodeURIComponent(cif)+'/vat-rates?limit='+(preview?25:1),{method:'GET',headers:auth(key.token)},fetcher);
 if(!Array.isArray(data?.items)||!data.pagination||!Object.hasOwn(data.pagination,'next'))throw fixed('Nomenclator SmartBill nevalid.');
 if(!preview)return {message:'Accesul la nomenclatorul TVA SmartBill este confirmat pentru CUI-ul selectat.'};
 const rows=data.items.slice(0,25).map(x=>{if(typeof x.name!=='string'||typeof x.percentage!=='number'||!Number.isFinite(x.percentage)||x.percentage<0||x.percentage>100)throw fixed('Cotă TVA nevalidă.');return {name:x.name.slice(0,120),percentage:x.percentage,reverse:x.isReverseCharge===true}});
 return {message:'Nomenclator TVA SmartBill · numai previzualizare.',rows,more:!!data.pagination.next||data.items.length>25,kind:'vat'};
}
