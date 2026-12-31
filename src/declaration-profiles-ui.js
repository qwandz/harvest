import {mountPlan} from './portfolio-plan-ui.js';
import {mountTaxVector} from './tax-vector-ui.js';
import {prepFlow,prepDisclosure,prepContext} from './fiscal-prep-flow-ui.js';
import {APPLICABILITY,CADENCES,declarationSource} from './declaration-profiles.js';
import {DECLARATION_FORMS} from './declaration-forms.js';
import {accountingDay} from './workflow.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opts=(entries,selected)=>entries.map(([id,title])=>'<option value="'+esc(id)+'"'+(id===selected?' selected':'')+'>'+esc(title)+'</option>').join('');
const field=(name,label,value='',type='text',extra='')=>'<label>'+esc(label)+'<input name="'+esc(name)+'" value="'+esc(value)+'" type="'+type+'" '+extra+'></label>';
const select=(name,label,entries,selected)=>'<label>'+esc(label)+'<select name="'+esc(name)+'">'+opts(entries,selected)+'</select></label>';
const confirm='<label class="flex mini"><input name="confirm" type="checkbox" required>Confirm că am verificat informațiile în sursa oficială și pentru firma selectată.</label>';
const error='<p class="error" data-profile-error role="status"></p>';
const sourceLink=value=>{try{return '<a class="linktext" href="'+esc(declarationSource(value))+'" target="_blank" rel="noopener noreferrer">Sursa confirmată ↗</a>'}catch{return '<span class="pill amber">Sursă indisponibilă</span>'}};
const common=p=>'<div class="work-toolbar">'+select('applicability','Aplicabilitate',Object.entries(APPLICABILITY),p?.applicability||'undetermined')+select('cadence','Perioadă de raportare',Object.entries(CADENCES),p?.cadence||'monthly')+'</div>'+field('source_url','Link public oficial',p?.source_url||'','url','required maxlength="2048"')+field('note','Motiv și referință în documentație',p?.note||'','text','required maxlength="240"');
const hidden=(k,v)=>'<input name="'+k+'" type="hidden" value="'+esc(v)+'">';
function profileCard(p,month){
 const active=!p.archived_at,placeholder={monthly:'AAAA-LL',quarterly:'AAAA-T1',semiannual:'AAAA-S1',annual:'AAAA',ad_hoc:'AAAA-LL / AAAA-T1 / AAAA-S1 / AAAA'}[p.cadence]||'AAAA-LL';
 const update=active?'<form class="wf-profile-form" data-profile-form="update"><h3>Verifică aplicabilitatea</h3>'+hidden('profile',p.id)+hidden('revision',p.revision)+common(p)+confirm+error+'<button class="btn" type="submit">Salvează verificarea</button></form>':'';
 const preview=active&&p.applicability==='required'?'<div class="wf-profile-form"><h3>Pregătește o fișă pentru o perioadă nouă</h3><p class="mini">Verifică în calendar și ghid perioada și termenul exact. Fișele existente nu sunt rescrise.</p><form data-profile-form="preview">'+hidden('profile',p.id)+hidden('revision',p.revision)+field('report_period','Perioadă de raportare ('+placeholder+')','','text','required maxlength="7"')+field('work_month','Luna de lucru',month,'month','required min="2000-01" max="2099-12"')+field('due_date','Termen exact confirmat în sursa oficială','','date','required min="2000-01-01" max="2099-12-31"')+field('note','Explicație / referință termen','','text','required maxlength="240"')+error+'<button class="btn secondary" type="submit">Previzualizează fișa</button></form><div data-profile-preview></div></div>':'';
 const archive=active?'<form class="wf-profile-archive" data-profile-form="archive">'+hidden('profile',p.id)+hidden('revision',p.revision)+'<label class="flex mini"><input type="checkbox" name="confirm" required>Confirm arhivarea definitivă a profilului. Fișele deja create rămân intacte.</label>'+error+'<button class="btn secondary small" type="submit">Arhivează profilul</button></form>':'';
 return '<details class="wf-review-card wf-profile-card"><summary class="wf-review-summary"><div><span class="pill '+(p.archived_at?'gray':p.applicability==='required'?'green':'amber')+'">'+esc(p.archived_at?'Arhivat':APPLICABILITY[p.applicability])+'</span><h3>'+esc(p.form_code+' · '+p.title)+'</h3><p class="mini">'+esc(p.variant)+' · '+esc(CADENCES[p.cadence])+' · '+esc(p.generated_count)+' fișe generate</p></div><span class="wf-summary-action"><span class="wf-summary-show">'+(active?'Deschide profilul':'Vezi profilul')+'</span><span class="wf-summary-hide">Restrânge profilul</span></span></summary><div class="wf-profile-body"><div class="wf-profile-source"><p>'+esc(p.note)+'</p>'+sourceLink(p.source_url)+'<p class="mini">Modificat '+esc(p.updated_at)+'</p></div>'+(p.applicability==='required'?preview+prepDisclosure('Verifică sau actualizează profilul',update):update)+ (archive?prepDisclosure('Arhivarea profilului',archive):'')+'</div></details>';
}
export function declarationProfilesHTML(data,{client,clients,month=accountingDay().slice(0,7),errorMessage=''}){
 const profiles=data?.profiles||[],active=profiles.filter(p=>!p.archived_at),archived=profiles.length-active.length;
 const header='<header class="wf-review-heading"><div><span class="eyebrow">CABINET · PROFIL FISCAL</span><h1>Ce declarații are firma</h1><p>Aplicabilitate și periodicitate verificate pentru fiecare firmă.</p></div></header>';
 const scope='<div class="wf-review-toolbar wf-profile-scope">'+select('client','Firmă',[['','Selectează firma'],...clients.map(c=>[c.id,c.name+' · '+c.cui])],client)+'<div class="wf-review-links"><a class="btn secondary small" href="https://www.anaf.ro/declaratii/" target="_blank" rel="noopener noreferrer">Formulare ANAF ↗</a><a class="btn secondary small" href="https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Calendar/Calendar_obligatii_fiscale_2025.htm" target="_blank" rel="noopener noreferrer">Calendar ANAF ↗</a></div></div>';
 const note='<p class="wf-review-note">Verifică vectorul fiscal, situația firmei și ghidul oficial. Profilul este o evidență internă confirmată: nicio obligație, scadență sau depunere nu este calculată automat.</p>';
 let body='';
 if(client&&data){
  const counts='<div class="wf-review-metrics wf-profile-metrics">'+[[active.length,'Profiluri active'],[active.filter(p=>p.applicability==='required').length,'Marcate aplicabile'],[active.filter(p=>p.applicability==='undetermined').length,'De clarificat'],[archived,'Arhivate']].map(([n,t])=>'<div class="wf-review-metric"><b>'+n+'</b><span>'+t+'</span></div>').join('')+'</div>';
  const create='<details class="wf-review-card wf-profile-card wf-profile-create" '+(!profiles.length?'open':'')+'><summary class="wf-review-summary"><div><h2>Adaugă un profil</h2><p class="mini">Formular, periodicitate și sursa oficială verificată.</p></div><span class="wf-summary-action"><span class="wf-summary-show">Adaugă</span><span class="wf-summary-hide">Restrânge</span></span></summary><div class="wf-profile-body">'+(profiles.length>=30?'<p>Limita este de 30 de profiluri pe firmă, inclusiv arhivate.</p>':'<form class="wf-profile-form" data-profile-form="create">'+select('form_code','Formular',DECLARATION_FORMS.map(f=>[f[0],f[0]+' · '+f[1]]).concat([['CUSTOM','Alt formular (cod manual)']]),'D100')+field('custom','Cod manual numai pentru alt formular','','text','maxlength="20"')+field('title','Denumire (numai pentru alt formular)','','text','maxlength="140"')+field('variant','Variantă / referință','initiala','text','required maxlength="40"')+common(null)+confirm+error+'<button class="btn" type="submit">Adaugă profil</button></form>')+'</div></details>';
  body=counts+'<div data-tax-vector></div>'+prepDisclosure('Surse oficiale și limitele profilului',note)+'<section class="wf-review-list"><header class="wf-review-list-head"><div><h2>Profiluri salvate ('+profiles.length+')</h2><p class="mini">Consultă aplicabilitatea și generează numai fișe confirmate.</p></div></header>'+create+'<div class="wf-review-cards">'+(profiles.map(p=>profileCard(p,month)).join('')||'<p class="wf-review-empty">Niciun profil. Adaugă doar situații verificate.</p>')+'</div></section>';
 }else body=note+'<div class="wf-review-empty" '+(errorMessage?'role="alert"':'role="status"')+'>'+esc(errorMessage|| (client?'Se încarcă profilurile…':'Adaugă sau selectează o firmă din portofoliu.'))+'</div>';
 return '<section class="wf-review" aria-label="Ce declarații are firma">'+header+prepFlow({steps:['Alege firma','Verifică aplicabilitatea','Pregătește o fișă'],current:!data||!client?0:active.some(p=>p.applicability==='required')?2:1,hint:!client?'Selectează firma.':!data?'Se încarcă profilurile firmei.':active.some(p=>p.applicability==='required')?'Deschide un profil aplicabil pentru a pregăti o perioadă nouă.':'Adaugă un profil și confirmă aplicabilitatea din sursa oficială.',context:prepContext(clients,client)})+scope+'<div data-portfolio-plan></div>'+body+'</section>';
}
export function mountDeclarationProfiles(el,{api,clients,notify=()=>{},initialClient='',onOpen=()=>{}}){
 if(!el)return ()=>{};let client=clients.some(c=>c.id===initialClient)?initialClient:'',data=null,errorMessage='',disposed=false,epoch=0;
 const render=()=>{
  if(disposed||!el.isConnected)return;
  el.innerHTML=declarationProfilesHTML(data,{client,clients,errorMessage});
  mountPlan(el.querySelector('[data-portfolio-plan]'),api);
  const slot=el.querySelector('[data-tax-vector]'),c=clients.find(x=>x.id===client);
  if(slot&&c)mountTaxVector(slot,c,api);
 };
 async function load(){const e=++epoch;data=null;errorMessage='';render();if(!client)return;try{const d=await api('/declaration-profiles?'+new URLSearchParams({client}));if(!disposed&&e===epoch){data=d;render()}}catch(x){if(!disposed&&e===epoch){notify(x.message);errorMessage='Profilurile nu au putut fi încărcate. Schimbă firma sau redeschide modulul.';render()}}}
 const change=e=>{if(e.target.name==='client'){client=e.target.value;load()}};
 const submit=async e=>{
  const f=e.target.closest('[data-profile-form]');if(!f||disposed)return;e.preventDefault();const action=f.dataset.profileForm,scope=client,v=Object.fromEntries(new FormData(f));let payload={...v,client:scope};if(action==='create'){payload.form_code=v.form_code==='CUSTOM'?v.custom:v.form_code;delete payload.custom;}
  if(action!=='preview')payload.confirm=v.confirm==='on';
  const controls=[...f.elements].filter(x=>!x.disabled);controls.forEach(x=>x.disabled=true);const out=f.querySelector('[data-profile-error]');if(out)out.textContent='';
  try{const r=await api('/declaration-profiles/'+action,{method:'POST',body:JSON.stringify(payload)});if(disposed||!f.isConnected||scope!==client)return;
   if(action==='preview'){
    const target=f.parentElement.querySelector('[data-profile-preview]'),d=r.draft;
    target.innerHTML='<div class="notice"><b>'+esc(d.form_code+' · '+d.report_period)+'</b><p>Luna '+esc(d.work_month)+' · Termen '+esc(d.due_date)+' · '+esc(d.note)+'</p>'+sourceLink(d.source_url)+(r.existing?'<p>Există deja o fișă pentru această perioadă și variantă. Nu va fi modificată.</p><button type="button" class="btn secondary" data-profile-open>Deschide fișa existentă</button>':'<form class="section" data-profile-form="generate">'+['profile','revision','report_period','work_month','due_date','note'].map(k=>hidden(k,payload[k])).join('')+confirm+error+'<button class="btn" type="submit">Creează fișa confirmată</button></form>')+'</div>';
    const open=target.querySelector('[data-profile-open]');if(open)open.onclick=()=>onOpen(scope,r.existing.work_month,r.existing.id);
   }else if(action==='generate'){notify(r.created?'Fișă creată pentru verificare.':'Fișa exista deja; nu a fost schimbată.');await onOpen(scope,r.existing?.work_month||payload.work_month,r.id);}
   else{notify('Profil actualizat.');await load()}
  }catch(x){if(f.isConnected&&out)out.textContent=x.message;else if(!disposed)notify(x.message)}finally{if(f.isConnected)controls.forEach(x=>x.disabled=false)}
 };
 el.addEventListener('change',change);el.addEventListener('submit',submit);load();return ()=>{disposed=true;epoch++;el.removeEventListener('change',change);el.removeEventListener('submit',submit)};
}
