import {inspectInvoiceXML} from './safe-invoice-xml.js';
import {readBoundedZipMembers} from './safe-invoice-zip.js';
import {readBoundedBytes} from './request-limits.js';
export const PUBLIC_VAT='https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva';
export const PUBLIC_EFACTURA='https://webservicesp.anaf.ro/api/registruroefactura/v1/interogare';
export const PUBLIC_AGRIC='https://webservicesp.anaf.ro/RegAgric/api/v2/ws/agric';
export const PUBLIC_CULT='https://webservicesp.anaf.ro/RegCult/api/v2/ws/cult';
export const PUBLIC_ANNUAL='https://webservicesp.anaf.ro/bilant';
const SAGA_ROOT='https://web.sagasoft.ro/api/v20260225/';
export const SAGA_TRIAL=SAGA_ROOT+'Situatii/GetBalanta';
export const SAGA_KINDS=['saga_trial','saga_account','saga_stock','saga_stock_report','saga_article','saga_catalog'];
const catalogRoutes={clients:'GetClienti',suppliers:'GetFurnizori',articles:'GetArticole',warehouses:'GetGestiuni',groups:'GetGrupe'};
export const isSagaKind=k=>SAGA_KINDS.includes(k);
const identifier=v=>typeof v==='string'&&/^[a-zA-Z0-9_. -]{1,60}$/.test(v)&&v.trim()===v&&v.length>0;

