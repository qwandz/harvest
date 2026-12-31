import {lawState} from './law-watch.js';
import {accountingDay} from './workflow.js';
import {groupHeadlines,matchesFocus,focusButtons,freshness,reviewLabel} from './briefing-review.js';
// Owner briefing: public headline evidence, not legal/fiscal advice or
// funding eligibility. Shared rolling publication window, no article content.
import {sheetLine} from './law-sheets-ui.js';
import {FISCAL_REFERENCE_SOURCES} from './intelligence-catalog.js';
import {isRecentBriefingItem,BRIEFING_WINDOW_MS} from './briefing-window.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const categories={fiscal:'Fiscal și afaceri',funding:'Finanțări · noutăți'};
const topics={fiscal:'Fiscal',business:'Afaceri',funding:'Finanțări'};
const types={proposal:'Propunere',announcement:'Anunț',award:'Rezultat de atribuire',call:'Apel menționat',report:'Raport',guidance:'Ghid',other:'Tip neconfirmat'};
const statuses={ok:'Actualizat',cached:'Ultima listă disponibilă',unavailable:'Sursă indisponibilă'};
const label=(map,key,fallback)=>Object.hasOwn(map,key)?map[key]:fallback;
const readKey=owner=>'harvest-fiscal-read:'+owner;
const validOwner=owner=>typeof owner==='string'&&owner.length>0;
const MAX_READ=500;
const nowDate=now=>now instanceof Date?now:new Date(now);
const art={
 external:'<path d="M7 17 17 7M7 7h10v10"/>',
 refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 8a7 7 0 0 1 11.5-2L20 10M4 14l2.4 4a7 7 0 0 0 11.5-2"/>',
 fiscal:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
 funding:'<path d="M12 3v4m0 10v4M3 12h4m10 0h4M5.6 5.6l2.8 2.8m7.2 7.2 2.8 2.8m0-12.8-2.8 2.8m-7.2 7.2-2.8 2.8"/><circle cx="12" cy="12" r="3"/>',
 calendar:'<rect x="4" y="6" width="16" height="15" rx="2"/><path d="M8 3v6m8-6v6M4 11h16"/>',
 resources:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 4v16M12 9h5M12 13h5"/>'
};
const glyph=name=>'<svg class="briefing-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+(art[name]||'')+'</svg>';
function safeLink(value,labelText,cls=''){
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port)return '';return '<a '+(cls?'class="'+esc(cls)+'" ':'')+'href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">'+ '<span>'+esc(labelText)+'</span>'+glyph('external')+'</a>'}catch{return ''}
}
function date(value){
 const d=new Date(value??'');return Number.isFinite(+d)?new Intl.DateTimeFormat('ro-RO',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Bucharest'}).format(d)+' · ora României':'Dată indisponibilă';
}
export function getBriefingRead(owner){
 if(!validOwner(owner))return new Set();
 try{const v=JSON.parse(localStorage.getItem(readKey(owner))||'[]');return new Set(Array.isArray(v)?v.filter(x=>typeof x==='string'&&x.length>0&&x.length<=2048).slice(-MAX_READ):[])}catch{return new Set()}
}
function storeRead(owner,read){if(!validOwner(owner))return;try{localStorage.setItem(readKey(owner),JSON.stringify([...read].slice(-MAX_READ)))}catch{}}
export function markBriefingRead(owner,ids){const read=getBriefingRead(owner);for(const id of ids)read.add(id);storeRead(owner,read)}
const inChannel=(i,channel)=>!channel||(Array.isArray(i.channels)&&i.channels.length?i.channels.some(c=>c.id===channel):i.sourceId===channel);
const tabFor=i=>i.topic==='funding'?'funding':'fiscal';
const PAGE_SIZE=10;
const pageSlice=(items,page)=>{const max=Math.max(1,Math.ceil(items.length/PAGE_SIZE)),index=Math.max(0,Math.min(max-1,Number.isInteger(page)?page:0));return {rows:items.slice(index*PAGE_SIZE,index*PAGE_SIZE+PAGE_SIZE),index,max}};
export function currentBriefingItems(data,now=new Date()){
 const instant=nowDate(now);if(!Array.isArray(data?.items)||!Number.isFinite(+instant))return [];
 const seen=new Set(),result=[];
 for(const item of data.items){
  if(!item||typeof item.id!=='string'||!item.id||seen.has(item.id)||typeof item.title!=='string'||!item.title.trim()||item.relevant!==true||!Object.hasOwn(topics,item.topic)||!isRecentBriefingItem(item,instant))continue;
  seen.add(item.id);result.push(item);
 }
 return result.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||a.id.localeCompare(b.id));
}
const notice='<p class="mini briefing-boundary">Verifică sursa și aplicabilitatea. Știrea nu confirmă apelul deschis sau eligibilitatea. Nu depunem cereri.</p>';
const links=()=>'<section class="briefing-quick-links" aria-label="Resurse oficiale la îndemână"><h2>'+glyph('resources')+'<span>Resurse oficiale</span></h2><div class="briefing-link-grid">'+FISCAL_REFERENCE_SOURCES.map(s=>'<article class="briefing-link-card">'+safeLink(s.url,s.title,'linktext')+'</article>').join('')+'</div></section>';
const sourcePanel=(sources,now)=>'<details class="panel workflow-inner-disclosure briefing-sources"><summary>Starea și proveniența surselor · '+sources.length+'</summary><div class="section briefing-source-grid">'+sources.map(s=>'<article class="briefing-source-card"><h3>'+esc(s.title||'Sursă')+'</h3><span class="pill '+(s.status==='ok'?'green':s.status==='cached'?'amber':'gray')+'">'+esc(label(statuses,s.status,'Stare neconfirmată'))+'</span>'+(s.problem?'<p class="mini"><strong>'+(s.problem==='format'?'Formatul sursei s-a schimbat. Citește direct sursa.':'Sursa nu a răspuns la ultima încercare.')+'</strong></p>':'')+'<p class="mini">'+esc(freshness(s,now))+'</p>'+(s.checkedAt?'<p class="mini">Ultima verificare tehnică: '+esc(date(s.checkedAt))+'</p>':'')+(s.successAt?'<p class="mini">Ultima preluare reușită: '+esc(date(s.successAt))+'</p>':'')+(s.attribution?'<p class="mini">Atribuire: '+esc(s.attribution)+'</p>':'')+(s.licenseNote?'<p class="mini">'+esc(s.licenseNote)+'</p>':'')+(s.note?'<p class="mini">'+esc(s.note)+'</p>':'')+(Number.isSafeInteger(s.relevantCount)&&s.relevantCount>=0?'<p class="mini">Publicații relevante în răspunsul sursei: '+esc(s.relevantCount)+'</p>':'')+safeLink(s.url,'Deschide sursa oficială','linktext')+'</article>').join('')+'</div><p class="section mini">Acoperirea depinde de sursele și listele disponibile. O preluare reușită nu atestă exhaustivitatea știrilor; data publicării este distinctă de data preluării.</p></details>';
function itemHTML(i,read,sheets){
 const review=i.topic==='funding'?'':'<p class="briefing-change"><strong>'+esc(sheets?.get(i.url)?sheetLine(sheets.get(i.url)):reviewLabel(i)+' · Necesită lectură')+'</strong></p>'+(sheets?.get(i.url)?.action?'<p>'+esc(sheets.get(i.url).action)+'</p>':'')+'<button type="button" class="btn secondary small" data-briefing="sheet" data-news-item="'+esc(i.id)+'">Ce se schimbă?</button> <button type="button" class="btn secondary small" data-briefing="affected" data-news-item="'+esc(i.id)+'">Verifică firmele afectate</button>';
 const other=i.related||[];
 const same=Array.isArray(i.channels)?i.channels.filter(c=>c.id!==i.sourceId):[];
 const related=other.length||same.length?'<details class="briefing-reason"><summary>Mai multe surse pentru acest titlu</summary>'+
 same.map(c=>'<p>'+esc(c.title)+'</p>').join('')+other.map(r=>'<p>'+safeLink(r.url,r.sourceTitle||'Sursă','linktext')+' · '+esc(date(r.publishedAt))+'</p>').join('')+'</details>':'';
 const seen=[i,...other].every(x=>read.has(x.id));
 return '<article class="panel briefing-item '+(!seen?'briefing-unread':'')+'" data-brief-topic="'+esc(i.topic)+'"><div class="briefing-card-inner"><div class="briefing-item-meta"><div class="briefing-tags"><span class="briefing-topic-tag">'+glyph(i.topic==='funding'?'funding':'fiscal')+esc(label(topics,i.topic,'Știre'))+'</span><span class="briefing-type-tag">'+esc(label(types,i.type,'Tip neconfirmat'))+'</span></div><span class="briefing-read-state '+(seen?'is-read':'is-unread')+'">'+(seen?'Citită':'Necitită')+'</span></div><h3>'+esc(i.title)+'</h3><p class="briefing-publication"><strong>'+esc(i.sourceTitle||'Sursă oficială')+'</strong><span>'+glyph('calendar')+'Publicată: '+esc(date(i.publishedAt))+'</span></p><div class="briefing-insight">'+(i.nextCheck?'<p><b>Ce verifici în sursa originală:</b> '+esc(i.nextCheck)+'</p>':'')+related+review+(i.reason?'<details class="briefing-reason"><summary>De ce apare aici</summary><p>'+esc(i.reason)+'</p></details>':'')+'</div><div class="briefing-actions briefing-card-actions">'+safeLink(i.url,'Citește publicația oficială','btn secondary')+'<button type="button" class="btn secondary small" data-briefing="read" data-brief-id="'+esc(i.id)+'">'+(seen?'Marchează necitită':'Marchează citită')+'</button></div></div></article>';
}
function lawsHTML(laws,now){
 if(!Array.isArray(laws)||!laws.length)return '';const today=accountingDay(now);
 return '<section class="panel law-watch" aria-label="Legi noi, verificate"><h2>Legi noi, verificate</h2>'+laws.map(l=>'<details class="law-item"><summary><span><strong>'+esc(l.title)+'</strong><small>'+esc(l.act)+' · '+esc(lawState(l,today))+'</small></span></summary><p><b>Pe cine privește:</b> '+esc(l.who)+'.</p><p>'+esc(l.means)+'</p>'+(l.todo?'<p><b>De făcut:</b> '+esc(l.todo)+'</p>':'')+'<p>'+safeLink(l.url,'Textul oficial ↗','linktext')+'</p></details>').join('')+'</section>';
}
export function briefingHTML(data,read=new Set(),{tab='fiscal',focusKey='',channel='',sheets=null,page=0,now=new Date(),loading=false,error=''}={}){
 tab=Object.hasOwn(categories,tab)?tab:'fiscal';
 const valid=!!data&&Array.isArray(data.items)&&Array.isArray(data.sources),items=currentBriefingItems(valid?data:null,now),selected=items.filter(i=>tabFor(i)===tab&&(tab!=='fiscal'||matchesFocus(i,focusKey)&&inChannel(i,channel)));
 const shown=pageSlice(groupHeadlines(selected),page);
 const unread=t=>items.filter(i=>tabFor(i)===t&&!read.has(i.id)).length;
 const tabs='<div class="briefing-tabs" role="tablist" aria-label="Categorii briefing">'+Object.entries(categories).map(([k,v])=>'<button id="briefing-tab-'+k+'" type="button" class="briefing-tab '+(k===tab?'active':'')+'" data-topic="'+k+'" role="tab" aria-selected="'+(k===tab)+'" aria-controls="briefing-content" tabindex="'+(k===tab?'0':'-1')+'" data-briefing="tab" data-tab="'+k+'"><span class="briefing-tab-icon">'+glyph(k)+'</span><span class="briefing-tab-copy"><strong>'+esc(v)+'</strong><span class="briefing-tab-count">'+unread(k)+' necitite</span></span></button>').join('')+'</div>';
 const header='<header class="briefing-masthead'+(loading?' is-refreshing':'')+'"><div class="briefing-masthead-main"><div><span class="briefing-masthead-eyebrow">'+glyph('calendar')+' Ultimele 14 zile · după publicare</span><h1>Noutăți și finanțări</h1></div><button type="button" class="briefing-refresh" data-briefing="refresh" '+(loading?'disabled':'')+'>'+glyph('refresh')+'<span>'+(loading?'Actualizează…':'Actualizează')+'</span></button></div>'+(valid?tabs:'')+'</header>';
 let body;
 if(!valid){
  body=loading?'<p class="panel section" role="status">Se verifică sursele oficiale…</p>':'<p class="panel section" role="alert">Briefingul nu a putut fi încărcat. Actualizează sau consultă direct sursele oficiale.</p>';
 }else{
  const coverage=(data.sources.some(s=>s.status==='unavailable')?'<p class="mini briefing-coverage" role="status">Unele surse sunt indisponibile; lista poate fi incompletă.</p>':'')+(data.truncated===true?'<p class="notice" role="status">Listă limitată la numărul maxim de publicații returnate. Nu este o listă completă; consultă sursele oficiale.</p>':'');
  const stale=error?'<p class="notice" role="alert">Actualizarea nu a reușit. Afișăm doar publicațiile recente din ultima listă primită, fără confirmarea actualității surselor.</p>':loading?'<p class="mini" role="status">Se verifică sursele; afișăm ultima listă primită.</p>':'';
  body=stale+(tab==='fiscal'?lawsHTML(data.laws,now):'')+coverage+(tab==='fiscal'?focusButtons(focusKey)+'<label class="field briefing-channel">Sursa<select data-channel><option value="">Toate sursele</option>'+data.sources.map(s=>'<option value="'+esc(s.id)+'"'+(s.id===channel?' selected':'')+'>'+esc(s.title)+(s.status==='unavailable'?' · indisponibilă':'')+'</option>').join('')+'</select></label>':'')+'<div role="tabpanel" id="briefing-content" aria-labelledby="briefing-tab-'+tab+'"><div class="briefing-actions briefing-list-toolbar"><p class="mini">'+selected.length+' recente · '+selected.filter(i=>!read.has(i.id)).length+' necitite pe dispozitiv.</p><button type="button" class="btn secondary small" data-briefing="all-read" '+(!shown.rows.some(i=>!read.has(i.id))?'disabled':'')+'>Marchează afișate ca citite</button>'+(tab==='funding'?'<button type="button" class="btn" data-act="nav:grant-finder">Deschide catalogul de apeluri</button>':'')+'</div>'+(selected.length?'<div class="briefing-item-grid">'+shown.rows.map(i=>itemHTML(i,read,sheets)).join('')+'</div>':'<p class="panel section empty">Nicio publicație relevantă cu dată exactă în ultimele 14 zile în lista disponibilă. Nu înseamnă că nu există noutăți; consultă și sursele oficiale.</p>')+(shown.max>1?'<div class="briefing-actions briefing-pagination"><button type="button" class="btn secondary small" data-briefing="prev" '+(shown.index===0?'disabled':'')+'>← Anterior</button><span>Pagina '+(shown.index+1)+' / '+shown.max+'</span><button type="button" class="btn secondary small" data-briefing="next" '+(shown.index>=shown.max-1?'disabled':'')+'>Următor →</button></div>':'')+'</div>'+(data.asOf?'<p class="mini">Lista returnată la '+esc(date(data.asOf))+'; fereastra de 14 zile se verifică la afișare.</p>':'')+sourcePanel(data.sources,now);
 }
 return '<div class="briefing-work">'+header+notice+body+'<details class="briefing-reference-disclosure"><summary>Resurse oficiale rapide · '+FISCAL_REFERENCE_SOURCES.length+'</summary>'+links()+'</details></div>';
}
export function mountBriefing(el,{api,owner,notify=()=>{},onData=()=>{},onAffected=()=>{},onSheet=()=>{},initial=null}){
 let channel='',sheets=new Map(),disposed=false,epoch=0,data=initial,tab='fiscal',focusKey='',page=0,read=getBriefingRead(owner),loading=false,error='',expiryTimer=null,visibleIds=new Set();
 const live=()=>!disposed&&el.isConnected;
 const focus=(act,value='')=>{const controls=[...el.querySelectorAll('[data-briefing]')];controls.find(b=>b.dataset.briefing===act&&(act==='focus'?b.dataset.focus===value:act==='tab'?b.dataset.tab===value:act==='read'?b.dataset.briefId===value:true)&&!b.disabled)?.focus()};
 const render=()=>{
  if(!live())return;clearTimeout(expiryTimer);const now=new Date();const shown=pageSlice(groupHeadlines(currentBriefingItems(data,now).filter(i=>tabFor(i)===tab&&(tab!=='fiscal'||matchesFocus(i,focusKey)&&inChannel(i,channel)))),page);page=shown.index;el.innerHTML=briefingHTML(data,read,{tab,focusKey,channel,sheets,page,now,loading,error});visibleIds=new Set(shown.rows.flatMap(i=>[i.id,...(i.related||[]).map(x=>x.id)]));
  // A page left open must not keep an item visible past the exact window.
  const oldest=currentBriefingItems(data,now).at(-1);
  if(oldest){const delay=Math.max(1,Date.parse(oldest.publishedAt)+BRIEFING_WINDOW_MS-+now+1);expiryTimer=setTimeout(()=>{if(live()){render();onData(data,read)}},delay)}
 };
 function publish(){if(live())onData(data,read)}
 async function load(refocus=false){
  if(loading)return;const n=++epoch;loading=true;error='';render();
  try{
   const d=await api('/fiscal-news');if(!live()||n!==epoch)return;
   if(!d||!Array.isArray(d.items)||!Array.isArray(d.sources))throw Error('Răspuns de briefing nevalid.');
   data=d;publish();
  }catch(e){if(live()&&n===epoch){error=e.message||'Sursă indisponibilă';notify(error)}}
  finally{if(live()&&n===epoch){loading=false;render();if(refocus)focus('refresh')}}
 }
 async function loadSheets(){try{const r=await api('/law-sheets');if(!live())return;sheets=new Map(r.sheets.map(s=>[s.url,s]));render()}catch{}}
 const pick=e=>{if(!e.target.matches('[data-channel]')||!live())return;channel=e.target.value;page=0;render();el.querySelector('[data-channel]')?.focus()};
 const click=e=>{
  const b=e.target.closest('[data-briefing]');if(!b||!el.contains(b)||!live()||b.disabled)return;
  const act=b.dataset.briefing;
  if(act==='focus'){focusKey=b.dataset.focus;page=0;render();focus('focus',focusKey);return}
  if(act==='refresh'){void load(true);return}
  if(act==='tab'&&Object.hasOwn(categories,b.dataset.tab)){tab=b.dataset.tab;page=0;render();focus('tab',tab);return}
  if(act==='next'||act==='prev'){page+=act==='next'?1:-1;render();focus('tab',tab);return}
  // Re-evaluate the window at action time and bind by ID, never array index.
  const selected=currentBriefingItems(data,new Date()).filter(i=>tabFor(i)===tab&&visibleIds.has(i.id));
  if(act==='sheet'){const item=selected.find(i=>i.id===b.dataset.newsItem);if(item)onSheet(item,sheets.get(item.url)||null,loadSheets);return}
  if(act==='affected'){const item=selected.find(i=>i.id===b.dataset.newsItem);if(item)onAffected(item);return}
  if(act==='all-read')selected.forEach(i=>read.add(i.id));
  else if(act==='read'){
   const item=groupHeadlines(selected).find(i=>i.id===b.dataset.briefId);
   if(!item)return;
   const group=[item,...(item.related||[])],seen=group.every(x=>read.has(x.id));
   for(const row of group)if(seen)read.delete(row.id);else read.add(row.id);
  }
  else return;
  storeRead(owner,read);publish();render();if(act==='all-read')focus('tab',tab);else focus('read',b.dataset.briefId);
 };
 const keys=e=>{
  const b=e.target.closest('[role="tab"][data-briefing="tab"]');if(!b||!el.contains(b)||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();tab=e.key==='Home'?'fiscal':e.key==='End'?'funding':tab==='fiscal'?'funding':'fiscal';page=0;render();focus('tab',tab);
 };
 const visibility=()=>{if(live()&&!document.hidden){render();publish()}};
 const storage=e=>{if(live()&&e.key===readKey(owner)){read=getBriefingRead(owner);render();publish()}};
 el.addEventListener('change',pick);el.addEventListener('click',click);el.addEventListener('keydown',keys);document.addEventListener('visibilitychange',visibility);window.addEventListener('storage',storage);
 void load();void loadSheets();return ()=>{disposed=true;el.removeEventListener('change',pick);epoch++;clearTimeout(expiryTimer);el.removeEventListener('click',click);el.removeEventListener('keydown',keys);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('storage',storage)};
}
