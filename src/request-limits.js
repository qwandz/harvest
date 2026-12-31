// Bound bytes actually received, not only an optional Content-Length header.
// Read after authorization/rate checks. Buffers grow geometrically, not one
// retained JS object per incoming chunk, then decode/parse the bounded bytes.
export const REQUEST_LIMITS=Object.freeze({auth:16_384,json:64_000,documentEdit:1_250_000,documentUpload:10_500_000,rawText:100_000,file:10_000_000});
export async function readBoundedBytes(input,limit,err){
 const claimed=input.headers.get('Content-Length');
 if(claimed!==null&&(!/^\d+$/.test(claimed)||Number(claimed)>limit))throw err(413,'Cererea sau fișierul este prea mare.');
 const reader=input.body?.getReader();if(!reader)throw err(400,'Cerere fără conținut.');
 let bytes=new Uint8Array(Math.min(limit,65_536)),size=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   if(!(value instanceof Uint8Array))throw err(400,'Flux de date invalid.');
   if(value.byteLength>limit-size){try{await reader.cancel()}catch{}throw err(413,'Cererea sau fișierul este prea mare.')}
   if(size+value.length>bytes.length){const next=new Uint8Array(Math.min(limit,Math.max(size+value.length,bytes.length*2)));next.set(bytes.subarray(0,size));bytes=next;}
   bytes.set(value,size);size+=value.length;
  }
 }catch(e){if(e.status)throw e;throw err(400,'Flux de date invalid.')}finally{reader.releaseLock()}
 return bytes.subarray(0,size);
}
export async function readBoundedJSON(req,err,limit=REQUEST_LIMITS.json){
 if((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')throw err(415,'Cerere JSON necesară.');
 const bytes=await readBoundedBytes(req,limit,err);
 let parsed;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw err(400,'Cerere JSON invalidă.')}
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw err(400,'Cerere invalidă.');
 return parsed;
}
export async function readDocumentUpload(req,err){
 const contentType=req.headers.get('Content-Type')||'';
 if(!/^multipart\/form-data(?:;|$)/i.test(contentType)||contentType.length>512)throw err(415,'Formular multipart necesar.');
 const bytes=await readBoundedBytes(req,REQUEST_LIMITS.documentUpload,err);
 let form;try{form=await new Response(bytes,{headers:{'Content-Type':contentType}}).formData()}catch{throw err(400,'Formular invalid.')}
 const allowed=new Set(['file','client_id','kind','period','task_id','raw_text','replaces']),seen=new Set();
 for(const [name,value] of form.entries()){
  if(!allowed.has(name)||seen.has(name))throw err(400,'Câmp multipart necunoscut sau repetat.');
  seen.add(name);
  if(name==='file'){
   if(!(value instanceof File)||value.size<1)throw err(400,'Fișier necesar.');
   if(value.size>REQUEST_LIMITS.file)throw err(413,'Fișierul trebuie să aibă maximum 10 MB.');
  }else{
   if(typeof value!=='string')throw err(400,'Câmp multipart invalid.');
   if(name==='raw_text'&&value.length>REQUEST_LIMITS.rawText)throw err(413,'Textul extras depășește 100.000 de caractere.');
   if(name!=='raw_text'&&value.length>160)throw err(400,'Câmp multipart prea lung.');
  }
 }
 if(!seen.has('file')||!seen.has('kind'))throw err(400,'Fișierul și tipul sunt obligatorii.');
 return form;
}

// Everyday screens, opened and saved many times an hour by a whole cabinet behind one address.
// Everything else (sign-in, codes, invitations, keys, external providers) keeps the strict default.
export const EVERYDAY_LIMIT=600,STRICT_LIMIT=30;
const EVERYDAY=Object.freeze([
 'activity-tariff','advance-settlement','annual-finance','asset-books','asset-close','asset-depreciation','asset-evidence','bank-allocation','bank-continuity-review',
 'bank-coverage-controls','bulk-workflow','cabinet-profiles','cashbook','channel-settlements','client-profile','close-studio','commercial-review',
 'commercial-service-plans','commercial-work','cost-centres','counterparty-register','current-close-evidence','declaration-profiles','declarations',
 'deferred-schedules','document-security-review','finance-plans','finance-review','fiscal-account-evidence','fiscal-dossier','fiscal-evidence',
 'grant-match','grant-review','grant-studio','historical-ledger','historical-staging','hub-message','hub-obligation-ack','hub-obligation-create',
 'hub-obligation-state','hub-read','hub-report-publish','hub-report-revoke','invoice-tracking','journal-bulk','mail-filing','management-report',
 'native-ledger','owner-task-timer','partner-aging','payment-instrument','payroll-evidence','payroll-inputs','payroll-variable','practice-fees-renewals',
 'practice-lifecycle-evidence','practice-projects','practice-review','practice-worklog','private-client-digest','procurement-work','product-contribution',
 'production-variance','receivable-followup','retail-tender','saft-validation-evidence','sales-delivery-match','sales-warehouse-evidence','stock-counts',
 'stock-evidence','stock-recipes','stock-replenishment','stock-work','supplier-gap','firm-books','firm-activities','month-path','law-sheets','grant-calls','saga-compare','saft-runs','trade-month','pfa-register','takeover','team-capacity','team-responsibilities','work-assets','workspace-preset',
 'z-evidence'
]);
export const requestAllowance=which=>EVERYDAY.some(x=>which===x||which.startsWith(x+'-'))?EVERYDAY_LIMIT:STRICT_LIMIT;
