// Public institutional RSS metadata only; no client information, article
// scraping, source descriptions, images or generated tax/eligibility claims.
import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {readBoundedBytes} from './request-limits.js';
import {briefingNow,isRecentBriefingItem,parseBriefingPublicationDate} from './briefing-window.js';
export {isRecentBriefingItem,parseBriefingPublicationDate} from './briefing-window.js';
const MAX_BYTES=512_000,MAX_ITEMS=200;
const ecNote='Metadate RSS; CC BY 4.0 pentru conținutul UE, dacă nu este indicat altfel. Conținutul terților poate necesita permisiune.';
const ec=(id,title,domain,path,language)=>Object.freeze({id,title,domain,url:'https://'+domain+path,language,attribution:'Uniunea Europeană / '+title,licenseNote:ecNote,licenseUrl:'https://commission.europa.eu/legal-notice_en'});
export const BRIEFING_SOURCES=Object.freeze([
 Object.freeze({id:'mf',title:'Ministerul Finanțelor',domain:'mfinante.gov.ro',url:'https://mfinante.gov.ro/ro/despre-minister/-/asset_publisher/uwgr/rss',language:'ro',attribution:'Ministerul Finanțelor',licenseNote:'Numai titlu, dată și link RSS oficial; nu presupunem licență comercială pentru articole.'}),
 ec('taxud','Comisia Europeană · TAXUD','taxation-customs.ec.europa.eu','/node/2/rss_en','en'),
 ec('cinea','CINEA','cinea.ec.europa.eu','/node/2/rss_en','en'),
 ec('ec-ro','Reprezentanța Comisiei Europene în România','romania.representation.ec.europa.eu','/node/25/rss_ro','ro'),
 ec('eismea','EISMEA','eismea.ec.europa.eu','/node/2/rss_en','en')
]);
const sourceFor=input=>{
 const id=typeof input==='string'?input:input?.id;
 const source=BRIEFING_SOURCES.find(x=>x.id===id);
 if(!source||typeof input==='object'&&(input.url!==source.url||input.domain!==source.domain))throw Error('Sursă RSS necunoscută.');
 return source;
};
const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,trimValues:true,processEntities:false});
const scalar=x=>typeof x==='string'?x:typeof x?.['#text']==='string'&&!Array.isArray(x)?x['#text']:'';
const decode=s=>s.replace(/&(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g,entity=>{
 const basic={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"};if(Object.hasOwn(basic,entity))return basic[entity];
 const n=entity.startsWith('&#x')?parseInt(entity.slice(3,-1),16):Number(entity.slice(2,-1));
 return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';
});
function titleText(raw){
 if(!raw||raw.length>4000)return '';
 return decode(raw).replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/<[^>]*>/g,' ').replace(/\s+/gu,' ').trim().slice(0,500);
}
function itemLink(raw,source){
 if(!raw||raw.length>2048)return null;
 try{
  const u=new URL(decode(raw.trim()));
  if(u.protocol!=='https:'||u.hostname!==source.domain||u.port||u.username||u.password||[...u.searchParams.keys()].some(k=>/token|password|secret|session|credential|api[_-]?key/i.test(k)))return null;
  u.hash='';return u.href;
 }catch{return null}
}
export function parseBriefingRss(xml,input,{now=new Date()}={}){
 const source=sourceFor(input);briefingNow(now);
 if(typeof xml!=='string'||xml.length>MAX_BYTES||new TextEncoder().encode(xml).length>MAX_BYTES||/<!DOCTYPE|<!ENTITY/i.test(xml)||XMLValidator.validate(xml)!==true)throw Error('RSS instituțional nevalid.');
 const channel=parser.parse(xml)?.rss?.channel;
 if(!channel||Array.isArray(channel)||!titleText(scalar(channel.title)))throw Error('Canal RSS nevalid.');
 const raw=channel.item===undefined?[]:Array.isArray(channel.item)?channel.item:[channel.item];
 if(raw.length>MAX_ITEMS)throw Error('Prea multe intrări în canal.');
 const byLink=new Map();let valid=0;
 for(const item of raw){
  const title=titleText(scalar(item?.title)),url=itemLink(scalar(item?.link),source),publishedAt=parseBriefingPublicationDate(scalar(item?.pubDate));
  if(!title||!url||!publishedAt)continue;valid++;
  const projected={id:url,title,url,publishedAt,sourceId:source.id,sourceTitle:source.title};
  if(!isRecentBriefingItem(projected,now))continue;
  const old=byLink.get(url);if(!old||old.publishedAt<projected.publishedAt)byLink.set(url,projected);
 }
 if(raw.length&&!valid)throw Error('Nicio intrare RSS cu dată, titlu și link oficial valabile.');
 return Array.from(byLink.values()).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)||a.id.localeCompare(b.id));
}
export async function fetchBriefingSource(input,{fetcher=fetch,now=new Date()}={}){
 const source=sourceFor(input),checkedAt=new Date(briefingNow(now)).toISOString();
 const common={...source,sourceId:source.id,sourceTitle:source.title,checkedAt};let answered=false;
 try{
  const response=await fetcher(source.url,{headers:{Accept:'application/rss+xml, application/xml, text/xml','User-Agent':'HarvestConta/1.0'},redirect:'error',signal:AbortSignal.timeout(9500)});
  if(!response.ok||response.redirected)throw Error('Sursă indisponibilă.');
  const bytes=await readBoundedBytes(response,MAX_BYTES,(_,message)=>Error(message));
  answered=true;const xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes),items=parseBriefingRss(xml,source,{now});
  return {...common,status:'ok',items};
 }catch{return {...common,status:'unavailable',items:[],problem:answered?'format':'network',error:'Fluxul oficial nu a putut fi verificat.'}}
}
export async function fetchBriefingSources(options={}){
 return Promise.all(BRIEFING_SOURCES.map(source=>fetchBriefingSource(source,options)));
}
