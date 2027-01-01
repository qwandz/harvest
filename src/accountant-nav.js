import {filterTools,TOOL_GROUPS,allToolsCount} from './tool-map.js';
import {routeAction} from './workspace-navigation.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const primaryRoutes=[
 ['home','home','Astăzi'],['clients','users','Clienți'],['documents','doc','Acte'],['declaration-queue','clock','Declarații'],
 ['hub','message','Mesaje'],['assistant','assistant','Harvest AI']
];
export function accountantNav(page,ic,mobile=false){
 const active=page==='declaration-work'?'declaration-queue':page==='archive'?'documents':page;
 return primaryRoutes.map(([route,icon,label])=>'<button type="button" data-trail="'+route+'" data-act="nav:'+route+'" class="'+(mobile?'dock-item':'nav')+(active===route?' active':'')+'"'+(active===route?' aria-current="'+(page===route?'page':'location')+'"':'')+' aria-label="'+label+'">'+ic(icon)+'<span>'+(label)+'</span></button>').join('');
}
/** The whole menu, in the order the work happens. A phone already has the main ones at the bottom. */
export const MENU=[
 ['',[primaryRoutes[0],primaryRoutes[1]]],
 ['Lucrul lunii',[primaryRoutes[2],['bank','bank','Bancă'],primaryRoutes[3],['exports','upload','Trimite în SAGA']]],
 ['Comunicare',[primaryRoutes[4],primaryRoutes[5]]],
 ['La zi',[['fiscal-news','doc','Noutăți fiscale'],['grant-finder','bank','Finanțări']]],
 ['Cabinet',[['connections','plug','Conexiuni'],['all-tools','search','Toate instrumentele']]]
];
export const inMenu=route=>MENU.some(([,rows])=>rows.some(r=>r[0]===route));
const menuPage=page=>inMenu(page)?page:page==='declaration-work'?'declaration-queue':page==='archive'||page==='document-intake'?'documents':'';
export function accountantMenu(page,ic,mobile=false){
 const here=menuPage(page),main=new Set(primaryRoutes.map(r=>r[0]));
 return MENU.map(([title,rows])=>{const shown=mobile?rows.filter(r=>!main.has(r[0])):rows;return shown.length?'<div class="menu-group" role="group"'+(title?' aria-label="'+title+'"><div class="navlabel" aria-hidden="true">'+title+'</div>':'>')+shown.map(([route,icon,label])=>'<button type="button" data-trail="'+route+'" data-act="'+routeAction(route)+'" class="'+(mobile?'mobile-item':'nav')+(here===route?' active':'')+'"'+(here===route?' aria-current="'+(page===route?'page':'location')+'"':'')+'>'+ic(icon)+'<span>'+label+'</span></button>').join('')+'</div>':''}).join('');
}
/** One tap from every screen. The dot says whether ANAF still waits for somebody. */
const plug=(ic,page,anaf)=>{const tone=!anaf?'':anaf.connected&&anaf.callbackMatches!==false?'good':'wait',on=page==='connections';return '<button type="button" class="hc-plug'+(on?' active':'')+'" data-act="nav:connections"'+(on?' aria-current="page"':'')+' aria-label="Conexiuni'+(tone==='good'?', ANAF conectat':tone?', ANAF neconectat':'')+'">'+ic('plug')+'<span>Conexiuni</span>'+(tone?'<i data-tone="'+tone+'"></i>':'')+'</button>'};
export const navCommands=(ic,page='',anaf=null)=>'<div class="hc-commands">'+plug(ic,page,anaf)+'<button type="button" data-hc-search aria-label="Caută un instrument" aria-haspopup="dialog">'+ic('search')+'<span>Caută</span></button><button type="button" class="hc-menu" data-act="menu" aria-expanded="false" aria-controls="mobile-drawer" aria-label="Meniu">'+ic('menu')+'</button></div>';
/** Shown only when the screen is limited to one firm. */
export function scopeBar({firm,period}){
 if(!firm)return '';
 const month=/^\d{4}-\d{2}$/.test(period||'')?new Intl.DateTimeFormat('ro-RO',{timeZone:'UTC',month:'long',year:'numeric'}).format(new Date(period+'-01T00:00:00Z')):period;
 return '<section class="hc-context" aria-label="Pe ce lucrezi"><strong>'+esc(firm)+'</strong>'+(period?'<time datetime="'+esc(period)+'">'+esc(month)+'</time>':'')+'</section>';
}
export function mountToolFinder(root){
 const trigger=root?.querySelector('[data-hc-search]');
 if(!trigger)return;
 trigger.onclick=()=>{
  if(!trigger.isConnected||root.querySelector('dialog[open]'))return;
  const dialog=document.createElement('dialog');dialog.className='hc-finder';
  dialog.setAttribute('aria-labelledby','hc-find-title');
  dialog.innerHTML='<header><h2 id="hc-find-title">Ce vrei să faci?</h2><button type="button" aria-label="Închide căutarea">×</button></header><input autofocus type="search" aria-label="Caută după nume sau activitate" placeholder="ex. bon, TVA, salarii, stoc" maxlength="100"><p role="status"></p><div class="hc-results"></div>';
  root.append(dialog);
  const input=dialog.querySelector('input'),out=dialog.querySelector('.hc-results'),status=dialog.querySelector('[role=status]');
  const draw=()=>{
   const q=input.value.trim(),row=i=>'<button type="button" data-act="'+esc(routeAction(i[0]))+'"><strong>'+esc(i[2])+'</strong><small>'+esc(i[3])+'</small></button>';
   if(q){const hits=filterTools(q).flatMap(g=>g.items);status.textContent=hits.length?hits.length===1?'Un rezultat':hits.length+' rezultate':'Niciun rezultat. Încearcă alt cuvânt.';out.innerHTML=hits.map(row).join('')}
   else{status.textContent='Cele mai folosite';out.innerHTML=TOOL_GROUPS.map(g=>row(g.often[0])).join('')+'<button type="button" data-act="nav:all-tools"><strong>Toate instrumentele</strong><small>'+allToolsCount+', grupate după ce ai de făcut</small></button>'}
   out.scrollTop=0;
  };
  input.oninput=draw;draw();
  input.onkeydown=e=>{
   const first=out.querySelector('button');
   if(e.key==='ArrowDown'){e.preventDefault();first?.focus()}
   if(e.key==='Enter'&&!e.isComposing){e.preventDefault();first?.click()}
  };
  out.onkeydown=e=>{
   if(!['ArrowDown','ArrowUp'].includes(e.key))return;
   e.preventDefault();const b=e.target.closest('button');
   (e.key==='ArrowDown'?b?.nextElementSibling:b?.previousElementSibling||input)?.focus();
  };
  dialog.querySelector('header button').onclick=()=>dialog.close();
  dialog.onclose=()=>{dialog.remove();if(trigger.isConnected)trigger.focus()};
  out.onclick=e=>{if(e.target.closest('button'))dialog.close()};
  dialog.showModal();
 };
}