export const EVIDENCE_MAX_BYTES=524288;
export const SAGA_READBACK_ENV='SAGA_READBACK_ENABLED';
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const failure=(status,message)=>Object.assign(Error(message),{status});
const code=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0?String(v):typeof v==='string'&&/^\d{2,10}$/.test(v)?String(Number(v)):null;
const str=(v,max=250)=>typeof v==='string'&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
const rawValue=v=>typeof v==='boolean'?String(v):typeof v==='number'&&Number.isSafeInteger(v)?String(v):str(v,100);
const dateString=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const asDate=v=>v.split('-').reverse().join('.');
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),a=>a.toString(16).padStart(2,'0')).join('');
export function evidenceInput(b,today){
 if(!['efactura','agric','cult','annual','vies','vat','bnr',...SAGA_KINDS].includes(b?.kind)||!['sample','official'].includes(b?.mode)||b.confirm!==true||typeof b.client_id!=='string'||!b.client_id||b.client_id.length>100)throw failure(400,'Alege firma, verificarea, modul și confirmă consultarea.');
 const base={kind:b.kind,mode:b.mode,client_id:b.client_id};
 if(b.kind==='vies'){if(b.mode==='official'&&b.confirmLegitimateUse!==true)throw failure(400,'Confirmă scopul legitim al verificării TVA intracomunitare.');return {...base,confirmLegitimateUse:b.confirmLegitimateUse===true};}
 if(['efactura','agric','cult','vat','bnr'].includes(b.kind)){if(!dateString(b.date)||b.date<'2014-01-01'||b.date>today)throw failure(400,'Alege o dată de referință validă, nu în viitor.');return {...base,date:b.date};}
 if(b.kind==='annual'){if(typeof b.year!=='number'||!Number.isInteger(b.year)||b.year<2014||b.year>=Number(today.slice(0,4)))throw failure(400,'Alege un an între 2014 și anul precedent. Disponibilitatea depinde de ANAF.');return {...base,year:b.year};}
 if(['saga_account','saga_stock','saga_article'].includes(b.kind)){
  if(b.kind!=='saga_article'&&(!dateString(b.date)||b.date<'2014-01-01'||b.date>today))throw failure(400,'Data SAGA este invalidă.');
  if(b.kind==='saga_account'){if(!identifier(b.account)||!['C','D'].includes(b.side))throw failure(400,'Alege contul și tipul soldului.');return {...base,date:b.date,account:b.account,side:b.side};}
  if(!identifier(b.article))throw failure(400,'Cod articol neacceptat.');
  if(b.kind==='saga_article')return {...base,article:b.article};
  if(b.warehouse!==''&&!identifier(b.warehouse))throw failure(400,'Cod gestiune neacceptat.');return {...base,date:b.date,article:b.article,warehouse:b.warehouse};
 }
 if(b.kind==='saga_catalog'){if(!Object.hasOwn(catalogRoutes,b.catalog??''))throw failure(400,'Alege nomenclatorul.');return {...base,catalog:b.catalog};}
 if(!/^\d{4}-\d{2}$/.test(b.month??'')||!dateString(b.month+'-01')||b.month<'2014-01'||b.month>today.slice(0,7)||b.kind==='saga_trial'&&!['0','1'].includes(b.type))throw failure(400,'Alege o lună calendaristică și un tip de balanță.');
 const start=b.month+'-01',end=new Date(Date.UTC(Number(b.month.slice(0,4)),Number(b.month.slice(5,7)),0)).toISOString().slice(0,10);
 if(end>today)throw failure(400,'Alege o lună calendaristică încheiată.');
 return {...base,month:b.month,start,end,...(b.kind==='saga_trial'?{type:b.type}:{})};
}
async function jsonResponse(res){
 try{const bytes=await readBoundedBytes(res,EVIDENCE_MAX_BYTES,failure);const v=JSON.parse(dec.decode(bytes));if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v;}catch{void res.body?.cancel().catch(()=>{});throw failure(502,'Sursa nu a returnat un răspuns JSON acceptat în limita de 512 KiB.');}
}
async function publicResponse(url,options,fetcher){
 let r;try{r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/json','User-Agent':'Harvest Conta/0.1 (explicit public evidence)',...options.headers}});}catch{throw failure(502,'Serviciul public ANAF nu a răspuns. Reîncearcă manual.');}
 if(r.status===429){void r.body?.cancel().catch(()=>{});throw failure(429,'ANAF limitează solicitările. Reîncearcă mai târziu.');}
 if(!r.ok&&r.status!==404){void r.body?.cancel().catch(()=>{});throw failure(502,'Serviciul ANAF nu a confirmat rezultatul (HTTP '+r.status+').');}return r;
}
export async function readPublicEvidence(input,company,{fetcher=(u,o)=>fetch(u,o)}={}){
 const identity=code(company);if(!identity)throw failure(400,'CUI invalid pentru această firmă.');
 if(input.kind==='vat'){
  const r=await publicResponse(PUBLIC_VAT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify([{cui:Number(identity),data:input.date}])},fetcher),v=await jsonResponse(r);
  if(!r.ok||v.cod!==200||v.message!=='SUCCESS'||!Array.isArray(v.found)||!Array.isArray(v.notFound)||v.found.length>1||v.notFound.length>1)throw failure(502,'Registrul TVA ANAF nu confirmă răspunsul pentru un singur CUI.');
  if(v.found.length===0&&v.notFound.length===1&&code(v.notFound[0])===identity)return {state:'not_found',rows:[]};
  const item=v.found[0],g=item?.date_generale;if(v.found.length!==1||v.notFound.length||code(g?.cui)!==identity||g.data!==input.date)throw failure(502,'CUI-ul sau data nu a fost confirmată de ANAF.');
  const fields=[['Înregistrare TVA',item.inregistrare_scop_Tva,'scpTVA'],['TVA la încasare',item.inregistrare_RTVAI,'statusTvaIncasare'],['Contribuabil inactiv',item.stare_inactiv,'statusInactivi'],['Plată defalcată TVA · istoric',item.inregistrare_SplitTVA,'statusSplitTVA'],['Registrul RO e-Factura',g,'statusRO_e_Factura']];
  if(fields.some(([,group,key])=>typeof group?.[key]!=='boolean'))throw failure(502,'Starea fiscală publicată nu este complet confirmată.');
  const rows=fields.map(([label,group,key])=>({label,value:group[key]?'Da':'Nu'}));
  for(const [label,group,key] of [['TVA la încasare · început',item.inregistrare_RTVAI,'dataInceputTvaInc'],['TVA la încasare · sfârșit',item.inregistrare_RTVAI,'dataSfarsitTvaInc'],['Inactivare',item.stare_inactiv,'dataInactivare'],['Reactivare',item.stare_inactiv,'dataReactivare'],['Radiere',item.stare_inactiv,'dataRadiere'],['Plată defalcată · început',item.inregistrare_SplitTVA,'dataInceputSplitTVA'],['Plată defalcată · anulare',item.inregistrare_SplitTVA,'dataAnulareSplitTVA']])rows.push({label,value:dateString(group?.[key])?group[key]:null});
  return {state:'reported',rows};
 }
 if(input.kind==='efactura'){
  const r=await publicResponse(PUBLIC_EFACTURA,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify([{cui:Number(identity),data:input.date}])},fetcher),v=await jsonResponse(r);
  if(!Array.isArray(v.found)||!Array.isArray(v.notFound)||v.found.length>1||v.notFound.length>1)throw failure(502,'Registrul nu a confirmat interpretarea răspunsului pentru un singur CUI.');
  if(v.found.length===0&&v.notFound.length===1&&code(v.notFound[0])===identity)return {state:'not_found',rows:[]};
  if(!r.ok||v.found.length!==1||v.notFound.length||code(v.found[0]?.cui)!==identity)throw failure(502,'Identitatea firmei din răspuns nu corespunde solicitării.');
  const row=v.found[0],fields=[['Registru','registru'],['Categorie','categorie'],['Stare publicată','stare'],['Înscriere','dataInscriere'],['Renunțare','dataRenuntare'],['Radiere','dataRadiere'],['Opțiune B2G','dataOptiuneB2G']];
  if(rawValue(row.stare)===null)throw failure(502,'Registrul nu a indicat starea declarată.');
  return {state:'reported',rows:fields.map(([label,k])=>({label,value:rawValue(row[k])}))};
 }
 if(['agric','cult'].includes(input.kind)){
  const agric=input.kind==='agric',url=agric?PUBLIC_AGRIC:PUBLIC_CULT,suffix=agric?'Agric':'Cult';
  const r=await publicResponse(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify([{cui:Number(identity),data:input.date}])},fetcher),v=await jsonResponse(r);
  if(!r.ok||v.cod!==200||v.message!=='SUCCESS'||!Array.isArray(v.found)||v.found.length>1)throw failure(502,'Registrul special ANAF nu a confirmat o listă validă.');
  if(!v.found.length)return {state:'not_found',rows:[]};
  const item=v.found[0];if(code(item?.cui)!==identity||item.data!==input.date||typeof item['statusReg'+suffix]!=='boolean')throw failure(502,'CUI-ul, data sau starea registrului special nu a fost confirmată.');
  return {state:'reported',rows:[{label:'Stare publicată',value:String(item['statusReg'+suffix])},{label:'Înscriere',value:rawValue(item['dataInceputReg'+suffix])},{label:'Radiere',value:rawValue(item['dataAnulareReg'+suffix])}]};
 }
 if(input.kind!=='annual')throw failure(400,'Consultare necunoscută.');
 const url=PUBLIC_ANNUAL+'?'+new URLSearchParams({an:String(input.year),cui:identity}),r=await publicResponse(url,{method:'GET'},fetcher);
 if(!r.ok){void r.body?.cancel().catch(()=>{});throw failure(502,'ANAF nu a confirmat disponibilitatea indicatorilor pentru acest an (HTTP '+r.status+').');}
 const v=await jsonResponse(r);if(code(v.cui)!==identity||String(v.an)!==String(input.year)||!Array.isArray(v.i)||v.i.length<1||v.i.length>200)throw failure(502,'Anul, CUI-ul sau lista de indicatori nu a fost confirmată.');
 const seen=new Set(),rows=[];for(const item of v.i){const id=str(item?.indicator,40),label=str(item?.val_den_indicator,350),value=rawValue(item?.val_indicator);if(!id||!label||seen.has(id)||!/^[-+]?[0-9]+(?:[.,][0-9]+)?$/.test(value??''))throw failure(502,'Indicator lipsă, repetat sau valoare ambiguă. Nu afișăm un rezultat parțial.');seen.add(id);rows.push({label:id+' · '+label,value});}
 return {state:'reported',rows};
}
function validXML(bytes,expected){const t=dec.decode(bytes),root=inspectInvoiceXML(t);if(expected&&root.local!==expected||root.namespace!==''||/^(?:html|error|TaskResponse)$/i.test(root.local))throw Error('invalid XML');return bytes;}
function base64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
async function fileResult(bytes,format,root){if(format==='xml')validXML(bytes,root);else {const members=await readBoundedZipMembers(bytes,{limits:{compressed:EVIDENCE_MAX_BYTES,entry:2097152,total:2097152,entries:1,ratio:250}});if(members.length!==1)throw Error();validXML(enc.encode(members[0].text));}return {state:'downloadable',format,bytes:bytes.length,sha256:await digest(bytes),base64:base64(bytes)};}
const validKey=v=>typeof v==='string'&&v.length>=10&&v.length<=4096&&/^[\x21-\x7E]+$/.test(v);
export function sagaReadRequest(input){
 if(input.kind==='saga_trial')return {url:SAGA_TRIAL,params:{dataStart:asDate(input.start),dataEnd:asDate(input.end),tipBalanta:input.type},format:'xml',root:'Balanta'};
 if(input.kind==='saga_stock_report')return {url:SAGA_ROOT+'Situatii/GetSituatieStocuri',params:{dataStart:asDate(input.start),dataEnd:asDate(input.end)},format:'xml',root:'Situatie'};
 if(input.kind==='saga_account')return {url:SAGA_ROOT+'Situatii/GetSoldCont',params:{data:asDate(input.date),cont:input.account,tip:input.side},format:'json',label:'Sold '+(input.side==='D'?'debit':'credit')};
 if(input.kind==='saga_stock')return {url:SAGA_ROOT+'Situatii/GetStocArticol',params:{codArticol:input.article,...(input.warehouse?{gestiune:input.warehouse}:{}),data:asDate(input.date)},format:'json',label:'Stoc'};
 if(input.kind==='saga_article')return {url:SAGA_ROOT+'Situatii/GetArticol',params:{codArticol:input.article},format:'xml',root:'Articol'};
 if(input.kind==='saga_catalog'&&Object.hasOwn(catalogRoutes,input.catalog))return {url:SAGA_ROOT+'Export/'+catalogRoutes[input.catalog],params:{},format:'zip'};
 throw failure(400,'Operațiune SAGA neacceptată.');
}
export async function readSagaTrial(input,{key,company,fetcher=(u,o)=>fetch(u,o)}){
 if(!validKey(key)||!/^\d{2,10}$/.test(company))throw failure(400,'Cheie sau CUI invalid.');
 const request=sagaReadRequest(input),q=new URLSearchParams(request.params).toString();let r;try{r=await fetcher(request.url+(q?'?'+q:''),{method:'GET',headers:{Authorization:'Bearer '+key,'X-Saga-Cod-Fiscal':company,Accept:request.format==='json'?'application/json':request.format==='zip'?'application/zip':'application/xml'},redirect:'error',signal:AbortSignal.timeout(20000)});}catch{return {httpStatus:null,token:null,reauthorize:true,result:null};}
 const raw=r.headers.get('X-Saga-Refresh-Token'),token=validKey(raw)?raw:null,reauthorize=raw!==null&&!token||[401,403].includes(r.status)||r.status>=500;
 let result=null;if(r.status===200){try{if(request.format==='json'){const v=await jsonResponse(r);if(v.success===true&&typeof v.data==='string'&&/^-?\d{1,16}(?:\.\d{1,12})?$/.test(v.data))result={state:'reported',rows:[{label:request.label,value:v.data}]};}else result=await fileResult(await readBoundedBytes(r,EVIDENCE_MAX_BYTES,failure),request.format,request.root);}catch{void r.body?.cancel().catch(()=>{});}}else{void r.body?.cancel().catch(()=>{});}
 return {httpStatus:r.status,token,reauthorize,result};
}
export async function sampleEvidence(input){
 if(input.kind==='vat')return {state:'reported',rows:['Înregistrare TVA','TVA la încasare','Contribuabil inactiv','Plată defalcată TVA · istoric','Registrul RO e-Factura'].map(label=>({label,value:'Exemplu fictiv, fără statut real'}))};
 if(input.kind==='bnr')return {state:'reported',rows:[{label:'1 EUR',value:'4.1234 RON · EXEMPLU fictiv'},{label:'100 JPY',value:'3.0123 RON · EXEMPLU fictiv'}],publication_date:null};
 if(input.kind==='vies')return {state:'reported',rows:[{label:'Rezultat',value:'Exemplu fictiv, nu validare TVA'},{label:'Dată',value:null}]};
 if(input.kind==='efactura')return {state:'reported',rows:[{label:'Registru',value:'EXEMPLU FICTIV'},{label:'Stare publicată',value:'Exemplu, nu statut real'},{label:'Înscriere',value:null}]};
 if(['agric','cult'].includes(input.kind))return {state:'reported',rows:[{label:'Stare publicată',value:'Exemplu fictiv, fără statut real'},{label:'Înscriere',value:null},{label:'Radiere',value:null}]};
 if(input.kind==='annual')return {state:'reported',rows:[{label:'EX1 · Indicator fictiv A',value:'123000'},{label:'EX2 · Indicator fictiv B',value:'45600'}]};
 if(['saga_account','saga_stock'].includes(input.kind))return {state:'reported',rows:[{label:input.kind==='saga_account'?'Sold fictiv':'Stoc fictiv',value:'123.4567'}]};
 return fileResult(enc.encode('<?xml version="1.0" encoding="UTF-8"?><ExempluFictivHarvest><Operatiune>'+input.kind+'</Operatiune><Luna>'+(input.month??'')+'</Luna><Tip>'+(input.type??'')+'</Tip><Nota>Nu este o schema SAGA sau o balanta reala</Nota></ExempluFictivHarvest>'),'xml');
}
