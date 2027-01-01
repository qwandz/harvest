// Every open Romanian call for EU money, read daily from the national MySMIS list. The list gives title, budget, money already
// asked for and dates; it does not say who can apply. So a call found here is a lead to check in its guide, never "eligible".
import {readBoundedBytes} from './request-limits.js';
import {plainText} from './eu-calls.js';
import {COUNTIES,REGIONS,NETWORK,PROGRAMMES} from './funding-programmes.js';
const HOST='https://resurse.mysmis2021.gov.ro',LIST=HOST+'/ords/repo_bo/r/mysmis-2021/finantari-programe-2021-2027',DETAIL='/ords/repo_bo/r/mysmis-2021/detaliu-apel?';
/** One page of the list holds 50 rows, so each programme is read on its own. Three jobs a day share the work. */
export const PARTS=Object.freeze({
 1:['Regional Centru','Regional Vest','Regional Nord-Vest','Regional Nord-Est','Regional Sud-Est'],
 2:['Regional Sud-Vest','Regional Sud Muntenia','Regional București','Fondul pentru Modernizare','Acvacultură'],
 3:['Tranziție Justă','Creștere Inteligentă','Program Sănătate','Educație și Ocupare','Program Transport']
});
const fold=s=>String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase(),money=s=>/^\d{1,3}(?:\.\d{3})*$/.test(s)?Number(s.replaceAll('.','')):null;
/** Rows of one list page: [{code,programme,title,budget,asked,link}]. Only calls marked open. */
export function readList(html){
 const rows=[];let seen=0;
 for(const m of String(html).matchAll(/<tr ?>([\s\S]*?)<\/tr>/g)){
  const cells=[...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x=>x[1]);if(cells.length!==13)continue;seen++;
  const raw=cells[12].replace(/&#x([\da-f]{1,5});/gi,(_,x)=>String.fromCodePoint(parseInt(x,16))).replaceAll('&amp;','&'),path=(raw.match(/dialog\('([^']{10,700})'/)?.[1]||'').replace(/\\u([\da-f]{4})/gi,(_,x)=>String.fromCharCode(parseInt(x,16))).replaceAll('\\/','/');
  if(plainText(cells[3])!=='DESCHIS'||!path.startsWith(DETAIL))continue;
  const code=new URL(path,HOST).searchParams.get('p201_cod_apel')||'',title=plainText(cells[2]).slice(0,300);
  if(/^[\w./ -]{3,57}$/.test(code)&&title)rows.push({code,programme:plainText(cells[0]).slice(0,120),title,budget:money(plainText(cells[9])),asked:money(plainText(cells[11])),link:HOST+path});
 }
 return {rows,seen};
}
/** "Status: DESCHIS (02.12.2026 12:00:00 / 02.02.2027 12:00:00)" -> closing time, Romanian clock. */
export function readDates(html){
 const m=plainText(html).match(/Status:\s*DESCHIS\s*\((\d\d)\.(\d\d)\.(\d{4})[^/]*\/\s*(\d\d)\.(\d\d)\.(\d{4})\s+(\d\d):(\d\d)/);
 return m?{opens:m[3]+'-'+m[2]+'-'+m[1],closes:m[6]+'-'+m[5]+'-'+m[4]+' '+m[7]+':'+m[8]}:null;
}
const FORMS={fact:'form',in:['srl','sa']},OK={fact:'trouble',in:['no']},SMALL={fact:'size',in:['micro','small','medium']},yes=k=>({fact:k,in:['yes']});
// Calls for town halls, schools, hospitals, people or the programme's own staff.
const NOT_FIRMS=/asisten[tț]|sistemului de management|capacita[tț]ii (?:direc|si|comisi)|stati?unilor|patrimoniu|educational|invatamant|scol|universit|laboratoarelor|deseuri|calita[tț]ii a|inter si intra|descongestion|traficului|mobilitate verde|national[ae], regional|bauhaus|neb\b|termoficare|integritate|intregritate|persoane|copii|locuin|servicii integrate|ocupar|timpurie|femei|competent|hla|teaming|e-sanatate|transport feroviar de calatori|smart-city|parcuri stiintifice|\/at\/|\bde at\b|socio-cultural|documentat/;
const TOPICS=[
 // Listed, but the public data does not say whether an ordinary firm may apply: shown in the list, never matched.
 {re:/clusterel?|clustere/,who:'Clustere, nu firme luate separat.',rules:null},
 {re:/parcuri industriale|infrastructurilor suport/,who:'Cei care administrează parcuri sau spații pentru afaceri.',rules:null},
 {re:/comunitati (?:de )?energie|din res\b/,who:'Producție mică de energie regenerabilă. Lista nu spune dacă firmele pot depune.',rules:null},
 {re:/acvacultura/,who:'Firme cu activitatea principală în acvacultură (CAEN 0321 sau 0322).',rules:[FORMS,OK,{caen:['03']}]},
 {re:/intreprinderi digitale|digitalizarea (?:imm|intreprind)/,who:'Firme mici și mijlocii care cumpără soluții digitale pentru producție, servicii sau administrare.',rules:[FORMS,OK,SMALL,yes('digital')]},
 {re:/aeroport/,who:'Operatori din aeroporturi.',rules:[FORMS,OK,{caen:['5223','51']},yes('ev')]},
 {re:/maritim|naval|transportului pe apa|navigabil/,who:'Firme din transportul pe apă sau serviciile lui.',rules:[FORMS,OK,{caen:['50','5222']},yes('ev')]},
 {re:/feroviar/,who:'Firme din transportul feroviar.',rules:[FORMS,OK,{caen:['49']},yes('ev')]},
 {re:/transportului terestru/,who:'Firme cu servicii anexe transportului terestru.',rules:[FORMS,OK,{caen:['52']},yes('ev')]},
 {re:/reincarcare|e-move|emisii zero/,who:'Firme care instalează stații de încărcare sau trec la vehicule electrice.',rules:[FORMS,OK,yes('ev')]},
 {re:/\bstep\b|tehnologii(?:lor)? strategice/,who:'Firme care dezvoltă o tehnologie strategică: digitală, curată sau biotehnologie.',rules:[FORMS,OK,yes('project'),yes('deep')]},
 {re:/cercetare|inovar|transfer tehnologic|orizont/,who:'Proiecte de cercetare și inovare, de obicei cu o organizație de cercetare.',rules:[FORMS,OK,yes('project'),yes('research')]},
 {re:/\bimm\b|imm-uri|intreprinder|antrepren|companii|firmelor|operatori economici|investitii productive/,who:'Firme, după condițiile din ghidul apelului.',rules:[FORMS,OK]}
];
const KNOWN=PROGRAMMES.map(p=>p.ro).filter(Boolean),JUST=['Gorj','Hunedoara','Dolj','Galați','Prahova','Mureș'];
/** What the title and programme say about a call; null when it is not for firms or is already a checked programme. */
export function classify({title,programme}){
 const t=fold(title);if(KNOWN.some(k=>title.includes(k))||NOT_FIRMS.test(t)||/\bAT\b/.test(title))return null;const topic=TOPICS.find(x=>x.re.test(t));if(!topic)return null;
 const p=fold(programme).replaceAll('-',' '),region=p.includes('regional')?Object.keys(REGIONS).find(r=>p.includes(r.replaceAll('-',' ')))||'':'';if(p.includes('regional')&&!region)return null;
 const just=p.includes('ptj'),named=/valea jiului|v jiului/.test(t)?['Hunedoara']:Object.keys(COUNTIES).filter(c=>new RegExp('\\b'+fold(c)+'\\b').test(t)),counties=just?(named.length?named:JUST):[];
 return {who:topic.who,region,counties,rules:topic.rules&&[...topic.rules,...(region?[{region:[region]}]:counties.length?[{fact:'county',in:counties}]:[])]};
}
const OFFICE=[[/regional/,null],[/modernizare/,{label:'Ministerul Transporturilor · Fondul pentru modernizare',url:'https://fonduri.mt.ro/'}],[/acvacultura/,{label:'Programul pentru acvacultură și pescuit',url:'https://ampeste.ro/'}],[/tranzitie justa/,{label:'Programul Tranziție Justă · ghiduri',url:'https://mfe.gov.ro/ptj/ghiduri/'}]];
const guide=(programme,region)=>{const n=region&&NETWORK.find(x=>x.region===region);if(n)return {label:n.name+' · ghidul apelului',url:n.url};return OFFICE.find(([re,v])=>v&&re.test(fold(programme)))?.[1]||{label:'Ministerul Fondurilor Europene',url:'https://mfe.gov.ro/'}};
const lei=n=>new Intl.NumberFormat('ro-RO').format(Math.round(n/1e5)/10).replace(/\s/g,' ')+' milioane lei',day=d=>d.slice(0,10).split('-').reverse().join('.')+', ora '+d.slice(11);
// Romania is at +02:00 from the last Sunday of October to the last Sunday of March.
const lastSunday=(y,m)=>{const d=new Date(Date.UTC(y,m+1,0));d.setUTCDate(d.getUTCDate()-d.getUTCDay());return d.getTime()};
export const instant=s=>{const t=Date.parse(s.replace(' ','T')+':00Z'),y=new Date(t).getUTCFullYear(),summer=t>=lastSunday(y,2)+3*36e5&&t<lastSunday(y,9)+4*36e5;return new Date(t-(summer?3:2)*36e5).toISOString()};
/** A stored call in the same shape as a checked programme, so questions, steps and the file work the same way. */
export function asProgramme(r){
 const c=classify(r);if(!c)return null;const source=guide(r.programme,c.region),full=r.budget&&r.asked!=null?r.asked/r.budget:null;
 return {id:'ro:'+r.code,lead:true,kind:'investment',name:r.title,benefit:r.budget?'Buget total '+lei(r.budget):'Suma este în ghid',who:c.who,region:c.region,counties:c.counties,alert:!!c.rules,
  demand:full===null||full<.05?'':full>=1?'S-au cerut deja '+lei(r.asked)+', mai mult decât bugetul. Întreabă dacă merită să depui.':'S-a cerut deja '+Math.round(full*100)+'% din buget.',
  closes:instant(r.closes),limit:day(r.closes)+'.',rules:c.rules||[],
  confirm:['Ghidul final spune că firma poate depune','Codul CAEN al firmei este acceptat','Ajutoarele de stat și de minimis primite au loc în plafon','Firma are banii pentru partea ei și pentru TVA-ul nedeductibil','Nimic din proiect nu a fost comandat sau plătit înainte de data permisă în ghid'],
  firm:[['inregistrare','Certificatul de înregistrare al firmei'],['oferte','Oferte de preț pentru ce vrea să cumpere'],['spatiu','Actul pentru spațiul unde se face investiția'],['bani','Dovada banilor pentru partea proprie']],
  cabinet:[['ghid','Ghidul solicitantului, cu toate modificările, citit până la capăt'],['bilant','Ultimele situații financiare depuse'],['fiscal','Certificatele de atestare fiscală'],['imm','Declarația de încadrare ca IMM'],['minimis','Lista ajutoarelor primite în ultimii 3 ani']],
  where:'Platforma MySMIS2021',how:'Cererea se depune online, cu semnătură electronică calificată. Verifică în ghid dacă se trimite altfel.',after:'',source,checked:new Date(r.seen_at*1000).toISOString().slice(0,10)};
}
async function open(url,jar,fetcher){
 const r=await fetcher(url,{headers:{'User-Agent':'HarvestConta/1.0',Accept:'text/html',...(jar.size?{Cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')}:{})},redirect:'error',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('unavailable');
 for(const c of r.headers.getSetCookie?.()||[]){const m=c.match(/^([^=;\s]+)=([^;]*)/);if(m)jar.set(m[1],m[2])}
 return new TextDecoder().decode(await readBoundedBytes(r,1_500_000,(_,m)=>Error(m)));
}
/** Reads one third of the programmes. Filters add up inside one visit, so each programme gets its own visit. */
export async function refreshNational(env,h,fetcher,part){
 const now=h.now(),names=PARTS[part];let failed=0;
 await Promise.all(names.map(async name=>{
  try{
   const jar=new Map();await open(LIST+'?ir_rowfilter=DESCHIS',jar,fetcher);const {rows,seen}=readList(await open(LIST+'?ir_rowfilter='+encodeURIComponent(name),jar,fetcher));
   // An empty page can be a real answer or a changed layout; either way nothing is removed because of it.
   if(!seen)throw Error('format');const mine=rows.filter(r=>fold(r.programme).includes(fold(name.replace('Program ','')))&&classify(r)),put=[];
   for(const r of mine){
    const d=readDates(await open(r.link,jar,fetcher));if(!d)throw Error('format');
    put.push(h.sql(env,`INSERT INTO national_calls(code,programme,title,opens,closes,budget,asked,part,seen_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET programme=excluded.programme,title=excluded.title,opens=excluded.opens,closes=excluded.closes,budget=excluded.budget,asked=excluded.asked,part=excluded.part,seen_at=excluded.seen_at`,r.code,r.programme,r.title,d.opens,d.closes,r.budget,r.asked,name,now));
   }
   if(seen<50)put.push(h.sql(env,'UPDATE national_calls SET closes=? WHERE part=? AND seen_at<? AND closes>?',new Date(now*1000).toISOString().slice(0,16).replace('T',' '),name,now,new Date(now*1000).toISOString().slice(0,16).replace('T',' ')));
   if(put.length)await env.DB.batch(put);
  }catch{failed++}
 }));
 return {total:names.length,failed};
}
export async function nationalPrograms(env,h){
 const now=h.now()*1000;return (await h.all(env,'SELECT * FROM national_calls WHERE closes>=? ORDER BY closes,code LIMIT 300',new Date(now-864e5).toISOString().slice(0,10))).map(asProgramme).filter(p=>p&&Date.parse(p.closes)>now);
}
/** One call by id, also after it closed, so a started file stays readable. */
export async function nationalProgram(env,h,id){if(typeof id!=='string'||!id.startsWith('ro:'))return null;const r=await h.first(env,'SELECT * FROM national_calls WHERE code=?',id.slice(3));return r?asProgramme(r):null}
