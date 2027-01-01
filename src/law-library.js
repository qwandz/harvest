// The official consolidated codes, kept in the database so an answer can quote the article it rests on.
// Files come from scripts/law-index.mjs. A new edition replaces the old one only after all its parts are in.
const file=async(env,name)=>{const r=await env.ASSETS.fetch(new Request('https://harvest.invalid/legislatie/'+name));if(!r.ok)throw Error('law file unavailable');return r.json()};
/** Loads at most `max` parts per run. Returns the number loaded; 0 when everything is current. */
export async function loadLaws(env,h,{max=3}={}){
 const {docs}=await file(env,'index.json'),have=new Map((await h.all(env,'SELECT doc,version,loaded,parts FROM law_editions')).map(x=>[x.doc,x]));let done=0;
 for(const d of docs){
  let at=have.get(d.doc);
  if(at?.version!==d.version){
   await env.DB.batch([h.sql(env,'DELETE FROM law_passages WHERE doc=? AND version=? AND version IS NOT (SELECT active_version FROM law_editions WHERE doc=?)',d.doc,d.version,d.doc),
    h.sql(env,'INSERT INTO law_editions(doc,name,url,edition,version,parts) VALUES(?,?,?,?,?,?) ON CONFLICT(doc) DO UPDATE SET name=excluded.name,url=excluded.url,edition=excluded.edition,version=excluded.version,parts=excluded.parts,loaded=0',d.doc,d.name,d.url,d.edition,d.version,d.parts.length)]);
   at={loaded:0};
  }
  for(let n=at.loaded;n<d.parts.length&&done<max;n++){
   const rows=await file(env,d.parts[n]),last=n+1===d.parts.length;
   await env.DB.batch([
    h.sql(env,"INSERT OR IGNORE INTO law_passages(doc,version,article,title,section,ord,body) SELECT ?,?,json_extract(value,'$.article'),json_extract(value,'$.title'),json_extract(value,'$.section'),json_extract(value,'$.ord'),json_extract(value,'$.body') FROM json_each(?)",d.doc,d.version,JSON.stringify(rows)),
    h.sql(env,'UPDATE law_editions SET loaded=? WHERE doc=? AND version=? AND loaded=?',n+1,d.doc,d.version,n),
    ...(last?[h.sql(env,'UPDATE law_editions SET active_version=version,loaded_at=CURRENT_TIMESTAMP WHERE doc=? AND version=? AND loaded=parts',d.doc,d.version),h.sql(env,'DELETE FROM law_passages WHERE doc=? AND version<>(SELECT active_version FROM law_editions WHERE doc=?)',d.doc,d.doc)]:[])
   ]);done++;
  }
  if(done>=max)break;
 }
 return done;
}
export const plain=s=>String(s??'').toLowerCase().replace(/ş/g,'ș').replace(/ţ/g,'ț').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const STOP=new Set('romania romaneasca romanesc si sau dar deci care cand cum unde cat cati cate cata cine este sunt esti sint era fost fie poate pot trebuie vreau vrea imi iti isi mai prea foarte din dintre prin pentru despre cu fara la de pe in un o unei unui unor niste nu da ca sa se ce al ai ale lui lor meu mea mei mele tau ta tale lei ron acum azi anul luna lege legea legislatie codul cod fiscal spune zici stii explica ajuta salut fac faci face buna multumesc firma firme societate srl am are avem aveti'.split(' '));
/** Romanian endings are cut so that „facturile” finds „factura”. */
export const stems=q=>[...new Set((plain(q).match(/[a-z0-9]{3,}/g)||[]).filter(w=>!STOP.has(w)).map(w=>/^\d+$/.test(w)?w:w.length>5?w.replace(/(?:elor|ilor|iilor|ului|ile|ele|iei|ii|ul|le|lor|a|e|i|u)$/,''):w.length>4?w.replace(/[aeiu]$/,''):w))].slice(0,12);
// Everyday words lead to the article that rules them; the search alone would rank many mentions higher.
const T=(re,...at)=>({re,at:at.map(x=>{const [doc,article]=x.split(':');return{doc:doc==='p'?'cod-procedura':'cod-fiscal',article}})});
export const TOPICS=[
 T(/(?:cass|sanatat).{0,40}(?:dividend|chiri|investit)|(?:dividend|chiri|investit).{0,40}(?:cass|sanatat)/,'f:170','f:174'),T(/(?:pfa|independent).{0,40}contribut|contribut.{0,40}(?:pfa|independent)/,'f:148','f:170'),
 T(/pierder/,'f:31'),T(/sponsoriz|mecenat/,'f:25','f:56'),T(/google|facebook|meta ads|irland|strainatat|extern|din (?:ue|afara)/,'f:317','f:278','f:307'),T(/(?:pastr|arhiv).{0,30}(?:document|acte)/,'p:109'),T(/cado/,'f:76','f:142'),
 T(/cot[ae].{0,30}tva|tva.{0,20}(?:cot|21|11|redus|standard)|cat e(?:ste)? tva|tva (?:este|e) \d/,'f:291'),T(/tva (?:la|de la) incasare/,'f:282'),T(/(?:plafon|scutir|neplatit|inregistr).{0,40}tva|tva.{0,40}(?:plafon|scutir|neplatit|inregistr)/,'f:310','f:316'),
 T(/(?:impozit|cot[ae]).{0,30}micro|micro.{0,40}(?:impozit|cot[ae])(?! pe profit)/,'f:51'),T(/micro/,'f:47','f:51','f:48','f:52'),T(/dividend/,'f:97','f:43'),T(/impozit.{0,12}profit/,'f:17','f:19','f:41'),T(/deductibil|nedeductibil|protocol|cheltuiel/,'f:25'),T(/amortiz|mijloc fix|mijloace fixe/,'f:28'),
 T(/masin|autoturism|vehicul|combustibil|motorina|benzina|50 ?%/,'f:298','f:25'),T(/dedu.{0,20}tva|tva.{0,20}dedu/,'f:297','f:299','f:298'),T(/taxare inversa/,'f:331'),T(/factur.{0,30}(?:contin|element|termen|emite|emit|15)|(?:contin|cand|element).{0,20}factur/,'f:319'),
 T(/perioad.{0,10}fiscal|tva (?:lunar|trimestrial)/,'f:322'),T(/decont|d ?300/,'f:323'),T(/recapitulativ|d ?390|intracomunitar/,'f:325'),T(/pfa|activitat.{0,4} independent|norma de venit|sistem real/,'f:67','f:68','f:69'),T(/chiri|cedarea folosint/,'f:83','f:84'),
 T(/salari|tichet|diurn/,'f:76','f:78'),T(/cas\b|pensi/,'f:138','f:137'),T(/cass|sanatat/,'f:156','f:155'),T(/contribut.{0,6} asiguratorie|cam\b/,'f:220^3'),T(/impozit.{0,12}(?:cladir|terenur|auto)/,'f:457','f:460','f:470'),
 T(/dobanz|dobanda/,'p:174','p:176'),T(/penalitat|intarzier/,'p:176','p:174','p:181'),T(/amen[dz]|contraventi/,'p:336'),T(/inactiv/,'p:92','f:11'),T(/esalon/,'p:184'),T(/prescript/,'p:110','p:215'),T(/rectificativ/,'p:105'),T(/inspecti|control/,'p:113','p:117'),T(/ramburs|restitu/,'p:168','f:303'),T(/nerezident/,'f:223','f:224'),T(/accize?/,'f:336')
];
// Temporary rules of other acts are printed inside the article they touch; the permanent rule comes first.
const INSERTED=/^(?:Legea|Ordonanța|OUG|O\.U\.G\.) .{0,60}\bArt\.|^\d+\) Conform/i;
const ASKS_AMOUNT=/\bcat[aie]?\b|cota|cote|nivel|procent|plafon|calcul|limita|ce impozit/,AMOUNT=/\d ?%|\d (?:de )?(?:lei|euro)/;
const cols='p.id,p.doc,p.article,p.title,p.section,p.ord,p.body',from='FROM law_passages p JOIN law_editions e ON e.doc=p.doc AND e.active_version=p.version';
const lineScores=(body,question)=>{const words=stems(question),amount=ASKS_AMOUNT.test(plain(question));return body.split('\n').map((text,i)=>{const t=plain(text).replace(/\btax(?:a|ei)\b/g,'$& tva');return{text,i,n:words.filter(w=>t.includes(w)).length+(AMOUNT.test(t)?amount?1.4:.3:0)-i*.05}})};
/** How well the best line of a passage answers the question; used when no model reads the passages. */
export const fit=(body,question)=>Math.max(...lineScores(body,question).map(l=>l.n));
/** The lines of a passage that answer the question, in their own order. */
export function focus(body,question,max=520){
 const lines=lineScores(body,question);
 let size=0;const keep=lines.toSorted((a,b)=>b.n-a.n).filter((l,k)=>{const ok=k===0||k<4&&l.n>=1&&size+l.text.length<=max;if(ok)size+=l.text.length;return ok});
 return keep.sort((a,b)=>a.i-b.i).map(l=>l.text.length>max?l.text.slice(0,l.text.lastIndexOf(' ',max))+'…':l.text).join('\n');
}
/** The passages an answer may rest on, best first. */
export async function searchLaw(env,h,question,{take=5}={}){
 const q=plain(question),words=stems(question);
 const named=[...q.matchAll(/\bart(?:icolul|icol)?\.? ?(\d{1,3}(?:\^\d{1,2})?)/g)].map(m=>m[1]).slice(0,2);if(!words.length&&!named.length)return [];
 const wanted=[...named.flatMap(a=>/procedur/.test(q)?[{doc:'cod-procedura',article:a}]:[{doc:'cod-fiscal',article:a}]),...TOPICS.filter(t=>t.re.test(q)).flatMap(t=>t.at)].slice(0,8);
 const [direct,found]=await Promise.all([
  wanted.length?h.all(env,'SELECT '+cols+' '+from+' JOIN json_each(?) j ON p.doc=json_extract(j.value,\'$.doc\') AND p.article=json_extract(j.value,\'$.article\') WHERE p.ord<30',JSON.stringify(wanted)):[],
  words.length?h.all(env,'SELECT '+cols+' '+from+' JOIN (SELECT rowid,bm25(law_passages_fts,5.0,1.0) r FROM law_passages_fts WHERE law_passages_fts MATCH ? ORDER BY r LIMIT 40) f ON f.rowid=p.id ORDER BY f.r',words.map(w=>'"'+w+'"'+(w.length>3?'*':'')).join(' OR ')):[]
 ]);
 const rank=new Map(wanted.map((w,i)=>[w.doc+w.article,named.length?i<named.length?14:8-i:9-i*1.5]).reverse()),seen=new Set(),all=[];
 [...direct,...found].forEach((p,i)=>{if(seen.has(p.id))return;seen.add(p.id);const t=plain(p.title),b=plain(p.body);
  const amount=ASKS_AMOUNT.test(q)&&AMOUNT.test(b)?3:0;
  const hit=words.filter(w=>b.includes(w)).length,head=words.filter(w=>t.includes(w)).length,pos=i-direct.length;
  p.score=(rank.get(p.doc+p.article)??0)+hit*2.5+head*2+(p.ord===0?wanted[0]?.doc===p.doc&&wanted[0].article===p.article?5:1.5:-Math.min(p.ord,12)*.2)-(INSERTED.test(p.body)?4:0)+amount+(pos>=0?Math.max(0,3-pos*.1):0)-(p.article.startsWith('pct')?2:0);if(words.length<2||hit+head>=Math.min(2,words.length)||rank.has(p.doc+p.article))all.push(p)});
 const per=new Map(),out=[];
 for(const p of all.sort((a,b)=>b.score-a.score)){const k=p.doc+p.section+p.article,n=per.get(k)??0;if(n>=3)continue;per.set(k,n+1);out.push(p);if(out.length===take)break}
 return out;
}
