import {GRANT_CHECKS,GRANT_CHECK_STATUS,GRANT_FEEDBACK_CATEGORIES,grantOfficialUrl} from './grant-reviews.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(entries,selected)=>entries.map(([k,v])=>'<option value="'+esc(k)+'" '+(k===selected?'selected':'')+'>'+esc(v)+'</option>').join('');
const field=(name,label,value,type='text',extra='')=>'<label>'+esc(label)+'<input name="'+esc(name)+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
const hidden=(key,value)=>'<input type="hidden" name="'+esc(key)+'" value="'+esc(value)+'">';
const confirmation='<label class="flex mini"><input type="checkbox" name="confirm" required>Confirm că am verificat datele introduse și că fișa rămâne privată.</label>';
const error='<p class="mini" data-grant-error role="status"></p>';
const link=url=>{try{return '<a class="linktext" href="'+esc(grantOfficialUrl(url))+'" target="_blank" rel="noopener noreferrer">Deschide apelul oficial ↗</a>'}catch{return '<p class="mini">Link nevalid; verifică sursa oficială separat.</p>'}};
const preferences={helpful:'Utilă',not_relevant:'Mai puțin relevantă',neutral:'Fără preferință'};
// Stable order, based only on explicit cabinet feedback rather than a model or client data.
export function preferredGrantCategories(categories,feedback={}){
 const order=x=>x.id==='all'?-2:feedback[x.id]==='helpful'?-1:feedback[x.id]==='not_relevant'?1:0;
 return [...categories].sort((a,b)=>order(a)-order(b));
}
function card(r){
 const checks=r.checklist,active=!r.archived_at&&!!checks;
 const verified=checks?Object.values(checks).filter(c=>c.status==='verified').length:0;
 const flagged=checks?Object.values(checks).filter(c=>c.status==='does_not_meet').length:0;
 const entries=Object.entries(GRANT_CHECKS).map(([key,label])=>{
  const x=checks?.[key]||{status:'unknown',evidence:''};
  return '<details class="workflow-detail-disclosure"><summary>'+esc(label)+' · '+esc(GRANT_CHECK_STATUS[x.status]||'De verificat')+'</summary><fieldset><legend>'+esc(label)+'</legend><div class="work-toolbar"><label>Stare<select name="status_'+key+'" '+(!active?'disabled':'')+'>'+options(Object.entries(GRANT_CHECK_STATUS),x.status)+'</select></label>'+field('note_'+key,'Referință în ghid / motiv',x.evidence,'text','maxlength="500" '+(!active?'disabled':''))+'</div></fieldset></details>';
 }).join('');
 const base=hidden('client',r.client_id)+hidden('review',r.id)+hidden('revision',r.revision);
 return '<details class="panel workflow-inner-disclosure grant-review-card" data-grant-client="'+esc(r.client_id)+'"><summary><span class="grant-review-heading"><span class="eyebrow">'+esc(r.client_name)+'</span><strong>'+esc(r.title)+'</strong></span><span class="grant-review-summary-meta"><span class="pill '+(r.archived_at?'gray':flagged?'amber':'')+'">'+(r.archived_at?'Arhivată':flagged?flagged+' probleme de verificat':'În analiză')+'</span><span class="mini">'+verified+'/'+Object.keys(GRANT_CHECKS).length+' puncte marcate ca verificate</span><span class="grant-review-open">Deschide dosarul</span></span></summary><div class="section"><p class="mini">Titlul și sursa sunt salvate manual. Verificările se bazează pe dovezile contabilului; nici toate punctele marcate nu stabilesc eligibilitatea sau acceptarea finanțării.</p>' +link(r.source_url)+(checks?'<p><button class="btn" data-act="grant-studio-open:'+esc(r.id)+'">'+(active?'Deschide studioul de pregătire':'Consultă studioul arhivat')+' →</button> '+(active?'<button class="btn secondary" data-act="grant-match-review:'+esc(r.id)+'">Verifică potrivirea pe firmă →</button>':'')+'</p>':'')+(checks?'':'<p class="notice">Fișă incompletă sau deteriorată; editarea este blocată.</p>')+'<form data-grant-form="review" class="section">'+base+field('deadline','Dată limită confirmată în ghid (opțional)',r.deadline,'date','min="2000-01-01" max="2099-12-31" '+(!active?'disabled':''))+entries+(active?confirmation+error+'<button type="submit" class="btn">Salvează verificările</button>':'')+'</form>'+(active?'<form data-grant-form="archive" class="section">'+base+'<label class="flex mini"><input type="checkbox" name="confirm" required>Confirm arhivarea; fișa va rămâne doar pentru consultare.</label>'+error+'<button type="submit" class="btn secondary">Arhivează fișa</button></form>':'')+'</div></details>';
}
// Shared, actionable empty state. Pass only a confirmed client count after
// the caller has successfully loaded an empty dossier response.
export function grantEmptyStateHTML(clientCount){
 const noClients=clientCount===0;
 return '<div class="grant-empty-state"><span class="eyebrow">PRIMUL PAS</span><h3>'+(noClients?'Adaugă prima firmă':'Alege primul apel oficial')+'</h3><p>'+(noClients?'Pentru o analiză pe firmă, adaugă mai întâi firma în portofoliu. Poți consulta apelurile publice și fără o firmă.':'Nu ai încă dosare salvate. Descoperă apeluri din surse oficiale, alege unul relevant și salvează-l în dosarul firmei pentru verificare.')+'</p><div class="grant-portfolio-actions">'+(noClients?'<button type="button" class="btn" data-act="client-add">Adaugă prima firmă</button><button type="button" class="btn secondary" data-act="grant-mode:discover">Descoperă apeluri</button>':'<button type="button" class="btn" data-act="grant-mode:discover">Descoperă apeluri</button>')+'</div><p class="mini">Verifică ghidul înainte de aplicare. Fără eligibilitate garantată sau depunere automată.</p></div>';
}
export function grantReviewsHTML(state,clients=[],{openCreate=false}={}){
 if(!state)return '<section class="panel section"><h2>Dosarele de finanțare</h2><p class="mini" role="status">Dosarele nu au fost încă încărcate. Reîncarcă secțiunea.</p></section>';
 if(!Array.isArray(state.reviews))return '<section class="panel section"><h2>Dosarele de finanțare</h2><p role="alert">Dosarele sunt indisponibile; reîncarcă secțiunea.</p></section>';
 const reviews=state.reviews,feedback=state.feedback||{};
 const clientOptions=clients.map(c=>[String(c.id),c.name||c.id]);const ordered=preferredGrantCategories(Object.entries(GRANT_FEEDBACK_CATEGORIES).map(([id,title])=>({id,title})),feedback);
 return '<section class="'+(reviews.length?'grant-reviews-work':'grant-prep-empty')+'" id="grant-reviews">'+(!reviews.length?grantEmptyStateHTML(clientOptions.length):'<div class="grant-review-intro"><span class="eyebrow">EVIDENȚĂ PRIVATĂ · DOSARELE CABINETULUI</span><h2>Pregătește analiza pe firmă</h2><p>Urmărește condițiile, documentele și dovezile fiecărui apel. Nu trimitem date despre firme către sursele de finanțare și nu depunem cereri automat.</p></div>'+'<details class="grant-compact-disclosure grant-review-guide"><summary>Ghidul verificării · opțional</summary><div class="section"><ol class="mini"><li>Deschide pagina oficială și ghidul complet.</li><li>Verifică toate criteriile aplicabile; notează capitolul sau documentul în fișă.</li><li>Confirmă bugetul, contribuția proprie, termenele și documentele cu firma.</li><li>Folosește portalul oficial pentru depunere și păstrează dovada separat.</li></ol><p class="mini">Ghidul apelului decide cerințele exacte. Lista de mai jos nu înlocuiește documentația.</p></div></details>')+(clientOptions.length&&reviews.length<200?'<details class="panel workflow-inner-disclosure" '+(openCreate?'open':'')+'><summary>Adaugă manual un apel oficial în dosarul unei firme</summary><form data-grant-form="create" id="grant-review-create" class="section"><div class="work-toolbar"><label>Firma<select name="client" required>'+options([['','Alege firma'],...clientOptions],'')+'</select></label>'+field('title','Titlul oficial al apelului','','text','required maxlength="240"')+'</div>'+field('source_url','Link public oficial (fără credențiale)','','url','required maxlength="2048"')+field('deadline','Dată limită confirmată în ghid (opțional)','','date','min="2000-01-01" max="2099-12-31"')+confirmation+error+'<button type="submit" class="btn">Adaugă fișa privată</button></form></details>':(reviews.length||clientOptions.length?'<p class="mini">'+(!clientOptions.length?'Adaugă întâi o firmă în portofoliu.':'Limita cabinetului este de 200 de fișe.')+'</p>':''))+(reviews.length?'<div class="grant-reviews-list"><div class="grant-results-heading"><div><span class="eyebrow">FIȘE PRIVATE</span><h3>Fișe salvate ('+reviews.length+')</h3></div><label class="grant-filter-field">Filtrează după firmă<select data-grant-client-filter>'+options([['','Toate firmele'],...clientOptions],'')+'</select></label></div><p class="mini" data-grant-visible aria-live="polite"></p>'+reviews.map(card).join('')+'</div>':'')+'</section>'+(reviews.length?'<details class="grant-compact-disclosure grant-review-preferences"><summary>Preferințe de căutare · opțional</summary><div class="section"><h2>Harvest AI · preferințe de căutare</h2><p>Spune-ne ce categorii sunt utile cabinetului. Harvest le va afișa primele la căutare. Preferința este explicabilă, revocabilă și privată; nu este un verdict de eligibilitate și nu antrenează un model extern.</p><p class="mini">Priorități confirmate: '+esc(ordered.filter(c=>feedback[c.id]==='helpful').map(c=>c.title).join(', ')||'Nicio categorie')+'. Toate categoriile rămân accesibile.</p><form data-grant-form="feedback" class="section"><div class="work-toolbar"><label>Categorie<select name="category" required>'+ordered.map(c=>'<option value="'+esc(c.id)+'" data-current="'+esc(feedback[c.id]||'neutral')+'">'+esc(c.title)+'</option>').join('')+'</select></label><label>Preferință<select name="preference">'+options(Object.entries(preferences),feedback[ordered[0]?.id]||'neutral')+'</select></label></div><p class="mini" data-grant-preference></p><label class="flex mini"><input type="checkbox" name="confirm" required>Confirm actualizarea preferinței cabinetului.</label>'+error+'<button type="submit" class="btn secondary">Salvează preferința</button></form></div></details>':'');
}
export function bindGrantReviewForms({root=document,api,reload,onError=()=>{}}){
 const create=root.querySelector('#grant-review-create');
 const filter=root.querySelector('[data-grant-client-filter]'),visible=root.querySelector('[data-grant-visible]');
 if(filter){const show=()=>{let n=0;for(const card of root.querySelectorAll('[data-grant-client]')){card.hidden=!!filter.value&&card.dataset.grantClient!==filter.value;if(!card.hidden)n++;}if(visible)visible.textContent=n+' fișe afișate';};filter.onchange=show;show();}
 for(const b of root.querySelectorAll('[data-grant-add]'))b.onclick=()=>{
  if(!create){onError('Adaugă o firmă sau verifică limita dosarelor.');return}
  const parent=create.closest('details');if(parent)parent.open=true;
  create.elements.title.value=(b.dataset.grantTitle||'').slice(0,240);create.elements.source_url.value=b.dataset.grantUrl||'';
  // Never autofill an unverified deadline.
  create.elements.deadline.value='';create.elements.confirm.checked=false;create.scrollIntoView({behavior:'auto',block:'start'});create.elements.client.focus();
 };
 for(const f of root.querySelectorAll('[data-grant-form]')){
  const action=f.dataset.grantForm;
  if(action==='feedback'){const cat=f.elements.category,pref=f.elements.preference,info=f.querySelector('[data-grant-preference]');const show=()=>{pref.value=cat.selectedOptions[0]?.dataset.current||'neutral';if(info)info.textContent='Preferința actuală: '+preferences[pref.value];f.elements.confirm.checked=false};cat.onchange=show;show();}
  f.onsubmit=async e=>{
   e.preventDefault();const v=Object.fromEntries(new FormData(f));let payload={...v,confirm:v.confirm==='on'};
   if(action==='review'){payload={client:v.client,review:v.review,revision:v.revision,deadline:v.deadline,confirm:v.confirm==='on',checklist:Object.fromEntries(Object.keys(GRANT_CHECKS).map(k=>[k,{status:v['status_'+k],evidence:v['note_'+k]}]))};}
   const controls=Array.from(f.elements).filter(x=>!x.disabled);controls.forEach(x=>x.disabled=true);
   const err=f.querySelector('[data-grant-error]');if(err)err.textContent='';
   try{await api('/grant-reviews/'+action,{method:'POST',body:JSON.stringify(payload)});await reload();}
   catch(x){if(err&&f.isConnected)err.textContent=x.message;else onError(x.message)}
   finally{if(f.isConnected)controls.forEach(x=>x.disabled=false)}
  };
 }
}
