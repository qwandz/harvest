export const INTEGRATION_RECIPIENT='adrian@sorted.works';
export const REQUEST_SOFTWARE=['SAGA Desktop','SAGA WEB','SmartBill Conta','SmartBill Facturare / Gestiune','FGO','Oblio','Facturis Online','CIEL','WinMENTOR','Nexus ERP','NextUp ERP','Keez','SeniorERP','Alt software'];
const PURPOSES=['Import facturi și documente','Export în contabilitate','Sincronizare bancară','Rapoarte și balanțe','Alt tip de integrare'];
export const REQUEST_PURPOSES=PURPOSES;
export function validateRequest(input){
 const text=(v,max)=>typeof v==='string'?v.trim().slice(0,max+1):'';
 const software=text(input.software,80),other=text(input.other,80),version=text(input.version,60),name=text(input.name,120),email=text(input.email,254),purpose=text(input.purpose,80),description=text(input.description,1200);
 if(!REQUEST_SOFTWARE.includes(software)||software==='Alt software'&&(!other||other.length>80)||version.length>60||!name||name.length>120||!email||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!PURPOSES.includes(purpose)||!description||description.length>1200||input.confirm!==true)throw Error('Completează software-ul, numele, emailul, descrierea și acordul de trimitere.');
 // No data or credentials from the accounting workspace are attached automatically.
 return {software:software==='Alt software'?other:software,version,name,email,purpose,description};
}
export function requestEmail(id,data){
 return {subject:'Harvest Conta · Solicitare integrare',text:'Referință: '+id+'\nSoftware: '+data.software+'\nVersiune: '+(data.version||'Nespecificată')+'\nSolicitare: '+data.purpose+'\nNume: '+data.name+'\nEmail de răspuns: '+data.email+'\n\n'+data.description};
}
export function mailtoRequest(id,data){
 const {subject,text}=requestEmail(id,data);return 'mailto:'+INTEGRATION_RECIPIENT+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(text);
}
export const relayReady=env=>typeof env.HARVEST_RELAY_PRIVATE_KEY==='string'&&env.HARVEST_RELAY_PRIVATE_KEY.length>60;
export async function sendIntegrationRelay(env,id,data,{fetcher=fetch,now=Date.now()}={}){
 if(!relayReady(env))return false;
 // A readiness probe contains no user data and checks the public signing key
 // before any form submission is forwarded to the Sorted relay.
 const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env.HARVEST_RELAY_PUBLIC_KEY||''))),x=>x.toString(16).padStart(2,'0')).join('');
 let readiness;
 try{const r=await fetcher('https://sorted.works/api/harvest-integration',{method:'GET',redirect:'error',signal:AbortSignal.timeout(5000)});if(!r.ok)return false;readiness=await r.json()}catch{return false}
 if(readiness.ready!==true||readiness.fingerprint!==fingerprint)return false;
 const secret=Uint8Array.from(atob(env.HARVEST_RELAY_PRIVATE_KEY),x=>x.charCodeAt(0));
 const key=await crypto.subtle.importKey('pkcs8',secret,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const timestamp=String(Math.floor(now/1000)),body=JSON.stringify({id,...data});
 const signature=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(timestamp+'\n'+body)));
 const signature64=btoa(String.fromCharCode(...signature));
 const r=await fetcher('https://sorted.works/api/harvest-integration',{method:'POST',headers:{'Content-Type':'application/json','X-Harvest-Timestamp':timestamp,'X-Harvest-Signature':signature64},body,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error('Emailul nu a fost confirmat.')}
 const response=await r.json();if(response.accepted!==true)throw Error('Emailul nu a fost confirmat.');
 return true;
}
