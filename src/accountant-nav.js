import {filterTools} from './workspace-preset-ui.js';
import {routeAction} from './workspace-navigation.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const primaryRoutes=[
 ['home','home','Astăzi'],['clients','users','Clienți'],['assistant','assistant','Harvest AI'],['documents','doc','Documente'],
 ['declaration-queue','clock','Declarații'],['hub','message','Mesaje']
];
export function accountantNav(page,ic,mobile=false){
 const active=page==='declaration-work'?'declaration-queue':page==='archive'?'documents':page;
 return primaryRoutes.map(([route,icon,label])=>'<button type="button" data-trail="'+route+'" data-act="nav:'+route+'" class="'+(mobile?'dock-item':'nav')+(active===route?' active':'')+'"'+(active===route?' aria-current="'+(page===route?'page':'location')+'"':'')+' aria-label="'+label+'">'+ic(icon)+'<span>'+(mobile&&route==='documents'?'Acte':label)+'</span></button>').join('');
}
export function scopeBar({workspace,firm,period},ic){
 const scope=firm===undefined?'Cabinet':firm||'Toate firmele';
 return '<section class="hc-context" aria-label="Context de lucru"><div class="hc-identity"><small>'+esc(workspace||'Cabinet')+'</small><strong>'+esc(scope)+'</strong></div>'+
  (period?'<time datetime="'+esc(period)+'">'+esc(period)+'</time>':'')+
  '<div class="hc-commands"><button type="button" data-hc-search aria-label="Caută un instrument" aria-haspopup="dialog">'+ic('search')+'<span>Caută</span></button>'+
  '<button type="button" class="hc-links" data-act="nav:connections" aria-label="Conexiuni">'+ic('plug')+'<span>Conexiuni</span></button>'+
  '<button type="button" class="hc-menu" data-act="menu" aria-expanded="false" aria-controls="mobile-drawer" aria-label="Mai multe instrumente">'+ic('menu')+'</button></div></section>';
}
export function mountToolFinder(root){
 const trigger=root?.querySelector('[data-hc-search]');
 if(!trigger)return;
 trigger.onclick=()=>{
  if(!trigger.isConnected||root.querySelector('dialog[open]'))return;
  const dialog=document.createElement('dialog');dialog.className='hc-finder';
  dialog.setAttribute('aria-labelledby','hc-find-title');
  dialog.innerHTML='<header><h2 id="hc-find-title">Instrumente</h2><button type="button" aria-label="Închide căutarea">×</button></header><input autofocus type="search" aria-label="Caută după nume sau activitate" placeholder="Caută după nume sau activitate" maxlength="100"><p role="status"></p><div class="hc-results"></div>';
  root.append(dialog);
  const input=dialog.querySelector('input'),out=dialog.querySelector('.hc-results');
  const draw=()=>{
   const hits=filterTools(input.value).flatMap(g=>g.items.map(i=>[i[0],i[2],g.title]));
   dialog.querySelector('[role=status]').textContent=hits.length?hits.length+' instrumente':'Niciun rezultat. Încearcă alt termen.';
   out.innerHTML=hits.map(([route,name,group])=>'<button type="button" data-act="'+esc(routeAction(route))+'"><strong>'+esc(name)+'</strong><small>'+esc(group)+'</small></button>').join('');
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
