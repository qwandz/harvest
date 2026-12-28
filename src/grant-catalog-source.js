// EU Funding & Tenders public metadata; no client fields ever leave Harvest.
// Official API: https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/support/apis
import {GRANT_CATEGORIES,GRANT_PAGE_SIZE,GRANT_MAX_PAGE,EU_FUNDING_API} from './intelligence-catalog.js';
import {readBoundedBytes} from './request-limits.js';
export const EU_CATALOG_SOURCE='eu_funding_tenders';
const MAX_BYTES=4_000_000;
const clean=(x,n)=>typeof x==='string'?x.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,n):'';
const summaryText=x=>typeof x==='string'?clean(x.slice(0,200000).replace(/<!--[^]*?-->/g,' ').replace(/<(?:script|style)\b[^>]*>[^]*?<\/(?:script|style)\s*>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|amp|quot|apos|lt|gt|#39|#160);/gi,e=>({'&nbsp;':' ','&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>','&#39;':"'",'&#160;':' '})[e.toLowerCase()]||' '),600):'';
const scalar=(m,k)=>Array.isArray(m?.[k])&&m[k].length===1&&typeof m[k][0]==='string'?m[k][0]:null;
const list=(m,k,max=20)=>Array.isArray(m?.[k])?m[k].filter(x=>typeof x==='string').slice(0,max).map(x=>clean(x,240)).filter(Boolean):[];
const civil=x=>typeof x==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
export function catalogDeadline(raw){
 if(typeof raw!=='string'||raw.length>100)return {raw:null,date:null,utc:null,timezone:null,precision:'unknown'};
 if(civil(raw))return {raw,date:raw,utc:null,timezone:null,precision:'date'};
 const m=/^(20\d{2}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)(\.\d{1,3})?(Z|[+-](?:0\d|1[0-4]):?[0-5]\d)$/.exec(raw);
 if(!m||!civil(m[1])||/^[+-]14:?[^0]|^[+-]14:?0[^0]/.test(m[4])||!Number.isFinite(Date.parse(raw)))return {raw:clean(raw,100),date:null,utc:null,timezone:null,precision:'unknown'};
 const timezone=m[4]==='Z'?'UTC':m[4].length===5?m[4].slice(0,3)+':'+m[4].slice(3):m[4];
 const utc=new Date(Date.parse(raw)).toISOString();
 // Portal search index frequently encodes a deadline DATE as midnight
 // +0000, while topic pages specify separate actual submission times.
 // Preserve the index date and raw value, never claim its midnight as cutoff.
 if(m[2]==='00:00:00'&&(!m[3]||Number(m[3])===0))return {raw,date:m[1],utc:null,timezone,precision:'date'};
 return {raw,date:m[1],utc,timezone,precision:'timestamp'};
}
function pageArgs(category,page){
 const c=GRANT_CATEGORIES.find(x=>x.id===category);
 if(!c||!Number.isInteger(page)||page<1||page>GRANT_MAX_PAGE)throw Error('Filtru sau pagină UE nevalidă.');
 return c;
}
function nowDate(now){const d=now instanceof Date?now:new Date(now*1000);if(!Number.isFinite(d.getTime()))throw Error('Dată nevalidă.');return d}
function classify(details,now){
 const today=now.toISOString().slice(0,10);
 if(!details.length||details.some(d=>d.precision==='unknown'))return 'unknown';
 const future=details.filter(d=>d.precision==='timestamp'?Date.parse(d.utc)>now.getTime():d.date>today);
 if(future.length)return 'future';
 if(details.some(d=>d.precision==='date'&&d.date===today))return 'unknown';
 return 'past';
}
// Re-evaluate a cache result without inventing an actual deadline or dropping
// a date-only open call on its indexed calendar day.
export function refreshGrantCatalogItems(items,now=new Date()){
 const d=nowDate(now);
 return items.map(x=>({...x,deadlineState:classify(x.deadlineDetails||[],d)})).filter(x=>x.deadlineState!=='past').map(x=>{
  const future=(x.deadlineDetails||[]).filter(y=>y.utc&&Date.parse(y.utc)>d.getTime());
  return {...x,deadline_utc:x.deadlineState==='future'&&!x.deadlineUncertain&&future.length===1?future[0].utc:null};
 });
}
export function parseGrantCatalogPage(payload,{category='all',page=1,now=new Date()}={}){
 pageArgs(category,page);const date=nowDate(now);
 if(!payload||!Array.isArray(payload.results)||payload.results.length>GRANT_PAGE_SIZE||!Number.isSafeInteger(payload.totalResults)||payload.totalResults<0||payload.pageNumber!==page||payload.pageSize!==GRANT_PAGE_SIZE||payload.results.length>payload.totalResults)throw Error('Răspuns UE nevalid.');
 const expected=Math.max(0,Math.min(GRANT_PAGE_SIZE,payload.totalResults-(page-1)*GRANT_PAGE_SIZE));
 if(payload.results.length!==expected)throw Error('Pagină UE incompletă sau neconcordantă.');
 const items=[],seen=new Set(),excluded={nonOpen:0,invalid:0,duplicate:0,past:0};
 for(const row of payload.results){
  const m=row?.metadata;
  if(scalar(m,'type')!=='1'||scalar(m,'status')!=='31094502'||scalar(m,'language')!=='en'||row.language!=='en'){excluded.nonOpen++;continue}
  const id=scalar(m,'identifier'),title=clean(scalar(m,'title'),500);
  if(!id||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(id)||!title){excluded.invalid++;continue}
  // Stable topic identifier, not language-specific internal reference.
  const key=id.toUpperCase();if(seen.has(key)){excluded.duplicate++;continue}seen.add(key);
  const incoming=m.deadlineDate,details=Array.isArray(incoming)&&incoming.length<=40?incoming.map(catalogDeadline):[{raw:null,date:null,utc:null,timezone:null,precision:'unknown'}];
  const deadlineState=classify(details,date);if(deadlineState==='past'){excluded.past++;continue}
  const url='https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/'+encodeURIComponent(id);
  const deadlineUncertain=!details.length||details.some(d=>d.precision!=='timestamp');
  const future=details.filter(d=>d.utc&&Date.parse(d.utc)>date.getTime());
  const sourceDescription=summaryText(scalar(m,'descriptionByte')),sourceSummary=summaryText(row.summary),callTitle=clean(scalar(m,'callTitle'),500);
  items.push({id:key,title,url,source_url:url,source:EU_CATALOG_SOURCE,status:'open',statusCode:'31094502',sourceLanguage:'en',
   programme:clean(scalar(m,'frameworkProgramme'),100),callIdentifier:clean(scalar(m,'callIdentifier'),200),callTitle,summary:sourceDescription||sourceSummary||callTitle||null,summarySource:sourceDescription?'descriptionByte':sourceSummary?'summary':callTitle?'callTitle':null,
   programmePeriod:clean(scalar(m,'programmePeriod'),100),typesOfAction:list(m,'typesOfAction'),deadlineModel:list(m,'deadlineModel'),
   deadlineDetails:details,deadlines:details.filter(d=>d.utc).map(d=>d.utc),deadlineUncertain,deadlineState,deadline_utc:deadlineState==='future'&&!deadlineUncertain&&future.length===1?future[0].utc:null});
 }
 return {source:EU_CATALOG_SOURCE,category,page,pageSize:GRANT_PAGE_SIZE,totalResults:payload.totalResults,nextPage:page<GRANT_MAX_PAGE&&page*GRANT_PAGE_SIZE<payload.totalResults?page+1:null,items,excluded,checkedAt:date.toISOString(),status:'ok'};
}
export async function fetchGrantCatalogPage({category='all',page=1,fetcher=fetch,now=new Date()}={}){
 const c=pageArgs(category,page),url=new URL(EU_FUNDING_API);
 for(const [k,v] of Object.entries({apiKey:'SEDIA',text:c.query,pageSize:GRANT_PAGE_SIZE,pageNumber:page}))url.searchParams.set(k,String(v));
 const query={bool:{must:[{terms:{type:['1']}},{terms:{status:['31094502']}},{terms:{language:['en']}}]}};
 const body=new FormData();
 body.set('query',new Blob([JSON.stringify(query)],{type:'application/json'}),'query.json');
 body.set('sort',new Blob([JSON.stringify({field:'deadlineDate',order:'DESC'})],{type:'application/json'}),'sort.json');
 const r=await fetcher(url.href,{method:'POST',body,headers:{Accept:'application/json','User-Agent':'HarvestConta/1.0'},redirect:'error',signal:AbortSignal.timeout(12_000)});
 if(!r.ok)throw Error('Sursa UE indisponibilă.');
 const bytes=await readBoundedBytes(r,MAX_BYTES,(_,message)=>Error(message));
 return parseGrantCatalogPage(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),{category,page,now});
}
