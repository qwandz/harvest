// Official SAGA WEB API, intentionally queues XML only; never importAutomat=true.
// https://web.sagasoft.ro/DocumentatieAPI
import {cui} from './documents.js';
export const SAGA_IMPORT='https://web.sagasoft.ro/api/v20260225/Import';
export async function submitSagaBatch({key,company,filename,xml,fetcher=(u,o)=>fetch(u,o)}){
 if(typeof key!=='string'||key.length<10||!/^\d{2,10}$/.test(cui(company)))throw Error('Cheie / CUI invalid.');
 const form=new FormData();form.append('file',new Blob([xml],{type:'application/xml'}),filename);form.append('importAutomat','false');
 const r=await fetcher(SAGA_IMPORT,{method:'POST',headers:{Authorization:'Bearer '+key,'X-Saga-Cod-Fiscal':cui(company)},body:form,redirect:'error',signal:AbortSignal.timeout(25000)});
 const token=r.headers.get('X-Saga-Refresh-Token');
 // Ignore free-form remote response bodies except a well-defined success flag.
 // Do not log returned accounting records or secrets.
 let success=false;if(r.status===200){try{const x=await r.json();success=x.success===true||x.Success===true;}catch{}}
 const confirmedRejected=[400,401,403,422,429].includes(r.status);
 const wait=r.headers.get('Retry-After');
 const deadline=wait?.endsWith(' GMT')?Date.parse(wait):NaN;
 const retryAfter=/^\d{1,8}$/.test(wait||'')?Number(wait):Number.isFinite(deadline)?Math.max(0,Math.ceil((deadline-Date.now())/1000)):60;
 return {...(r.status===429?{retryAfter}:{}),state:success?'queued':confirmedRejected?'rejected':'unknown',httpStatus:r.status,token,reauthorize:r.status===401||r.status===403||(!success&&!confirmedRejected)};
}
