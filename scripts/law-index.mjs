// Builds the legislation passages Harvest AI quotes, from the consolidated editions published by ANAF.
// Usage: node scripts/law-index.mjs <folder with the two .htm files>. Output: public/legislatie/*.json
import {readFileSync,writeFileSync,mkdirSync,readdirSync,rmSync} from 'node:fs';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
export const SOURCES=Object.freeze([
 {doc:'cod-fiscal',file:'Cod_fiscal_norme_2023.htm',name:'Codul fiscal'},
 {doc:'cod-procedura',file:'Cod_Procedura_Fiscala_2023.htm',name:'Codul de procedură fiscală'}
]);
export const BASE='https://static.anaf.ro/static/10/Anaf/legislatie/',PASSAGE=1500,PER_PART=160;
const named={amp:'&',lt:'<',gt:'>',quot:'"',nbsp:' ',laquo:'«',raquo:'»',ndash:'–',mdash:'—',hellip:'…',bdquo:'„',rdquo:'”',ldquo:'“',rsquo:'’',lsquo:'‘',euro:'€',deg:'°',sup2:'²',sup3:'³',icirc:'î',Icirc:'Î',acirc:'â',Acirc:'Â',times:'×',le:'≤',ge:'≥'};
const text=h=>h.replace(/<sup>\s*([^<]{1,6}?)\s*<\/sup>/gi,'^$1').replace(/<[^>]+>/g,'').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(n)).replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&(\w+);/g,(m,n)=>named[n]??m).replace(/[şţŞŢ]/g,c=>({ş:'ș',ţ:'ț',Ş:'Ș',Ţ:'Ț'})[c]).replace(/\s+/g,' ').trim();
export function paragraphs(html){
 return html.replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi,'').replace(/\s+/g,' ').replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h\d|table)>/gi,'\n').split('\n').map(text).filter(Boolean);
}
const ART=/^ART\. ?(\d+(?:\^\d+)?)\s*[-–]?\s*(.*)$/;
/** One article may give several passages. The table of contents repeats the headings, so only an article with text is kept. */
export function passages(html){
 const out=[],seen=new Map();let title='',head='',art=null;
 const flush=()=>{
  if(art&&art.lines.length){const key=art.section+'|'+art.no;let part=[],size=0;const put=()=>{if(part.length){const n=seen.get(key)??0;seen.set(key,n+1);out.push({article:art.no,title:art.title,section:art.section,ord:n,body:part.join('\n')})}part=[];size=0};
   for(let l of art.lines){while(l.length>PASSAGE){const cut=l.lastIndexOf(' ',PASSAGE);put();part=[l.slice(0,cut)];put();l=l.slice(cut+1)}if(size+l.length>PASSAGE)put();part.push(l);size+=l.length+1}put()}
  art=null;
 };
 let norms=false,last=0;
 for(const l of paragraphs(html)){
  if(l==='NORME METODOLOGICE'){flush();norms=true;title='Norme metodologice';continue}
  if(norms){
   if(/^TITLUL/i.test(l)&&l.length<260){flush();title='Norme metodologice · '+l.slice(0,120);last=0;head='';continue}
   if(/^(CAPITOLUL|SEC[TȚ]IUNEA)\b/i.test(l)&&l.length<300){flush();head=l.replace(/^(?:CAPITOLUL|SEC[TȚ]IUNEA)\s+(?:a\s+)?\S+\s*(?:-a)?\s*[-–]?\s*/i,'').slice(0,200);continue}
   // The ANAF page has no heading before the norms of title IV; their first point quotes art. 60.
   if(/^1\. În înțelesul art\. 60 pct\. 1 din Codul fiscal/.test(l)&&title.includes('TITLUL III ')){flush();title='Norme metodologice · TITLUL IV - Impozitul pe venit';head='';last=0}
   // Points are numbered in one sequence inside a title; a smaller number is an enumeration inside the current point.
   const n=/^(\d+)(\^\d+)?\. /.exec(l);
   if(n&&(+n[1]===last+1||+n[1]===last&&n[2])){flush();last=+n[1];art={no:'pct. '+n[1]+(n[2]??''),title:head||title,section:title,lines:[]}}
   if(art&&!/A B R O G A T/.test(l))art.lines.push(l);
   continue;
  }
  const m=ART.exec(l);
  if(m){flush();art={no:m[1],title:m[2].slice(0,200),section:title,lines:[]};continue}
  if(/^(TITLUL|CAPITOLUL|SEC[TȚ]IUNEA)\b/i.test(l)&&l.length<260){flush();if(/^TITLUL/i.test(l))title=l.replace(/\s*\(art\..*$/,'').slice(0,160);continue}
  if(art&&!/A B R O G A T/.test(l)&&!/^(?:Norme metodologice[. ]*)+$/i.test(l))art.lines.push(l);
 }
 flush();return out;
}
export const edition=html=>paragraphs(html).slice(0,12).filter(l=>/ultima actualizare/i.test(l)).map(l=>l.replace(/^.*?ultima actualizare\s*:?\s*/i,'')).join(' · ').slice(0,200);
export function build(dir,out){
 mkdirSync(out,{recursive:true});for(const f of readdirSync(out))if(f.endsWith('.json'))rmSync(out+'/'+f);
 const docs=SOURCES.map(s=>{
  const html=readFileSync(dir+'/'+s.file,'utf8'),rows=passages(html),parts=[];
  for(let i=0;i<rows.length;i+=PER_PART){const file=s.doc+'-'+(parts.length+1)+'.json';writeFileSync(out+'/'+file,JSON.stringify(rows.slice(i,i+PER_PART)));parts.push(file)}
  return {doc:s.doc,name:s.name,url:BASE+s.file,edition:edition(html),version:createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0,16),passages:rows.length,parts};
 });
 writeFileSync(out+'/index.json',JSON.stringify({docs}));return docs;
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){for(const d of build(process.argv[2],new URL('../public/legislatie',import.meta.url).pathname))console.log(d.name,d.passages,d.parts.length,d.version,d.edition)}
