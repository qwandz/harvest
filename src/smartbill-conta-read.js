// Unwired, server-side transport foundation. SmartBill Conta OpenAPI v1.0.0,
// x-last-updated 2026-11-16: https://apidev.smartbill.ro/conta/smartbill-conta-api-spec.yaml
// No passwords/JWTs stored or returned. No browser route, no live auto-enrolment.
import {validDueDate} from './workflow.js';

const BASE='https://conta-api.smartbill.ro/conta/api';
const LIMIT=500_000, PAGE=25;
const failure=(message,httpStatus=null)=>Object.assign(Error(message),{httpStatus});
const invalid=()=>failure('Răspuns SmartBill Conta nevalid.');
const digits=x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0?String(x):typeof x==='string'&&/^[1-9]\d{0,14}$/.test(x)?x:null;
const cui=x=>typeof x==='string'&&/^(?:RO)?[1-9]\d{1,9}$/i.test(x)?x.replace(/^RO/i,''):null;
const validBasic=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const validJWT=x=>typeof x==='string'&&x.length<=16000&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(x);
const localDateTime=x=>typeof x==='string'&&/^20\d{2}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{3}$/.test(x)&&validDueDate(x.slice(0,10));

async function request(path,headers,payload,fetcher){
 if(typeof fetcher!=='function')throw failure('Transportul SmartBill Conta trebuie configurat explicit.');
 // Paths are internal literals, never derived from customer or upstream content.
 let response;
 try{response=await fetcher(BASE+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12_000),headers:{Accept:'application/json',...headers,...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{})})}
 catch{throw failure('Serviciul SmartBill Conta nu răspunde.')}
 if(response.status!==200){
  await response.body?.cancel().catch(()=>{});
  throw failure(response.status===401||response.status===403?'Acces refuzat. Reautentifică-te și verifică drepturile firmei.':response.status===429?'Limita API a fost atinsă. Reîncearcă mai târziu.':'Cererea SmartBill Conta a fost refuzată.',response.status);
 }
 if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')||!response.body||Number(response.headers.get('content-length')||0)>LIMIT){
  await response.body?.cancel().catch(()=>{});throw invalid();
 }
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let count=0,txt='';
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>LIMIT){await reader.cancel();throw invalid()}txt+=decoder.decode(value,{stream:true})}
  const json=txt+decoder.decode();
  if(path==='/reporting/transactionsRegistry'){
   // JSON numbers may lose excess lexical precision before a reviver sees
   // their Number value. Require the engine's original primitive source;
   // unsupported runtimes fail closed rather than using rounded amounts.
   return JSON.parse(json,(key,value,context)=>{
    if(key!=='amountInNationalCurrencyProcessed')return value;
    if(typeof value!=='number'||typeof context?.source!=='string')throw invalid();
    return baniFromSource(context.source);
   });
  }
  return JSON.parse(json);
 }catch{await reader.cancel().catch(()=>{});throw invalid()}finally{reader.releaseLock()}
}

async function authorize({username,password,companyCui},fetcher){
 // companyCui must eventually originate from an owner-authorized server-side
 // client record, never a raw caller-selected remote accCompanyId/custCompanyId.
 const selected=cui(companyCui);
 if(!selected||!validBasic(username,254)||username.includes(':')||!validBasic(password,1024))throw failure('Date de autentificare sau CUI nevalide.');
 const basic=btoa(String.fromCharCode(...new TextEncoder().encode(username+':'+password)));
 const login=await request('/login',{Authorization:'Basic '+basic},null,fetcher);
 if(!validJWT(login?.jwt)||!localDateTime(login.jwtExpiryDate)||!Array.isArray(login.companies)||login.companies.length>5000)throw invalid();
 // The provider may authorize many firms under one token. Refuse no match,
 // duplicates across cabinets or ambiguous/malformed ids. Never use accCompanies
 // as a substitute for the client companies list and never return that list.
 const matches=login.companies.filter(x=>cui(x?.cif)===selected);
 if(matches.length!==1)throw failure('Firma selectată nu a fost identificată univoc în contul SmartBill Conta.');
 const accCompanyId=digits(matches[0].accCompanyId),custCompanyId=digits(matches[0].custCompanyId);
 if(!accCompanyId||!custCompanyId)throw invalid();
 if(login.companies.filter(x=>digits(x?.accCompanyId)===accCompanyId&&digits(x?.custCompanyId)===custCompanyId).length!==1)throw invalid();
 // No refresh token is offered; use freshly issued JWT for one read only.
 // Expiry field has no timezone in provider contract; don't infer a local
 // timezone, don't cache or retry with password if provider returns 401.
 return {headers:{Authorization:'Bearer '+login.jwt},context:{accCompanyId,custCompanyId,id:'-1'}};
}

