import {XMLValidator} from 'fast-xml-parser';
import {readBoundedBytes} from './request-limits.js';
export const PUBLIC_EFACTURA='https://webservicesp.anaf.ro/api/registruroefactura/v1/interogare';
export const PUBLIC_AGRIC='https://webservicesp.anaf.ro/RegAgric/api/v2/ws/agric';
export const PUBLIC_CULT='https://webservicesp.anaf.ro/RegCult/api/v2/ws/cult';
export const PUBLIC_ANNUAL='https://webservicesp.anaf.ro/bilant';
export const SAGA_TRIAL='https://web.sagasoft.ro/api/v20260225/Situatii/GetBalanta';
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
 if(!['efactura','agric','cult','annual','vies','saga_trial'].includes(b?.kind)||!['sample','official'].includes(b?.mode)||b.confirm!==true||typeof b.client_id!=='string'||!b.client_id||b.client_id.length>100)throw failure(400,'Alege firma, verificarea, modul și confirmă consultarea.');
 const base={kind:b.kind,mode:b.mode,client_id:b.client_id};
 if(b.kind==='vies'){if(b.mode==='official'&&b.confirmLegitimateUse!==true)throw failure(400,'Confirmă scopul legitim al verificării TVA intracomunitare.');return {...base,confirmLegitimateUse:b.confirmLegitimateUse===true};}
 if(['efactura','agric','cult'].includes(b.kind)){if(!dateString(b.date)||b.date<'2014-01-01'||b.date>today)throw failure(400,'Alege o dată de referință validă, nu în viitor.');return {...base,date:b.date};}
 if(b.kind==='annual'){if(typeof b.year!=='number'||!Number.isInteger(b.year)||b.year<2014||b.year>=Number(today.slice(0,4)))throw failure(400,'Alege un an între 2014 și anul precedent. Disponibilitatea depinde de ANAF.');return {...base,year:b.year};}
 if(!/^\d{4}-\d{2}$/.test(b.month??'')||!dateString(b.month+'-01')||b.month<'2014-01'||b.month>today.slice(0,7)||!['0','1'].includes(b.type))throw failure(400,'Alege o lună calendaristică și un tip de balanță.');
 const start=b.month+'-01',end=new Date(Date.UTC(Number(b.month.slice(0,4)),Number(b.month.slice(5,7)),0)).toISOString().slice(0,10);
 if(end>today)throw failure(400,'Alege o lună calendaristică încheiată.');
 return {...base,month:b.month,start,end,type:b.type};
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
function validXML(bytes){const t=dec.decode(bytes),root=t.replace(/^\s*<\?xml\s[^?]*\?>/,'').trimStart();if(!root||/<!DOCTYPE|<!ENTITY|<\?|\x00/i.test(root)||!/^<[A-Za-z_][A-Za-z0-9_.:-]*(?:[\s/>])/.test(root)||/^<(?:[\w.-]+:)?(?:html|error|TaskResponse)\b/i.test(root)||XMLValidator.validate(t)!==true)throw Error('invalid XML');return bytes;}
function base64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
async function xmlResult(bytes){validXML(bytes);return {state:'downloadable',bytes:bytes.length,sha256:await digest(bytes),base64:base64(bytes)};}
const validKey=v=>typeof v==='string'&&v.length>=10&&v.length<=4096&&/^[\x21-\x7E]+$/.test(v);
export async function readSagaTrial(input,{key,company,fetcher=(u,o)=>fetch(u,o)}){
 if(!validKey(key)||!/^\d{2,10}$/.test(company))throw failure(400,'Cheie sau CUI invalid.');
 let r;try{r=await fetcher(SAGA_TRIAL+'?'+new URLSearchParams({dataStart:asDate(input.start),dataEnd:asDate(input.end),tipBalanta:input.type}),{method:'GET',headers:{Authorization:'Bearer '+key,'X-Saga-Cod-Fiscal':company,Accept:'application/xml'},redirect:'error',signal:AbortSignal.timeout(20000)});}catch{return {httpStatus:null,token:null,reauthorize:true,result:null};}
 const raw=r.headers.get('X-Saga-Refresh-Token'),token=validKey(raw)?raw:null,reauthorize=raw!==null&&!token||[401,403].includes(r.status)||r.status>=500;
 let result=null;if(r.status===200){try{result=await xmlResult(await readBoundedBytes(r,EVIDENCE_MAX_BYTES,failure))}catch{void r.body?.cancel().catch(()=>{});}}else{void r.body?.cancel().catch(()=>{});}
 return {httpStatus:r.status,token,reauthorize,result};
}
export async function sampleEvidence(input){
 if(input.kind==='vies')return {state:'reported',rows:[{label:'Rezultat',value:'Exemplu fictiv, nu validare TVA'},{label:'Dată',value:null}]};
 if(input.kind==='efactura')return {state:'reported',rows:[{label:'Registru',value:'EXEMPLU FICTIV'},{label:'Stare publicată',value:'Exemplu, nu statut real'},{label:'Înscriere',value:null}]};
 if(['agric','cult'].includes(input.kind))return {state:'reported',rows:[{label:'Stare publicată',value:'Exemplu fictiv, fără statut real'},{label:'Înscriere',value:null},{label:'Radiere',value:null}]};
 if(input.kind==='annual')return {state:'reported',rows:[{label:'EX1 · Indicator fictiv A',value:'123000'},{label:'EX2 · Indicator fictiv B',value:'45600'}]};
 return xmlResult(enc.encode('<?xml version="1.0" encoding="UTF-8"?><ExempluFictivHarvest><Luna>'+input.month+'</Luna><Tip>'+input.type+'</Tip><Nota>Nu este o schema SAGA sau o balanta reala</Nota></ExempluFictivHarvest>'));
}
