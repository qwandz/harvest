import {accountingDay,validDueDate} from './workflow.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const kinds=new Set(['document','message','task','declaration','bank','export','report','obligation','client','monthly']);
const month=v=>v===null||typeof v==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(v);
export function validAccountantActivity(d){
 if(!d||d.timezone!=='Europe/Bucharest'||!validDueDate(d.day)||!validDueDate(d.today)||d.day>d.today||!d.summary||!['total','firms','approved','messages','tasks_done','not_shown'].every(k=>int(d.summary[k]))||d.summary.firms>d.summary.total||d.summary.approved+d.summary.messages+d.summary.tasks_done>d.summary.total||!Array.isArray(d.events)||d.events.length>50||d.events.length>d.summary.total||(d.next!==null&&(typeof d.next!=='string'||d.next.length>1800||!/^[A-Za-z0-9_-]+$/.test(d.next))))return false;
 const seen=new Set();
 return d.events.every(x=>uuid(x.id)&&!seen.has(x.id)&&!!seen.add(x.id)&&uuid(x.client_id)&&typeof x.client_name==='string'&&x.client_name.length<=200&&kinds.has(x.kind)&&typeof x.label==='string'&&typeof x.action==='string'&&typeof x.icon==='string'&&/^20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(x.created_at)&&Number.isFinite(Date.parse(x.created_at.replace(' ','T')+'Z'))&&x.source&&uuid(x.source.id)&&typeof x.source.name==='string'&&x.source.name.length<=160&&month(x.source.period));
}
export function shiftDay(day,n){if(!validDueDate(day))return '';const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
const dayText=v=>validDueDate(v)?new Intl.DateTimeFormat('ro-RO',{dateStyle:'long',timeZone:'UTC'}).format(new Date(v+'T00:00:00Z')):v;
const timeFmt=new Intl.DateTimeFormat('ro-RO',{timeZone:'Europe/Bucharest',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'shortOffset',hourCycle:'h23'});
const timeText=v=>timeFmt.format(new Date(v.replace(' ','T')+'Z'));
const badge=(icon,label,n)=>'<div class="personal-metric">'+icon+'<strong>'+n+'</strong><span>'+label+'</span></div>';
const linkNames={document:'Verifică documentul',message:'Deschide mesajul',task:'Deschide sarcina',declaration:'Deschide fișa',bank:'Deschide extrasul',export:'Descarcă exportul',report:'Deschide raportul',obligation:'Deschide obligația',client:'Deschide firma',monthly:'Deschide luna'};
const directHref=x=>x.kind==='document'&&!x.source.state?'#'+new URLSearchParams({view:'documents',firm:x.client_id,document:x.source.id}).toString():x.kind==='message'?'#hub?'+new URLSearchParams({client:x.client_id,message:x.source.id}).toString():x.kind==='report'?'/api/hub/reports/'+x.source.id+'/file':x.kind==='export'?'/api/exports/'+x.source.id:null;
function rowHTML(x,icon){
 const href=directHref(x),file=['report','export'].includes(x.kind),attrs=' class="personal-source" data-personal-source="'+esc(x.id)+'"';
 const trigger=x.kind==='document'&&x.source.state==='purged'?'<span class="mini">Original eliminat · istoric păstrat</span>':x.kind==='document'&&x.source.state?'<button type="button"'+attrs+'>Deschide arhiva documentelor '+icon('arrow')+'</button>':href?'<a href="'+esc(href)+'"'+(file?' class="personal-source"':attrs)+'>'+esc(linkNames[x.kind])+' '+icon('arrow')+'</a>':'<button type="button"'+attrs+'>'+esc(linkNames[x.kind])+' '+icon('arrow')+'</button>';
 return '<article class="personal-row"><span class="personal-row-icon personal-'+esc(x.kind)+'" aria-hidden="true">'+icon(x.icon)+'</span><div class="personal-row-copy"><div class="personal-row-label"><strong>'+esc(x.label)+'</strong><time datetime="'+esc(x.created_at.replace(' ','T')+'Z')+'" title="'+esc(x.created_at)+' UTC">'+esc(timeText(x.created_at))+'</time></div>'+(x.source.name?'<p>'+esc(x.source.name)+'</p>':'')+(x.source.period?'<small>Dosar '+esc(x.source.period)+'</small>':'')+trigger+'</div></article>';
}
export function groupAccountantActivity(items){
 const groups=new Map();for(const x of items){if(!groups.has(x.client_id))groups.set(x.client_id,{id:x.client_id,name:x.client_name,items:[]});groups.get(x.client_id).items.push(x)}return [...groups.values()];
}
export function accountantActivityHTML(data,{mode='full',day=accountingDay(),icon=()=>'',error='',busy=false,events=[],next=null}={}){
 const home=mode==='home',heading=home?'<div class="personal-heading"><div><span class="eyebrow">CABINET · ISTORIC PERSONAL</span><h2>Activitatea mea de azi</h2><p>Ce ai făcut în cabinet, pe fiecare firmă.</p></div><a class="btn secondary small" href="#view=accountant-activity">Tot istoricul '+icon('arrow')+'</a></div>':'<div class="personal-heading"><div><span class="eyebrow">CABINET · ISTORIC PERSONAL</span><h1>Activitatea mea</h1><p>Acțiunile înregistrate de contul tău, grupate pe firme și pe zi.</p></div><button type="button" class="btn secondary" data-personal-action="refresh" '+(busy?'disabled':'')+'>'+icon('sync')+' Actualizează</button></div>';
 const today=data?.today||accountingDay(),controls=home?'':'<div class="personal-date"><button type="button" class="btn secondary small" data-personal-action="previous" '+(busy||!validDueDate(shiftDay(day,-1))?'disabled':'')+'>← Ziua anterioară</button><label>Ziua<input type="date" data-personal-day value="'+esc(day)+'" min="2000-01-01" max="'+esc(today)+'" '+(busy?'disabled':'')+'></label><button type="button" class="btn secondary small" data-personal-action="next" '+(busy||day>=today?'disabled':'')+'>Ziua următoare →</button><button type="button" class="btn secondary small" data-personal-action="today" '+(busy||day===today?'disabled':'')+'>Astăzi</button></div>';
 const note='<p class="mini personal-note">Ora României. Istoric din operațiunile consemnate în Harvest, nu monitorizare a timpului și nici registru contabil complet. Eticheta descrie acțiunea atunci când a fost înregistrată; sursa se deschide în starea ei actuală.</p>';
 if(!data)return heading+controls+'<p class="personal-empty" role="status">'+(error?'Nu am putut încărca istoricul.':'Se încarcă activitatea…')+'</p>'+(error?'<button type="button" class="btn secondary small" data-personal-action="refresh">Încearcă din nou</button>':'')+note;
 const n=data.summary,shown=home?events.slice(0,5):events,groups=groupAccountantActivity(shown);
 const metrics='<div class="personal-metrics">'+badge(icon('check'),'Acțiuni',n.total)+badge(icon('users'),'Firme',n.firms)+badge(icon('doc'),'Aprobări',n.approved)+badge(icon('message'),'Mesaje trimise',n.messages)+badge(icon('calendar'),'Marcări finalizat',n.tasks_done)+'</div>';
 const list=groups.length?'<div class="personal-groups">'+groups.map(g=>'<section class="personal-group"><header><strong>'+esc(g.name)+'</strong><span>'+g.items.length+' afișate</span></header>'+g.items.map(x=>rowHTML(x,icon)).join('')+'</section>').join('')+'</div>':'<p class="personal-empty" role="status">Nu există acțiuni asociate firmelor pentru această zi.</p>';
 const omitted=n.not_shown?'<p class="mini personal-note">'+n.not_shown+' alte intrări din jurnal nu sunt incluse aici (fără firmă verificabilă sau tip nesuportat). <a href="#view=audit">Vezi jurnalul cabinetului</a>.</p>':'';
 return heading+controls+'<p class="personal-day">'+esc(dayText(day))+' · ora României</p>'+metrics+(error?'<p class="notice" role="status">Nu am putut actualiza lista. Datele afișate sunt ultima pagină confirmată; reîncearcă.</p>':'')+list+(home&&n.total>shown.length?'<p class="mini">'+shown.length+' afișate din '+n.total+'. <a href="#view=accountant-activity">Vezi toate acțiunile zilei.</a></p>':!home&&next?'<div class="personal-more"><span>'+shown.length+' afișate din '+n.total+'</span><button type="button" class="btn secondary" data-personal-action="more" '+(busy?'disabled':'')+'>'+ (busy?'Se încarcă…':'Încarcă mai multe')+'</button></div>':'')+omitted+note;
}
export function mountAccountantActivity(el,{api,icon,mode='full',initialDay,onDay=()=>{},openSource,live=()=>true,notify=()=>{}}={}){
 if(!el)return ()=>{};
 let day=mode==='home'?accountingDay():validDueDate(initialDay)&&initialDay<=accountingDay()?initialDay:accountingDay(),data=null,items=[],next=null,busy=false,epoch=0,stopped=false,error='',opening=false;
 const active=()=>!stopped&&el.isConnected&&live();
 const draw=(focus='')=>{if(!active())return;el.innerHTML=accountantActivityHTML(data,{mode,day,icon,error,busy,events:items,next});if(focus)el.querySelector(focus)?.focus({preventScroll:true})};
 const load=async(more=false,focus='')=>{
  if(!active()||busy||opening||more&&!next)return;
  const requestDay=day,n=++epoch,query=new URLSearchParams({day,...(more?{cursor:next}:{})});busy=true;error='';if(!more){items=[];data=null;next=null}draw();
  try{const r=await api('/accountant/activity?'+query);if(!active()||epoch!==n||day!==requestDay)return;if(!validAccountantActivity(r)||r.day!==requestDay)throw Error('Istoric incomplet.');
   const known=new Set(items.map(x=>x.id));items=more?[...items,...r.events.filter(x=>!known.has(x.id))]:r.events;data=r;next=r.next;
  }catch{if(active()&&epoch===n)error='unavailable'}finally{if(active()&&epoch===n){busy=false;draw(focus)}}
 };
 function setDay(value,focus){if(!active()||!validDueDate(value)||value>(data?.today||accountingDay())||value===day)return;day=value;onDay(day);busy=false;void load(false,focus)}
 const click=async e=>{
  const node=e.target.closest('button[data-personal-action],button[data-personal-source],a[data-personal-source]');if(!node||!el.contains(node)||!active())return;
  const action=node.dataset.personalAction;
  if(action){const sel='[data-personal-action="'+action+'"]';if(action==='previous')setDay(shiftDay(day,-1),sel);else if(action==='next')setDay(shiftDay(day,1),sel);else if(action==='today')setDay(accountingDay(),'[data-personal-day]');else if(action==='more')void load(true,sel);else if(action==='refresh')void load(false,sel);return;}
  if(node.matches('a')&&(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey))return;
  const row=items.find(x=>x.id===node.dataset.personalSource);if(!row||opening)return;e.preventDefault();opening=true;node.setAttribute('aria-disabled','true');try{await openSource?.(row,active)}catch(err){if(active())notify(err.message||'Sursa nu mai este disponibilă.')}finally{opening=false;if(active())node.removeAttribute('aria-disabled')}
 };
 const change=e=>{if(e.target.matches('[data-personal-day]')){if(validDueDate(e.target.value)&&e.target.value<=(data?.today||accountingDay()))setDay(e.target.value,'[data-personal-day]');else{e.target.value=day;notify('Alege o zi validă.')}}};
 el.addEventListener('click',click);el.addEventListener('change',change);void load();
 return ()=>{stopped=true;epoch++;el.removeEventListener('click',click);el.removeEventListener('change',change)};
}
