// Fixed public sources for screens: the same news and calls on every machine, with or without internet.
import {ANAF_SOURCES,EU_FUNDING_API,GRANT_PAGE_SIZE} from '../../src/public-intelligence.js';
const TITLES=['Declarația 300: instrucțiuni noi de completare','Ghid TVA pentru livrări intracomunitare','Calendarul obligațiilor fiscale pentru contribuabili','Formularul 112, actualizare a validatorului','Impozitul pe profit: broșură pentru societăți','e-Factura: întrebări frecvente'];
export function fakePublicSources(t){
 const real=globalThis.fetch,at=days=>new Date(Date.now()+days*86400000);
 globalThis.fetch=async(input,opt)=>{
  const url=String(input?.url??input);if(/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url))return real(input,opt);
  const n=ANAF_SOURCES.findIndex(s=>s.url===url);
  if(n>=0)return new Response('<?xml version="1.0"?><rss version="2.0"><channel><title>ANAF</title>'+[1,2,3].map(i=>'<item><title>'+TITLES[(n*3+i-1)%TITLES.length]+'</title><link>https://static.anaf.ro/static/exemplu-'+n+i+'.pdf</link><pubDate>'+at(-i).toUTCString()+'</pubDate></item>').join('')+'</channel></rss>');
  if(url.startsWith(EU_FUNDING_API)){
   const page=Number(new URL(url).searchParams.get('pageNumber'))||1,results=page>1?[]:[1,2,3].map(i=>{const id='EXEMPLU-2027-0'+i;return {language:'en',url:'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/'+id,metadata:{type:['1'],status:['31094502'],language:['en'],identifier:[id],title:['Synthetic call '+i],frameworkProgramme:['123'],deadlineDate:[at(60+i).toISOString().slice(0,10)+'T17:00:00.000+0000']}}});
   return Response.json({totalResults:page>1?GRANT_PAGE_SIZE:results.length,pageNumber:page,pageSize:GRANT_PAGE_SIZE,results});
  }
  return new Response('synthetic',{status:503});
 };
 t.after(()=>{globalThis.fetch=real});
}