export async function previewSmartBillContaAccount(input,{fetcher}={}){
 if(typeof input?.accountSymbol!=='string'||!/^\d{1,8}$/.test(input.accountSymbol))throw failure('Alege un simbol de cont sintetic.');
 const {headers,context}=await authorize(input,fetcher);
 const data=await request('/custAccounts/search',headers,{...context,filter:{type:'complete',query:input.accountSymbol}},fetcher);
 if(!Array.isArray(data)||data.length>2500)throw invalid();
 const found=data.filter(x=>x?.identifier===input.accountSymbol);
 if(found.length===0)return {kind:'account',found:false,accountSymbol:input.accountSymbol};
 if(found.length!==1||found[0].synthetic!==true||!digits(found[0].id)||typeof found[0].hasAnalytics!=='boolean')throw invalid();
 return {kind:'account',found:true,accountSymbol:input.accountSymbol,hasAnalytics:found[0].hasAnalytics};
}

const accountIdentifier=x=>typeof x==='string'&&/^\d{1,12}(?:\.\d{1,20}){0,3}$/.test(x);
// No multiplication/float accumulation: parse the provider literal's decimal
// representation into bani, rejecting fractions beyond two digits and unsafe
// integers. A non-conforming response stops the preview instead of rounding.
function baniFromSource(str){
 if(!/^-?(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?$/.test(str))throw invalid();
 const [whole,frac='']=str.replace(/^-/,'').split('.');
 const n=Number(whole)*100+Number(frac.padEnd(2,'0'));
 if(!Number.isSafeInteger(n))throw invalid();
 return str.startsWith('-')?-n:n;
}

function checkedBani(value){
 if(!Number.isSafeInteger(value))throw invalid();
 return value;
}

export async function previewSmartBillContaTransactions(input,{fetcher}={}){
 const {from,to}=input??{};
 if(!validDueDate(from)||!validDueDate(to)||from>to||(Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))>30*86_400_000)throw failure('Alege un interval de maximum 31 de zile.');
 const {headers,context}=await authorize(input,fetcher);
 const start=from+'T00:00:00.000',end=to+'T23:59:59.999';
 const data=await request('/reporting/transactionsRegistry',headers,{
  ...context,filter:{dynamic:{type:'conjunction',value:[{target:'accountingDate',type:'date_in_range',value:{start,startDate:start,end,endDate:end}}]}},
  displayOptions:{orderBy:['accountingDate','documentId','id'].map(fieldName=>({fieldName,sortDirection:'ASCENDING'})),
   columns:['accountingDate','documentId','id','completed','documentTypeId','debitAccountIdentifier','creditAccountIdentifier','amountInNationalCurrencyProcessed','isReversedNote','noteType']},
  pagination:{fetchCount:PAGE}
 },fetcher);
 const rows=data?.rows,p=data?.pagination;
 if(!Array.isArray(rows)||rows.length>PAGE||p?.type!=='KEYSET_BASED'||p.fetchCount!==PAGE||p.itemCount!==rows.length)throw invalid();
 const keys=new Set();let previous=null;
 const mapped=rows.map(row=>{
  const id=digits(row?.id),documentId=digits(row?.documentId);
  const {accountingDate,completed,debitAccountIdentifier,creditAccountIdentifier,isReversedNote,noteType,documentTypeId}=row??{};
  if(!id||!documentId||!localDateTime(accountingDate)||accountingDate<start||accountingDate>end||typeof completed!=='boolean'||!accountIdentifier(debitAccountIdentifier)||!accountIdentifier(creditAccountIdentifier)||typeof isReversedNote!=='boolean'||!Number.isSafeInteger(noteType)||noteType<0||!Number.isSafeInteger(documentTypeId)||documentTypeId<0)throw invalid();
  const key=accountingDate+'|'+documentId+'|'+id;if(keys.has(key))throw invalid();keys.add(key);
  if(previous&&(accountingDate<previous.date||(accountingDate===previous.date&&(BigInt(documentId)<previous.documentId||(BigInt(documentId)===previous.documentId&&BigInt(id)<=previous.id)))))throw invalid();
  previous={date:accountingDate,documentId:BigInt(documentId),id:BigInt(id)};
  return {day:accountingDate.slice(0,10),completed,debitAccount:debitAccountIdentifier,creditAccount:creditAccountIdentifier,sourceAmountBani:checkedBani(row.amountInNationalCurrencyProcessed),isReversedNote,noteType,documentTypeId};
 });
 if(rows.length){
  const last=rows.at(-1),k=p.endKey;
  if(k?.empty!==false||k.accountingDate!==last.accountingDate||digits(k.documentId)!==digits(last.documentId)||digits(k.id)!==digits(last.id))throw invalid();
 }else if(p.endKey?.empty!==true)throw invalid();
 // Raw source preview only, no claimed journal equivalence, totals,
 // ledger import/posting, cursor forwarding, names, partner ids or document ids.
 return {kind:'transactions',from,to,pageLimit:PAGE,pageFull:rows.length===PAGE,rows:mapped};
}
