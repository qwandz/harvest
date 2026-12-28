import {fetchGrantCatalogPage,refreshGrantCatalogItems} from './grant-catalog-source.js';
import {RO_GRANT_SOURCES,fetchRomanianGrantSource} from './grant-ro-source.js';
// Public source discovery only. Nothing about a cabinet or its clients is
// passed to ANAF or the European Commission. No LLM inference or eligibility claim.
import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {readBoundedBytes} from './request-limits.js';

import {ANAF_RSS_INDEX, ANAF_SOURCES, FISCAL_REFERENCE_SOURCES, EU_FUNDING_PORTAL, EU_FUNDING_API, FUNDING_SOURCES, GRANT_CATEGORIES, GRANT_PAGE_SIZE, GRANT_MAX_PAGE} from './intelligence-catalog.js';
export * from './intelligence-catalog.js';
const maxRss=512_000,maxEu=3_000_000;
const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,trimValues:true,processEntities:false});
const array=v=>Array.isArray(v)?v:v===undefined||v===null?[]:[v];
const str=v=>typeof v==='string'?v:typeof v==='number'&&Number.isFinite(v)?String(v):'';
const scalar=v=>str(array(v)[0]?.['#text']??array(v)[0]);
const cleanTitle=v=>str(v).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,500);
function officialUrl(v,domain){
 const raw=str(v).trim();if(!raw||raw.length>1800)return null;
 try{
  const u=new URL(raw);
  if(!['http:','https:'].includes(u.protocol)||u.port||u.username||u.password||!(u.hostname===domain||u.hostname.endsWith('.'+domain)))return null;
  u.protocol='https:';u.hash='';return u.href;
 }catch{return null;}
}
function validYMD(s){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s;
}
function explicitIso(v){
 const s=str(v);
 if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-4]):?[0-5]\d)$/.test(s)||!validYMD(s.slice(0,10)))return null;
 const n=Date.parse(s);return Number.isFinite(n)?new Date(n).toISOString():null;
}
function rssDate(v,now){
 const s=str(v);let iso=explicitIso(s);
 if(!iso){
  const m=s.match(/^(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),\s+)?(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})\s+((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)\s+(GMT|UT|UTC|[+-](?:0\d|1[0-4]):?[0-5]\d)$/i);
  if(m){
   const mon=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[2].toLowerCase())+1;
   const date=m[3]+'-'+String(mon).padStart(2,'0')+'-'+m[1].padStart(2,'0');
   iso=explicitIso(date+'T'+m[4]+(m[4].length===5?':00':'')+(/^[A-Za-z]/.test(m[5])?'Z':m[5]));
  }
 }
 return iso&&Date.parse(iso)<=now*1000+300_000?iso:null;
}
export function parseAnafRss(xml,now=Math.floor(Date.now()/1000)){
 if(typeof xml!=='string'||xml.length>maxRss||/<!DOCTYPE|<!ENTITY/i.test(xml)||XMLValidator.validate(xml)!==true)throw Error('Flux RSS ANAF invalid');
 const channel=parser.parse(xml)?.rss?.channel;
 if(!channel||Array.isArray(channel)||!scalar(channel.title))throw Error('Canal RSS ANAF invalid');
 const items=[],seen=new Set();
 for(const row of array(channel.item).slice(0,100)){
  if(!row||typeof row!=='object')continue;
  const title=cleanTitle(scalar(row.title)),url=officialUrl(scalar(row.link).replace(/&amp;/g,'&'),'anaf.ro');
  const publishedAt=rssDate(scalar(row.pubDate),now);
  if(!title||!url||!publishedAt||seen.has(url))continue;
  seen.add(url);items.push({id:url,title,url,publishedAt});
 }
 // An empty legitimate channel is not a failure, but unparseable nonempty
 // channels must not masquerade as a successful zero-news response.
 const rows=array(channel.item);
 // ANAF explicitly uses a title-only placeholder when no notices are active.
 const emptyNotice=rows.length===1&&!rows[0]?.link&&!rows[0]?.pubDate&&/^nu exist[ăa] anun[țt]uri active,? în acest moment\.?$/iu.test(cleanTitle(scalar(rows[0]?.title)).replace(/\bin\b/giu,'în'));
 if(rows.length&&!items.length&&!emptyNotice)throw Error('Nicio intrare RSS validă');
 return items.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,40);
}
export function normalizeGrantPage(category,page){
 if(!GRANT_CATEGORIES.some(c=>c.id===category)||!Number.isInteger(page)||page<1||page>GRANT_MAX_PAGE)throw Error('Filtru sau pagină de finanțare invalidă');
 return {category,page};
}
export function parseGrantResponse(raw,now=Math.floor(Date.now()/1000)){
 if(!raw||!Array.isArray(raw.results)||raw.results.length>GRANT_PAGE_SIZE||!Number.isSafeInteger(raw.totalResults)||raw.totalResults<0)throw Error('Răspuns UE invalid');
 const items=[],seen=new Set();
 for(const row of raw.results){
  const md=row?.metadata;if(!md||!['1','8'].includes(scalar(md.type)))continue;
  const status=({'31094501':'forthcoming','31094502':'open'})[scalar(md.status)];
  if(!status)continue;
  const id=scalar(md.identifier).trim().slice(0,250),title=cleanTitle(scalar(md.title));
  const url=officialUrl(scalar(row.url),'ec.europa.eu');
  if(!id||!title||!url||seen.has(id))continue;
  const incoming=array(md.deadlineDate);
  const deadlines=[...new Set(incoming.map(explicitIso).filter(Boolean))].sort();
  // Exclude a known expired call, not a call with absent/uncertain dates.
  if(incoming.length&&incoming.every(x=>explicitIso(x))&&deadlines.every(x=>Date.parse(x)<now*1000))continue;
  seen.add(id);
  items.push({id,title,url,programme:scalar(md.frameworkProgramme).slice(0,100),status,deadlines:deadlines.filter(x=>Date.parse(x)>=now*1000).slice(0,20),deadlineUncertain:!incoming.length||incoming.some(x=>!explicitIso(x))});
 }
 return {totalResults:raw.totalResults,items};
}
async function responseText(r,max){
 if(!r.ok)throw Error('Sursă indisponibilă');
 const data=await readBoundedBytes(r,max,(_,message)=>Error(message));
 return new TextDecoder('utf-8',{fatal:true}).decode(data);
}
const headers=accept=>({Accept:accept,'User-Agent':'HarvestConta/1.0'});
async function loadAnaf(source,fetcher,now){
 const r=await fetcher(source.url,{headers:headers('application/rss+xml, application/xml, text/xml'),redirect:'error',signal:AbortSignal.timeout(6500)});
 return {items:parseAnafRss(await responseText(r,maxRss),now)};
}
async function loadGrant(category,page,fetcher,now){
 const url=new URL(EU_FUNDING_API);
 const q=GRANT_CATEGORIES.find(x=>x.id===category).query;
 for(const [key,value] of Object.entries({apiKey:'SEDIA',text:q,pageSize:GRANT_PAGE_SIZE,pageNumber:page,sortBy:'es_SortDate',orderBy:'DESC'}))url.searchParams.set(key,String(value));
 const query={bool:{must:[{terms:{type:['1','8']}},{terms:{status:['31094501','31094502']}}]}};
 const body=new FormData();
 body.set('query',new Blob([JSON.stringify(query)],{type:'application/json'}),'query.json');
 body.set('languages',new Blob(['["en"]'],{type:'application/json'}),'languages.json');
 body.set('displayLanguage','en');
 const r=await fetcher(url.href,{method:'POST',body,headers:headers('application/json'),redirect:'error',signal:AbortSignal.timeout(12_000)});
 return parseGrantResponse(JSON.parse(await responseText(r,maxEu)),now);
}
async function cached(db,key,loader,now,ttl){
 const first=(s,...a)=>db.prepare(s).bind(...a).first(),run=(s,...a)=>db.prepare(s).bind(...a).run();
 const get=()=>first('SELECT payload,refresh_after,state,checked_at,success_at FROM public_intelligence_cache WHERE cache_key=?',key);
 const report=row=>{
  let payload=null;try{if(row?.payload)payload=JSON.parse(row.payload)}catch{}
  return {...(payload||{items:[]}),status:payload?(row.state==='ok'?'ok':'cached'):'unavailable',
   checkedAt:row?.checked_at?new Date(row.checked_at*1000).toISOString():null,
   successAt:row?.success_at?new Date(row.success_at*1000).toISOString():null};
 };
 await run('INSERT OR IGNORE INTO public_intelligence_cache(cache_key) VALUES(?)',key);
 const previous=await get();if(previous?.refresh_after>now)return report(previous);
 const leaseUntil=now+90;
 const lease=await first("UPDATE public_intelligence_cache SET refresh_after=?,state='pending',checked_at=? WHERE cache_key=? AND refresh_after<=? RETURNING payload,refresh_after,state,checked_at,success_at",leaseUntil,now,key,now);
 if(!lease)return report(await get());
 try{
  const payload=await loader();
  await run("UPDATE public_intelligence_cache SET payload=?,refresh_after=?,state='ok',success_at=? WHERE cache_key=? AND refresh_after=? AND state='pending'",JSON.stringify(payload),now+ttl,now,key,leaseUntil);
 }catch{
  await run("UPDATE public_intelligence_cache SET refresh_after=?,state='error' WHERE cache_key=? AND refresh_after=? AND state='pending'",now+1800,key,leaseUntil);
 }
 return report(await get());
}
export async function getFiscalNews(db,{fetcher=fetch,now=Math.floor(Date.now()/1000)}={}){
 const sources=await Promise.all(ANAF_SOURCES.map(async source=>({...source,...await cached(db,'anaf:'+source.id,()=>loadAnaf(source,fetcher,now),now,7200)})));
 const byLink=new Map();
 for(const source of sources)for(const item of source.items){
  if(!byLink.has(item.url)||item.publishedAt>byLink.get(item.url).publishedAt)byLink.set(item.url,{...item,sourceId:source.id,sourceTitle:source.title});
 }
 return {sources,items:[...byLink.values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,120)};
}
export async function getGrantPage(db,{category='all',page=1,fetcher=fetch,now=Math.floor(Date.now()/1000)}={}){
 normalizeGrantPage(category,page);
 const data=await cached(db,'eu:'+category+':'+page,()=>loadGrant(category,page,fetcher,now),now,3600);
 // A previously valid cached call can expire. Revalidate date visibility
 // at read time, even while refreshing or relying on an old snapshot.
 const items=data.items.filter(x=>x.deadlineUncertain||!x.deadlines.length||x.deadlines.some(d=>Date.parse(d)>=now*1000))
  .map(x=>({...x,deadlines:x.deadlines.filter(d=>Date.parse(d)>=now*1000)}));
 return {category,page,pageSize:GRANT_PAGE_SIZE,totalResults:data.totalResults??null,...data,items};
}

