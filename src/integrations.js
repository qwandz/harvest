import {safeAnafOAuthError} from './anaf-auth-diagnostics.js';
// Referințe oficiale: ANAF OAuth, RO e-Factura și SAGA WEB.
export const ANAF_AUTH='https://logincert.anaf.ro/anaf-oauth2/v1/authorize';
export const ANAF_TOKEN='https://logincert.anaf.ro/anaf-oauth2/v1/token';
export const ANAF_HELLO='https://api.anaf.ro/TestOauth/jaxrs/hello';
export const ANAF_BASE='https://api.anaf.ro/prod/FCTEL/rest/';
// ANAF's gateway may refuse anonymous automated clients. Identify the product
// only; never the cabinet, firm or user.
export const ANAF_AGENT='HarvestConta/1.0';
export const SAGA_BALANCE='https://web.sagasoft.ro/api/v20260225/Situatii/GetSoldCont';
export const validCredential=x=>typeof x==='string'&&x.length>=8&&x.length<=2048&&/^[\x21-\x7E]+$/.test(x)&&!x.includes(':');
export function callbackUrl(origin){const u=new URL(origin);if(u.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(u.hostname))throw Error('Este necesară o adresă HTTPS.');return u.origin+'/api/anaf/callback';}
export function authorizeUrl(config,state){return ANAF_AUTH+'?'+new URLSearchParams({response_type:'code',token_content_type:'jwt',client_id:config.clientId,redirect_uri:config.redirectUri,state});}
async function anafTokenJson(r,max){
 const reader=r.body?.getReader();if(!reader)return null;
 let size=0,parts=[];try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return null}parts.push(value)}
 const buf=new Uint8Array(size);let offset=0;for(const p of parts){buf.set(p,offset);offset+=p.byteLength}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf))}catch{return null}finally{try{reader.releaseLock()}catch{}}
}
export async function exchangeAnaf(config,params,{fetcher=(u,o)=>fetch(u,o)}={}){
 let r;try{r=await fetcher(ANAF_TOKEN,{method:'POST',headers:{Authorization:'Basic '+btoa(config.clientId+':'+config.clientSecret),'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json','User-Agent':ANAF_AGENT},body:new URLSearchParams({...params,token_content_type:'jwt'}),redirect:'error',signal:AbortSignal.timeout(20000)})}catch{throw Object.assign(Error('Serviciul de token ANAF nu a răspuns.'),{status:502,anafAuthReason:'token_network'})}
 if(!r.ok){const d=await anafTokenJson(r,8192);throw Object.assign(Error('ANAF a refuzat autorizarea (HTTP '+r.status+').'),{status:502,httpStatus:r.status,anafAuthReason:'token_http',providerError:safeAnafOAuthError(d?.error)})}
 const t=await anafTokenJson(r,64000);if(typeof t?.access_token!=='string'||!t.access_token||t.access_token.length>16000)throw Object.assign(Error('Răspuns token ANAF invalid.'),{status:502,anafAuthReason:'token_response',providerError:safeAnafOAuthError(t?.error)});
 return {access_token:t.access_token,refresh_token:typeof t.refresh_token==='string'&&t.refresh_token.length<=16000?t.refresh_token:undefined,expires_in:Number(t.expires_in)||undefined,obtained:Math.floor(Date.now()/1000)};
}
export async function readAnafMessages(response){
 let d;try{d=await response.json()}catch{throw Object.assign(Error('ANAF nu a returnat o listă JSON validă.'),{status:502})}
 if(d?.eroare==='Nu exista mesaje in intervalul selectat'&&!d.error)return [];
 if(!d||d.eroare||d.error||!Array.isArray(d.mesaje))throw Object.assign(Error('ANAF nu a confirmat lista pentru acest CUI. Verifică drepturile certificatului și serviciul e-Factura.'),{status:502});
 return d.mesaje;
}
export async function checkSagaRead({key,company,account,date,side='D',fetcher=(u,o)=>fetch(u,o)}){
 if(typeof key!=='string'||key.length<10||!/^\d{2,10}$/.test(company)||!/^[\d.]{1,25}$/.test(account)||!/^\d{2}\.\d{2}\.\d{4}$/.test(date)||!['D','C'].includes(side))throw Error('Date test SAGA invalide.');
 const url=SAGA_BALANCE+'?'+new URLSearchParams({data:date,cont:account,tip:side});
 const r=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+key,'X-Saga-Cod-Fiscal':company,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});
 const token=r.headers.get('X-Saga-Refresh-Token');
 let verified=false;if(r.status===200){try{const d=await r.json();verified=d?.success===true&&(typeof d.data==='number'?Number.isFinite(d.data):typeof d.data==='string'&&/^-?\d+(?:[.,]\d+)?$/.test(d.data.trim()));}catch{}}
 else await r.body?.cancel().catch(()=>{});
 return {verified,httpStatus:r.status,token,reauthorize:[401,403].includes(r.status)||r.status>=500};
}
