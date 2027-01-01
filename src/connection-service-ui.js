import {accessFacts} from './service-access.js';
import {SERVICE_CATALOG,SERVICE_CATEGORIES} from './connection-service-catalog.js';
import {activeConnector} from './connectors.js';
const E=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x};
const B=(label,fn,cls='btn secondary')=>{const b=E('button',label,cls);b.type='button';b.onclick=fn;return b};
const A=(label,url)=>{const a=E('a',label+' ↗','btn secondary');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
const field=(title,x)=>{const l=E('label',title,'field');l.append(x);return l};
const input=(name,type)=>{const e=E('input');e.name=name;e.type=type;return e};
const block=(title,info)=>{const pane=E('section',undefined,'panel connection-service-panel'),h=E('header',undefined,'panelhead'),d=E('div');d.append(E('h2',title),E('p',info,'muted'));h.append(d);const body=E('div',undefined,'section connection-flow');pane.append(h,body);return {pane,body}};
export function printableServiceGuides(){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 return '<!doctype html><html lang="ro"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Harvest · ghid conexiuni</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:920px;margin:2rem auto;padding:0 1rem;color:#253b2b}article{border:1px solid #b9c8b1;border-radius:10px;padding:1rem;margin:1rem 0;break-inside:avoid}a{overflow-wrap:anywhere;color:#36593d}li{margin:.5rem 0}</style><h1>Harvest Conta · Ghid de conectare</h1><p>Servicii, metode de acces și pașii autorizați. Nu trimite chei, parole sau PIN prin chat/email. Instrucțiunile nu reprezintă o confirmare a conexiunii.</p>'+SERVICE_CATEGORIES.map(([id,title])=>'<h2>'+esc(title)+'</h2>'+SERVICE_CATALOG.filter(x=>x.category===id).map(x=>'<article><h3>'+esc(x.name)+'</h3><p>'+esc(x.mode)+'</p><p><b>Ce îți trebuie:</b> '+esc(x.credential)+'</p>'+accessFacts(x).map(([key,value])=>'<p><b>'+esc(key)+'</b> '+esc(value)+'</p>').join('')+'<ol>'+x.steps.map(([h,p])=>'<li><b>'+esc(h)+'</b> '+esc(p)+'</li>').join('')+'</ol>'+x.links.map(([label,url])=>'<p><a href="'+esc(url)+'">'+esc(label)+'</a> · '+esc(url)+'</p>').join('')+'</article>').join('')).join('')+'</html>';
}
function downloadAllGuides(){const u=URL.createObjectURL(new Blob([printableServiceGuides()],{type:'text/html;charset=utf-8'})),a=E('a');a.href=u;a.download='Harvest-ghid-conexiuni.html';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
export function mountServiceChooser(root,{category='',onSelect}){
 const {pane,body}=block('1. Alege serviciul','Caută instituția sau programul pe care îl folosești. Apoi vei vedea ce este necesar și pasul următor.');
 const search=input('service-search','search');search.placeholder='Caută ANAF, FGO, Oblio, REGES…';search.setAttribute('aria-label','Caută serviciu');const filter=E('div',undefined,'connection-category-tabs'),grid=E('div',undefined,'connection-service-grid'),msg=E('p','','mini');msg.setAttribute('role','status');
 const printable=B('Descarcă ghid complet',()=>downloadAllGuides(),'btn secondary small');body.append(search,filter,msg,grid);const resources=E('details',undefined,'connection-service-extra');resources.append(E('summary','Ghid complet · imprimabil'),printable);body.append(resources);root.replaceChildren(pane);let active=category;
 const categories=[['','Toate'],...SERVICE_CATEGORIES];
 const buttons=categories.map(([key,title])=>{const b=B(title,()=>{active=key;paint()});filter.append(b);return [key,b]});
 const term=s=>String(s||'').toLocaleLowerCase('ro-RO').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 function paint(){buttons.forEach(([key,b])=>b.setAttribute('aria-pressed',String(key===active)));grid.replaceChildren();const q=term(search.value).trim();const items=SERVICE_CATALOG.filter(g=>(!active||g.category===active)&&(!q||term(g.name+' '+g.mode+' '+g.credential).includes(q)));msg.textContent=items.length+' servicii disponibile în catalog';
  const add=(container,g)=>{const b=B('',()=>onSelect(g.id),'connection-studio-card connection-service-card');b.dataset.connectionFamily=g.id;b.append(E('span',g.mode,'connection-studio-tag'),E('h3',g.name),E('span','Vezi pașii →','connection-open-label'));container.append(b)};
  if(!active&&!q){const frequent=new Set(['anaf','saga','saga-desktop','standard','bank','mail']);const groups=E('div',undefined,'connection-directory-groups');const key=E('section',undefined,'connection-directory-featured');key.append(E('h3','Folosești frecvent'),E('p','Alege conexiunea sau importul potrivit cabinetului.','mini'));const top=E('div',undefined,'connection-service-grid');for(const g of items.filter(x=>frequent.has(x.id)))add(top,g);key.append(top);groups.append(key);
   for(const [id,title] of SERVICE_CATEGORIES){const subset=items.filter(g=>g.category===id&&!frequent.has(g.id));if(!subset.length)continue;const detail=E('details',undefined,'connection-service-extra');detail.append(E('summary',title+' · '+subset.length));const options=E('div',undefined,'connection-service-grid');for(const g of subset)add(options,g);detail.append(options);groups.append(detail)}grid.append(groups);
  }else for(const g of items)add(grid,g);
  if(!items.length)grid.append(E('p','Nu am găsit servicii cu acest nume. Caută după instituție sau program.','muted'));
 }
 search.oninput=paint;paint();return ()=>root.replaceChildren();
}
export function mountServiceGuide(root,service,{onBack,onAction,actionLabel,folded=false}={}){
 const toolActions=new Set(['vendor','etransport','validator','etva','fgo-reports','public','bnr','vies']);
 const hasTool=toolActions.has(service.action);
 const {pane,body}=block(hasTool?'Pregătește accesul':'Cum lucrezi cu acest serviciu','Accesul real depinde de drepturi, configurare și verificarea furnizorului.');
 const top=E('div',undefined,'connection-service-credential');top.append(E('span',service.mode,'eyebrow'),E('h3','Ce îți trebuie'),E('p',service.credential));body.append(top);
 const facts=E('details',undefined,'connection-service-extra');
 facts.append(E('summary','Date, costuri și oprirea accesului'));
 for(const [key,value] of accessFacts(service))facts.append(E('strong',key),E('p',value));
 body.append(facts);
 if(onAction)body.append(B(actionLabel||'Deschide instrumentul',onAction,hasTool?'btn secondary':'btn'));
 const guide=E('details',undefined,'connection-service-extra');guide.open=!hasTool&&!onAction;guide.append(E('summary','Pașii oficiali și sursele'));
 const steps=E('div',undefined,'connection-service-steps');for(const [i,[title,desc]] of service.steps.entries()){const card=E('article',undefined,'connection-service-step');card.append(E('span',String(i+1).padStart(2,'0'),'connection-step-number'),E('h3',title),E('p',desc));steps.append(card)}guide.append(steps);
 if(service.id==='mail'){const callback=E('div',undefined,'connection-service-credential'),url=location.origin+'/api/mail-graph/callback',copy=B('Copiază adresa callback',async()=>{try{await navigator.clipboard.writeText(url);copy.textContent='Adresă copiată'}catch{copy.textContent='Copiază manual adresa afișată'}});callback.append(E('h3','Administrator · Redirect URI'),E('code',url,'connection-callback'),copy);guide.append(callback);}
 const refs=E('div',undefined,'connection-actions');for(const [label,url] of service.links)refs.append(A(label,url));guide.append(E('h3','Linkuri oficiale'),refs);body.append(guide);
 body.append(E('p','Nu trimite chei, parole, PIN, certificate private sau date personale prin chat/email. Folosește numai portalul oficial și formularele securizate ale serviciilor active.','mini'));if(folded){const d=E('details',undefined,'connection-service-extra');d.append(E('summary','Ajutor și linkuri oficiale'),pane);root.replaceChildren(d)}else root.replaceChildren(pane);return ()=>root.replaceChildren();
}
export function vendorConnectionState(response,provider,client){
 if(!response||!Array.isArray(response.connections)||typeof response.encryptionReady!=='boolean')return null;
 const row=response.connections.find(x=>x.client_id===client&&x.provider===provider);return {ready:response.encryptionReady,row:row||null};
}
export function mountVendorWizard(root,{service,client,pilot,api,post,onSaved,onReports}){
 const id=service.id.slice('provider-'.length),provider=activeConnector(id);if(!provider)return ()=>{};
 const {pane,body}=block(provider.name+' · conectare firmă','Alege firma, salvează credențialele și verifică accesul. Verificările sunt numai de citire.');root.replaceChildren(pane);let alive=true,busy=false,current=null,editing=false;const live=()=>alive&&root.isConnected;
 const status=E('div',undefined,'connection-vendor-status'),message=E('p','','mini'),result=E('div',undefined,'institution-result');message.setAttribute('role','status');body.append(status,message,result);
 if(!client){status.append(E('p','Adaugă sau alege firma exactă pentru cheia API.','notice'));return ()=>{alive=false;root.replaceChildren()};}
 body.prepend(E('p',client.name+' · CUI '+client.cui,'pill'));
 if(pilot){status.append(E('p','Conectarea cu date reale necesită cabinetul autorizat. Pentru acest cont sunt disponibile instrucțiunile oficiale.','notice'));return ()=>{alive=false;root.replaceChildren()};}
 const clear=()=>{status.querySelectorAll('input[type="password"],input[type="email"]').forEach(x=>x.value='');};
 function preview(r){result.replaceChildren(E('h3','Previzualizare numai pentru citire'),E('p',r.message||'Date returnate de furnizor.','mini'));if(r.from)result.append(E('p',r.from+' — '+r.to,'mini'));if(!Array.isArray(r.rows)||!r.rows.length){result.append(E('p','Niciun rezultat observat în limita solicitată.'));return;}for(const x of r.rows.slice(0,25)){const card=E('article',undefined,'institution-card');card.append(E('h4',r.kind==='vat'?String(x.name):String(x.reference)),E('p',r.kind==='vat'?String(x.percentage)+'% · '+(x.reverse?'Taxare inversă':'Fără taxare inversă'):[x.day,x.total,x.currency,x.status].join(' · '),'mini'));result.append(card)}if(r.more)result.append(E('p','Există și alte înregistrări. Se afișează maximum 25.','mini'));}
 async function refresh(){const r=await api('/connectors');if(!live())return;current=vendorConnectionState(r,id,client.id);if(!current)throw Error('Starea furnizorului nu a putut fi verificată.');onSaved?.(r.connections);if(!current.row)editing=true;paint();}
 async function action(verb,payload={}){if(busy||!live())return;busy=true;message.textContent='Se verifică…';result.replaceChildren();const inputs=[...status.querySelectorAll('button,input,select')];inputs.forEach(x=>x.disabled=true);try{const r=await post('/connectors/'+verb,{provider:id,client_id:client.id,...payload});if(!live())return;editing=false;clear();await refresh();if(live()){message.textContent=r.message||(verb==='remove'?'Cheia locală a fost eliminată.':'Operațiune finalizată.');if(verb==='preview')preview(r);}}catch(e){if(live()){clear();message.textContent=e.message||'Operațiunea nu a fost confirmată.';message.className='error';try{await refresh()}catch{current=null;paint()}}}finally{busy=false;if(live())status.querySelectorAll('button,input,select').forEach(x=>x.disabled=false);}}
 function paint(){if(!live())return;clear();status.replaceChildren();if(!current){status.append(E('p','Starea conexiunii nu este confirmată.','notice'),B('Reîncarcă starea',()=>void refresh().catch(e=>message.textContent=e.message)));return;}
  if(!current.ready){status.append(E('p','Criptarea credențialelor nu este disponibilă; administratorul Harvest trebuie să finalizeze configurarea. Nu introduce cheia.','notice'));return;}
  const state=current.row?.state,stateText=state==='verified'?'Acces verificat la ultima verificare':state==='failed'?'Verificarea a eșuat':state==='configured'?'Cheie salvată · neverificată':'Cheie absentă';
  status.append(E('span',stateText,'connection-status'),E('p',current.row?.checked_at?'Ultima verificare: '+current.row.checked_at+' UTC':'Nicio verificare salvată.','mini'));
  if(editing){const f=E('form',undefined,'connection-flow-form'),token=input('token','password');token.required=true;token.minLength=10;token.maxLength=2048;token.autocomplete='new-password';let email,vat;
   if(provider.fields==='email-token'){email=input('email','email');email.required=true;email.autocomplete='off';f.append(field('Email cont Oblio',email))}
   f.append(field(provider.id==='oblio'?'Client Secret Oblio':'Cheie API / token',token));
   if(provider.fields==='token-vat'){vat=input('vatPrefix','checkbox');f.append(field('Prefix RO în SmartBill (numai dacă este folosit pentru firmă)',vat))}
   const consent=input('confirm','checkbox');consent.required=true;f.append(field('Confirm mandatul pentru această firmă și folosirea exclusiv pentru citire.',consent));const save=E('button','Salvează criptat','btn');save.type='submit';f.append(save);status.append(f);f.onsubmit=e=>{e.preventDefault();if(!f.reportValidity()||busy)return;const payload={token:token.value,confirm:true,...(email?{email:email.value}:{}),...(vat?{vatPrefix:vat.checked}:{})};void action('config',payload).finally(()=>{payload.token='';token.value='';if(email)email.value=''});};if(current.row)status.append(B('Renunță',()=>{editing=false;paint()}));}
  else if(current.row){if(state==='verified')status.append(B('Previzualizează datele',()=>void action('preview'),'btn'));else status.append(B('Verifică accesul',()=>void action('check'),'btn'));const settings=E('details',undefined,'connection-service-extra');settings.append(E('summary','Verificări și administrarea cheii'));if(state==='verified')settings.append(B('Verifică accesul din nou',()=>void action('check')));settings.append(B('Schimbă cheia',()=>{if(!busy){editing=true;paint()}}),B('Elimină cheia',()=>{if(window.confirm('Elimini cheia salvată pentru această firmă? Revocarea furnizorului se face separat.'))void action('remove')}));status.append(settings);}
  if(id==='fgo'&&onReports)status.append(B('Balanță și solduri FGO',onReports));
 }
 status.append(E('p','Se verifică starea conexiunii…','mini'));void refresh().catch(e=>{if(live()){message.textContent=e.message;paint()}});
 return ()=>{alive=false;clear();root.replaceChildren()};
}