// Separate cache namespace: legacy discovery remains compatible, while the
// catalogue never uses a legacy open/forthcoming payload to assert current state.
export async function getGrantCatalog(db,{category='all',page=1,fetcher=fetch,now=Math.floor(Date.now()/1000)}={}){
 normalizeGrantPage(category,page);
 const instant=new Date(now*1000), euKey='grant-catalog:v1:eu:'+category+':'+page;
 const [eu,...ro]=await Promise.all([
  cached(db,euKey,()=>fetchGrantCatalogPage({category,page,fetcher,now:instant}),now,900),
  ...RO_GRANT_SOURCES.map(source=>cached(db,'grant-catalog:v1:'+source.id,async()=>{
   const result=await fetchRomanianGrantSource(source.id,{fetchImpl:fetcher,now:()=>instant});
   if(result.state!=='ok')throw Error('Sursă indisponibilă');
   return result;
  },now,900))
 ]);
 const fresh=d=>d.status==='ok'&&Date.parse(d.successAt)<=+instant&&+instant-Date.parse(d.successAt)<900000;
 const statusFor=(row,d)=>fresh(d)&&row.status==='open'&&!row.deadlineUncertain&&row.deadlines?.some(t=>Date.parse(t)>+instant)?'open':'unknown';
 const sources=[{id:'eu',title:'UE · Funding & Tenders',url:EU_FUNDING_PORTAL,status:eu.status,successAt:eu.successAt,checkedAt:eu.checkedAt,note:'Apeluri publice UE, domeniul și pagina selectate; eligibilitatea în România se verifică în ghid.'},...RO_GRANT_SOURCES.map((s,i)=>({...s,status:ro[i].status,successAt:ro[i].successAt,checkedAt:ro[i].checkedAt,note:fresh(ro[i])?ro[i].note||'Lista sursei, independent de domeniul UE.':'Starea actuală nu este confirmată.'}))];
 const rows=[...(page===1?ro.flatMap(d=>(d.items||[]).map(row=>({...row,status:statusFor(row,d)}))):[]),...refreshGrantCatalogItems(eu.items||[],instant).map(row=>({...row,sourceId:'eu',sourceTitle:'UE · Funding & Tenders',summary:row.summary||row.callTitle||row.title,status:statusFor(row,eu)}))];
 const seen=new Set(),items=[];
 for(const row of rows){
  const key=row.sourceId+'|'+row.id;if(seen.has(key))continue;seen.add(key);
  items.push(row);
 }
 return {page,category,pageSize:GRANT_PAGE_SIZE,totalResults:eu.totalResults??null,items,sources};
}
