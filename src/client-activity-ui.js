const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const int=v=>Number.isSafeInteger(v)&&v>=0;
export function validClientActivity(d){return !!d&&int(d.total)&&int(d.unread_messages)&&int(d.unread_documents)&&d.unread_messages+d.unread_documents<=d.total&&Array.isArray(d.items)&&d.items.length===Math.min(20,d.total)&&d.items.every(x=>['message','document'].includes(x.kind)&&typeof x.id==='string'&&/^[a-f0-9-]{36}$/i.test(x.id)&&typeof x.client_id==='string'&&/^[a-f0-9-]{36}$/i.test(x.client_id)&&typeof x.preview==='string'&&[0,1].includes(x.unread)&&typeof x.client_name==='string'&&typeof x.author_name==='string'&&typeof x.created_at==='string');}
const docTypes={invoice:'Factură',receipt:'Bon fiscal',z:'Raport Z',bank:'Extras bancar',other:'Document'};
const generatedName=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\.[a-z0-9]{1,8})?$/i;
function docTitle(x){return !x.preview||generatedName.test(x.preview.trim())?(docTypes[x.document_kind]||'Document')+' · fără denumire':x.preview}
export function groupClientActivity(items){
 const firms=new Map();for(const x of items){if(!firms.has(x.client_id))firms.set(x.client_id,{id:x.client_id,name:x.client_name,items:[],total:0,messages:0,documents:0});const g=firms.get(x.client_id);g.items.push(x);g.total++;if(x.unread){if(x.kind==='message')g.messages++;else g.documents++}}
 for(const g of firms.values()){const x=g.items[0];if(int(x.company_total)&&x.company_total>=g.total&&int(x.company_unread_messages)&&x.company_unread_messages>=g.messages&&int(x.company_unread_documents)&&x.company_unread_documents>=g.documents&&x.company_unread_messages+x.company_unread_documents<=x.company_total){g.total=x.company_total;g.messages=x.company_unread_messages;g.documents=x.company_unread_documents}}
 return [...firms.values()];
}
const dateTime=v=>{const d=new Date(String(v).replace(' ','T')+'Z');return Number.isFinite(d.valueOf())?new Intl.DateTimeFormat('ro-RO',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Bucharest'}).format(d):'Dată indisponibilă'};
function activityItem(x,icon){const doc=x.kind==='document',name=esc(x.author_name),title=doc?name+' a trimis un document':name+' ți-a scris',cta=doc?'Deschide documentul':'Deschide conversația';
 const action=doc?'<a class="activity-open" href="#'+esc(new URLSearchParams({view:'documents',firm:x.client_id,document:x.id}).toString())+'" data-activity-doc="'+esc(x.id)+'" data-client-id="'+esc(x.client_id)+'">'+cta+' '+icon('arrow')+'</a>':'<a class="activity-open" href="#hub?'+esc(new URLSearchParams({client:x.client_id}).toString())+'">'+cta+' '+icon('arrow')+'</a>';
 return '<article class="activity-card '+(x.unread?'activity-unread':'')+'"><span class="activity-type" aria-hidden="true">'+icon(doc?'doc':'message')+'</span><div class="activity-copy"><div class="activity-card-top"><strong>'+title+'</strong>'+(x.unread?'<span class="activity-new">Nou</span>':'')+'</div><small>'+esc(x.client_name)+' · '+esc(dateTime(x.created_at))+'</small><p>'+esc(doc?docTitle(x):x.preview)+'</p>'+action+'</div></article>';
}
function companyHTML(g,icon,open){
 const docs=g.items.filter(x=>x.kind==='document'),messages=g.items.filter(x=>x.kind==='message'),total=g.messages+g.documents;
 const groupLink='#'+esc(new URLSearchParams({view:'documents',firm:g.id}).toString()),msgLink='#hub?'+esc(new URLSearchParams({client:g.id}).toString());
 const counts='<span>'+icon('doc')+' '+g.documents+' '+(g.documents===1?'document nou':'documente noi')+'</span><span>'+icon('message')+' '+g.messages+' '+(g.messages===1?'mesaj necitit':'mesaje necitite')+'</span>'+(total===0?'<span>'+g.total+' '+(g.total===1?'activitate recentă':'activități recente')+'</span>':'');
 return '<details class="activity-company'+(total?' activity-company-unread':'')+'" data-activity-company="'+esc(g.id)+'" '+(open?'open':'')+'><summary><span class="activity-company-icon">'+icon('users')+'</span><div class="activity-company-main"><strong>'+esc(g.name)+'</strong><div class="activity-company-counts">'+counts+'</div></div><span class="activity-company-expand">'+icon('arrow')+'</span></summary><div class="activity-company-body">'+
 (docs.length?'<section><h3>Documente primite</h3><div class="activity-list">'+docs.map(x=>activityItem(x,icon)).join('')+'</div></section>':'')+
 (messages.length?'<section><h3>Mesaje primite</h3><div class="activity-list">'+messages.map(x=>activityItem(x,icon)).join('')+'</div></section>':'')+
 (g.total>g.items.length?'<p class="mini">'+g.items.length+' din '+g.total+' activități afișate. Deschide lista firmei pentru restul.</p>':'')+
 '<div class="activity-company-links"><a class="activity-footer-link" href="'+groupLink+'">Toate documentele firmei '+icon('arrow')+'</a><a class="activity-footer-link" href="'+msgLink+'">Deschide conversația '+icon('arrow')+'</a></div></div></details>';
}
export function clientActivityHTML(data,{icon,error='',busy=false,expanded=false,openFirms=new Set()}={}){
 const d=validClientActivity(data)?data:null,n=d?d.unread_messages+d.unread_documents:null;
 const heading='<header class="activity-heading"><div><span class="eyebrow">CABINET · PRIMITE</span><h2>Activitate nouă de la clienți'+(n>0?' <span class="activity-badge">'+n+'</span>':'')+'</h2><p>Mesaje și documente primite, grupate pe firme.</p></div><button type="button" class="btn secondary small" data-activity-refresh aria-label="Actualizează activitatea" '+(busy?'disabled':'')+'>'+icon('sync')+' Actualizează</button></header>';
 if(!d)return heading+'<p class="activity-empty" role="status">'+(error?'Nu am putut încărca activitatea. Încearcă din nou.':'Se verifică activitatea clienților…')+'</p>';
 const counts='<div class="activity-counts"><span>'+icon('message')+' '+d.unread_messages+' '+(d.unread_messages===1?'mesaj necitit':'mesaje necitite')+'</span><span>'+icon('doc')+' '+d.unread_documents+' '+(d.unread_documents===1?'document nou':'documente noi')+'</span></div>';
 const firms=groupClientActivity(d.items),shown=expanded?firms:firms.slice(0,6),more=firms.length>6;
 const list=shown.length?'<div class="activity-companies">'+shown.map(g=>companyHTML(g,icon,openFirms.has(g.id))).join('')+'</div>':'<div class="activity-empty">'+icon('check')+' <strong>Nu ai noutăți de la clienți.</strong></div>';
 return heading+counts+(error?'<p class="activity-error" role="status">Actualizarea nu a reușit. Afișăm ultima listă verificată.</p>':'')+list+'<footer class="activity-footer">'+(more?'<button type="button" class="btn secondary small" data-activity-expand aria-expanded="'+expanded+'">'+(expanded?'Arată mai puține':'Arată mai multe firme ('+firms.length+')')+'</button>':'')+'<a href="#view=hub" class="activity-footer-link">Toate mesajele '+icon('arrow')+'</a><a href="#view=documents" class="activity-footer-link">Toate documentele '+icon('arrow')+'</a>'+(d.total>d.items.length?'<p class="mini">'+d.items.length+' din '+d.total+' activități (cele necitite și ultimele 7 zile). Cele necitite au prioritate.</p>':'')+'</footer>';
}
// Only refresh while the accountant is on this visible dashboard. A read-only
// fetch never acknowledges messages/documents; clicking the exact document
// marks only its notification, without approving it.
export function mountClientActivity(el,{api,post,icon,openDocument,live=()=>true,notify=()=>{}}){
 let stopped=false,busy=false,data=null,error='',expanded=false,last=0,opening=false;
 const active=()=>!stopped&&el.isConnected&&live();
 const openFirms=()=>new Set([...el.querySelectorAll('[data-activity-company][open]')].map(n=>n.dataset.activityCompany));
 const paint=()=>{if(!active())return;const focused=el.contains(document.activeElement)&&document.activeElement;if(focused&&!focused.disabled&&!busy)return;el.innerHTML=clientActivityHTML(data,{icon,error,busy,expanded,openFirms:openFirms()})};
 const refresh=async(force=false)=>{if(!active()||busy||opening||document.hidden&&!force)return;busy=true;last=Date.now();if(!data)paint();try{const d=await api('/hub/client-activity');if(!validClientActivity(d))throw Error('Date incomplete.');if(active()){data=d;error=''}}catch{if(active())error='unavailable'}finally{busy=false;if(active()){const current=document.activeElement;if(el.contains(current)&&current.matches('button[data-activity-refresh],button[data-activity-expand]')){const sel=current.hasAttribute('data-activity-refresh')?'[data-activity-refresh]':'[data-activity-expand]';el.innerHTML=clientActivityHTML(data,{icon,error,busy,expanded,openFirms:openFirms()});el.querySelector(sel)?.focus({preventScroll:true})}else paint()}}};
 const click=async e=>{const target=e.target.closest('button,a[data-activity-doc]');if(!target||!el.contains(target)||!active())return;
  if(target.hasAttribute('data-activity-refresh')){await refresh(true);return}
  if(target.hasAttribute('data-activity-expand')){expanded=!expanded;el.innerHTML=clientActivityHTML(data,{icon,error,busy,expanded,openFirms:openFirms()});el.querySelector('[data-activity-expand]')?.focus({preventScroll:true});return}
  if(target.dataset.activityDoc){if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();if(opening)return;const row=data?.items.find(x=>x.kind==='document'&&x.id===target.dataset.activityDoc&&x.client_id===target.dataset.clientId);if(!row)return;opening=true;target.setAttribute('aria-disabled','true');try{const opened=await openDocument(row.id,row.client_id);if(opened&&active()&&row.unread)await post('/hub/client-activity/document-seen',{document_id:row.id})}catch(e){if(active())notify(e.message||'Document indisponibil.')}finally{opening=false;if(active()){target.removeAttribute('aria-disabled');await refresh(true)}}}
 };
 const visibility=()=>{if(!document.hidden&&Date.now()-last>10000)void refresh()};
 el.addEventListener('click',click);document.addEventListener('visibilitychange',visibility);const timer=setInterval(()=>void refresh(),60000);void refresh(true);
 return()=>{stopped=true;clearInterval(timer);el.removeEventListener('click',click);document.removeEventListener('visibilitychange',visibility)};
}
