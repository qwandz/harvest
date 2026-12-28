// Public Romanian discovery only; fixed URLs, no applicant data or submission.
export const RO_GRANT_SOURCES=Object.freeze([
 Object.freeze({id:'ro_regio_nord_vest',title:'ADR Nord-Vest · apeluri de proiecte',url:'https://regionordvest.ro/apeluri-de-proiecte/'}),
 Object.freeze({id:'ro_afir_national',title:'AFIR · sesiuni naționale active',url:'https://depunerepspac.afir.ro/Sesiune/Lista'})
]);
export const RO_GRANT_LIMITS=Object.freeze({bytes:2000000,rows:50,timeout_ms:8000,ttl_ms:900000});
const [NV,AFIR]=RO_GRANT_SOURCES;
const error=()=>{throw Error('Sursa oficială este indisponibilă sau structura nu poate fi confirmată.')};
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',hellip:'…',rsquo:'’',lsquo:'‘',rdquo:'”',ldquo:'“'};
const decode=s=>s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi,(all,key)=>{
 if(key[0]==='#'){const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));return n>=32&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' '}
 return entities[key.toLowerCase()]??all;
});
const text=s=>decode(s.replace(/<[^<>]{0,4096}>/g,' ')).replace(/[\p{Cc}\p{Cf}\s]+/gu,' ').trim().normalize('NFC');
const cleaned=html=>{
 if(typeof html!=='string'||html.length>RO_GRANT_LIMITS.bytes||new TextEncoder().encode(html).length>RO_GRANT_LIMITS.bytes)error();
 return html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
};
const headings=(html,n)=>[...html.matchAll(new RegExp('<h'+n+'\\b[^>]{0,4096}>([\\s\\S]*?)<\\/h'+n+'\\s*>','gi'))].map(m=>({at:m.index,end:m.index+m[0].length,raw:m[1],title:text(m[1])}));
const months=['ianuarie','februarie','martie','aprilie','mai','iunie','iulie','august','septembrie','octombrie','noiembrie','decembrie'];
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function civilDeadline(y,m,d,h,min){
 if(y<2020||y>2099||!m||m>12||d<1||d>31||h<0||h>23||min<0||min>59)return null;
 const base=Date.UTC(y,m-1,d,h,min),p=n=>String(n).padStart(2,'0'),want={year:String(y),month:p(m),day:p(d),hour:p(h),minute:p(min)};
 const options=[2,3].map(offset=>new Date(base-offset*3600000)).filter(date=>{const parts=Object.fromEntries(fmt.formatToParts(date).map(x=>[x.type,x.value]));return Object.keys(want).every(k=>parts[k]===want[k])});
 return options.length===1?options[0].toISOString():null;
}
const deadline=s=>{
 const m=s.match(/Depunere până la (\d{1,2}) ([a-zăâîșț]+) (20\d{2}), ora (\d{1,2}):(\d{2})/iu);
 return m?civilDeadline(Number(m[3]),months.indexOf(m[2].toLowerCase())+1,Number(m[1]),Number(m[4]),Number(m[5])):null;
};
function urlFromHeading(raw){
 const m=raw.match(/<a\b[^>]{0,4096}\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]{0,4096}>/i);
 if(!m)return null;
 try{const u=new URL(decode(m[1]??m[2]),NV.url);return u.origin==='https://regionordvest.ro'&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/(?:apel-|dte)[a-z0-9-]{1,250}\/$/.test(u.pathname)?u.href:null}catch{return null}
}
function result(source,items,checkedAt){return {sourceId:source.id,sourceTitle:source.title,url:source.url,state:'ok',checkedAt,items,completeness:'source_only',official_submission_verified:false}}
export function parseRegioNordVestHtml(html,{checkedAt=new Date().toISOString()}={}){
 const raw=cleaned(html),sections=headings(raw,2);
 const open=sections.filter(h=>/^Apeluri deschise \(\d{1,2}\)$/.test(h.title)),closed=sections.filter(h=>/^Apeluri închise \(\d{1,3}\)$/.test(h.title));
 if(open.length!==1||closed.length!==1||open[0].end>=closed[0].at)error();
 const n=Number(open[0].title.match(/\d+/)[0]),block=raw.slice(open[0].end,closed[0].at);
 if(n>RO_GRANT_LIMITS.rows||block.length>300000)error();
 const cards=headings(block,3);
 if(cards.length!==n)error();
 if(!n&&!text(block).includes('Niciun apel nu este deschis acum.'))error();
 const items=[],seen=new Set(),legacy=text(raw.slice(closed[0].end));
 for(let i=0;i<cards.length;i++){
  const card=cards[i],tail=text(block.slice(card.end,cards[i+1]?.at??block.length)),url=urlFromHeading(card.raw),title=card.title;
  if(!url||!title||title.length>240||!/\bDeschis Depunere până la\b/u.test(tail))error();
  const code=tail.match(/\bPRNV\/20\d{2}\/[A-Z0-9.]+\/\d{1,3}\b/)?.[0]??(url.includes('/dte2-')?'DTE2':null);
  if(!code||seen.has(code))error();seen.add(code);
  const dt=deadline(tail);if(!dt)error();
  const applicants=tail.match(/Cine poate aplica:\s*(.{1,500}?)(?=\s+Buget:|\s+Deschis Depunere)/u)?.[1]??null;
  const amount=tail.match(/Buget:\s*([\d., ]{1,32})\s*(lei|euro)\b/iu);
  const old=legacy.match(new RegExp(code.replaceAll('.','\\.')+'[^]{0,180}?Deschis până în (\\d{1,2})\\.(\\d{1,2})\\.(20\\d{2}), ora (\\d{1,2}):(\\d{2})','u'));
  const oldDate=old?civilDeadline(Number(old[3]),Number(old[2]),Number(old[1]),Number(old[4]),Number(old[5])):null;
  const conflict=!!oldDate&&oldDate!==dt,past=Date.parse(dt)<=Date.parse(checkedAt);
  items.push({id:code,title,url,programme:'Programul Regional Nord-Vest 2021–2027',status:past||conflict?'unknown':'open',deadlines:[dt],deadlineUncertain:conflict||past,
   summary:conflict?'Lista apelurilor indică deschis, dar secțiunea istorică are alt termen. Verificați ghidul actual și MySMIS.':'Listat ca deschis de autoritatea de management; verificați ghidul actual și starea depunerii.',
   applicants,region:'Nord-Vest',amount:amount?'Buget apel: '+amount[1].trim()+' '+amount[2].toLowerCase():null,sourceId:NV.id,sourceTitle:NV.title});
 }
 return result(NV,items,checkedAt);
}
export function parseAfirNationalHtml(html,{checkedAt=new Date().toISOString()}={}){
 const flat=text(cleaned(html));
 if(!flat.includes('Fonduri alocate sesiunilor active')||!flat.includes('Momentan nu există nici o sesiune de depunere deschisă.'))error();
 return {...result(AFIR,[],checkedAt),note:'Lista națională AFIR indică explicit nicio sesiune deschisă; nu include toate apelurile GAL.'};
}
const parsers={ro_regio_nord_vest:parseRegioNordVestHtml,ro_afir_national:parseAfirNationalHtml};
async function boundedText(response){
 if(!response.ok||!/^text\/html(?:;|$)/i.test(response.headers.get('content-type')||'')||!response.body)error();
 const n=response.headers.get('content-length');if(n!==null&&(!/^\d+$/.test(n)||Number(n)>RO_GRANT_LIMITS.bytes))error();
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array)||value.length>RO_GRANT_LIMITS.bytes-size){await reader.cancel().catch(()=>{});error()}chunks.push(value);size+=value.length}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length}
 return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
export async function fetchRomanianGrantSource(sourceId,{fetchImpl=fetch,now=()=>new Date()}={}){
 const source=RO_GRANT_SOURCES.find(s=>s.id===sourceId);if(!source)error();
 const checkedAt=now().toISOString();
 try{
  const response=await fetchImpl(source.url,{method:'GET',redirect:'error',credentials:'omit',headers:{Accept:'text/html'},signal:AbortSignal.timeout(RO_GRANT_LIMITS.timeout_ms)});
  return parsers[sourceId](await boundedText(response),{checkedAt});
 }catch{return {sourceId:source.id,sourceTitle:source.title,url:source.url,state:'unavailable',checkedAt,items:[],completeness:'unknown',official_submission_verified:false}}
}
