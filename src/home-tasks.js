import './home-tasks.css';
import {dayGreeting,greetingName} from './dashboard.js';
// The accountant's front page: what you came to do, one tap each. The numbers come from the same trail as the menu.
const TASKS=[
 ['nav:document-intake','camera','Fotografiază acte','Bonuri și facturi primite de la clienți',''],
 ['nav:documents','check','Verifică actele','Ce a venit și așteaptă ochiul tău','documents'],
 ['home-ask','users','Cere acte','Un mesaj la toți cei cu lipsuri',''],
 ['nav:declaration-queue','clock','Declarații','Ce depui și până când','declaration-queue'],
 ['home-month','upload','Trimite în SAGA','Facturile aprobate, pe firme','exports'],
 ['nav:bank','bank','Bancă','Extrase, încasări și plăți','bank'],
 ['nav:hub','message','Mesaje','Discuțiile cu clienții','hub']
];
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const homeHello=(name,now)=>{const g=dayGreeting(now);return '<h1>'+g.hello+', '+esc(greetingName(name))+'!</h1><p>'+g.date+'</p>'};
export const homeTasks=(ic,name)=>'<header id="home-hello">'+homeHello(name)+'</header><nav class="home-tasks" aria-label="Lucrările principale">'+TASKS.map(([act,icon,title,text,trail])=>'<button type="button" data-act="'+act+'" aria-label="'+title+'"'+(trail?' data-trail="'+trail+'"':'')+'><span class="home-task-icon">'+ic(icon)+'</span><strong>'+title+'</strong><small>'+text+'</small></button>').join('')+'</nav>';
