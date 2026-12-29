import {ALL_PLANS,FREE_PLAN,PLAN_IDS,planById,validPlanId,includesPlanFeature,LAUNCH_OFFER,launchOfferActive,offerPriceBani,priceInLei} from './plans.js';
import {FEATURE_MINIMUM_PLAN} from './plan-feature-map.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const check='<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m3 8 3 3 7-7"/></svg>';
const arrow='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
const planHref=id=>id==='free'?'#inscriere':'#inscriere&plan='+id;
const checkList=items=>'<ul class="plan-highlights">'+items.map(x=>'<li>'+check+'<span>'+esc(x)+'</span></li>').join('')+'</ul>';
const offerHeadline='Oferta de lansare · Ianuarie 2027';
const offerDetails='Primele 10 cabinete care activează un abonament plătit (Start, Cabinet sau Pro) beneficiază de 90% reducere în primele 3 luni, cumulat pe toate planurile. Până la 31 ianuarie 2027, în limita locurilor.';
const offerTerms='Din luna a 4-a se aplică prețul lunar standard. Contul Gratuit rămâne gratuit. Înscrierea nu rezervă oferta și nu activează plata.';
export function offerBanner(day){
 if(!launchOfferActive(day))return '';
 return '<a href="#preturi" class="launch-offer-banner"><span class="launch-offer-mark">−'+LAUNCH_OFFER.discountPercent+'%</span><span><b>'+offerHeadline+'</b><small>Primele 10 cabinete plătitoare · primele 3 luni la 10% din preț</small><small>Toate planurile plătite · până la 31 ianuarie</small></span><span class="launch-offer-arrow">'+arrow+'</span></a>';
}
export function planPriceHTML(plan,day){
 if(plan.id==='free')return '<div class="market-price plan-price">0 <span>lei / lună</span></div><span class="plan-price-caption">Fără card · fără abonament automat</span>';
 if(!launchOfferActive(day))return '<div class="market-price plan-price">'+plan.price+' <span>lei / lună</span></div><span class="plan-price-caption">Preț de lansare propus</span>';
 return '<div class="plan-old"><s>'+plan.price+' lei/lună</s><span>−90%</span></div><div class="market-price plan-price">'+priceInLei(offerPriceBani(plan))+' <span>lei / lună</span></div><span class="plan-price-caption">Primele 3 luni, apoi '+plan.price+' lei/lună</span>';
}
export function planChoiceHTML(selected='free',{name='requested_plan',day}={}){
 if(!validPlanId(selected))selected='free';
 const active=launchOfferActive(day);
 const price=p=>p.id==='free'?'<strong>0 lei</strong><small>mereu gratuit</small>':active?'<s aria-label="Preț standard '+p.price+' lei pe lună">'+p.price+' lei/lună</s><strong>'+priceInLei(offerPriceBani(p))+' lei<span>/lună</span></strong><small>primele 3 luni</small>':'<strong>'+p.price+' lei<span>/lună</span></strong>';
 return '<fieldset class="signup-plan-choice"><legend>Alege planul potrivit</legend><p>Începi cu un cont gratuit, fără card. Poți alege un plan plătit pentru mai târziu.</p>'+(active?'<aside class="signup-january-offer"><div><span class="signup-offer-badge">−90%</span><b>'+offerHeadline+'</b></div><p>'+offerDetails+'</p><p>'+offerTerms+'</p></aside>':'')+'<div class="signup-plan-options">'+ALL_PLANS.map(p=>'<label class="signup-plan-option'+(p.id==='free'?' free-option':'')+'"><input type="radio" name="'+name+'" value="'+p.id+'"'+(selected===p.id?' checked':'')+' required><span><strong>'+esc(p.name)+'</strong><small>'+p.clients+' firme'+(p.id==='free'?' · 100 documente':' · plan propus')+'</small>'+(active&&p.id!=='free'?'<span class="signup-offer-pill">−90%</span>':'')+'</span><span class="signup-plan-cost">'+price(p)+'</span></label>').join('')+'</div><p class="signup-plan-context" data-plan-context aria-live="polite"></p></fieldset>';
}
export function planContextText(id,day){
 const p=planById(id);if(p.id==='free')return 'Plan activ: Gratuit. Fără plată sau termen de probă automat.';
 return 'Plan activ: Gratuit. Preferință aleasă: '+p.name+'. '+(launchOfferActive(day)?'Cu oferta: '+priceInLei(offerPriceBani(p))+' lei/lună în primele 3 luni, apoi '+p.price+' lei/lună. Oferta se confirmă la activarea plății, în limita primelor 10 cabinete. ':'')+'Fără rezervare garantată sau plată acum.';
}
export function planCardsHTML(day){
 return '<div class="market-price-grid plan-price-grid">'+ALL_PLANS.map(p=>'<article class="market-price-card plan-card plan-card--'+p.id+(p.id==='cabinet'?' featured-price':'')+'"><div class="plan-card-top"><span class="plan-card-tag">'+esc(p.tag)+'</span>'+(p.id==='cabinet'?'<span class="plan-recommended">RECOMANDAT</span>':'')+'</div><h3>'+esc(p.name)+'</h3><p>'+esc(p.description)+'</p>'+planPriceHTML(p,day)+'<div class="plan-client-limit">'+p.clients+' <span>firme / cabinet</span></div>'+checkList(p.highlights)+'<a class="market-button '+(p.id==='free'||p.id==='cabinet'?'market-primary':'market-secondary')+'" href="'+planHref(p.id)+'">'+(p.id==='free'?'Creează cont gratuit':'Aleg '+esc(p.name)+' · gratuit')+arrow+'</a></article>').join('')+'</div>';
}
export function comparisonHTML(groups){
 const cols=ALL_PLANS.map(p=>'<th scope="col">'+esc(p.name)+'</th>').join('');
 const rows=g=>g[3].map(c=>{const min=FEATURE_MINIMUM_PLAN[c[1]];if(!validPlanId(min))throw Error('Funcție fără plan: '+c[1]);return '<tr><th scope="row">'+esc(c[1])+'</th>'+ALL_PLANS.map(p=>'<td>'+(includesPlanFeature(p.id,min)?'<span class="plan-yes" aria-label="Inclus în pachet">'+check+'</span>':'<span class="plan-no" aria-label="Nu este în acest pachet">—</span>')+'</td>').join('')+'</tr>'}).join('');
 return '<section class="plan-comparison market-section"><div class="market-section-head"><span class="market-kicker">COMPARĂ PLANURILE</span><h2>Tot ce include fiecare pachet.</h2><p>Funcțiile sunt grupate după pachetul comercial minim propus. Pachetele superioare includ și funcțiile celor anterioare. Accesul gratuit de lansare la instrumentele locale rămâne neschimbat până la activarea abonamentelor.</p></div><div class="plan-group-tabs" aria-label="Categorii funcții">'+groups.map((g,i)=>'<button type="button" data-plan-tab="'+i+'" aria-pressed="'+(i===0?'true':'false')+'">'+esc(g[1])+'</button>').join('')+'</div>'+groups.map((g,i)=>'<div class="plan-table-wrap" data-plan-panel="'+i+'"'+(i?' hidden':'')+'><h3>'+esc(g[1])+' <span>'+g[3].length+' funcții</span></h3><div class="plan-table-scroll" tabindex="0" aria-label="Comparație '+esc(g[1])+'"><table><thead><tr><th scope="col">Funcționalitate</th>'+cols+'</tr></thead><tbody>'+rows(g)+'</tbody></table></div></div>').join('')+'<p class="plan-pricing-foot">Conexiunile cu autorități și programe contabile necesită autorizare și verificare individuală. Funcțiile fiscale de pregătire nu reprezintă depunere, certificare sau postare contabilă oficială.</p></section>';
}
export function pricingHTML(groups,day){
 const active=launchOfferActive(day);
 return '<section class="plans-launch market-section"><div class="market-section-head"><span class="market-kicker">PLANURI ȘI PREȚURI</span><h1 tabindex="-1">Începe azi. Crește atunci când ai nevoie.</h1><p>Un cont gratuit, fără card. Mai multă capacitate, integrare și instrumente avansate în pachetele comerciale de lansare.</p></div>'+(active?'<div class="plan-offer-wide"><span class="launch-offer-mark">−90%</span><div><h3>Oferta de lansare, Ianuarie 2027</h3><p>'+offerDetails+'</p><p>'+offerTerms+'</p></div></div>':'')+planCardsHTML(day)+'<p class="plan-pricing-foot">Gratuit este disponibil acum, în limita locurilor de lansare. Prețurile comerciale și capacitățile sunt propuse pentru activare ulterioară; confirmăm TVA și condițiile înainte de plată. Înscrierea nu rezervă un loc la ofertă, nu cere card și nu activează abonament.</p></section>'+comparisonHTML(groups);
}
export function enhancePricing(root){
 const tabs=[...root.querySelectorAll('[data-plan-tab]')],panels=[...root.querySelectorAll('[data-plan-panel]')];
 for(const b of tabs)b.addEventListener('click',()=>{for(const t of tabs)t.setAttribute('aria-pressed',String(t===b));for(const p of panels)p.hidden=p.dataset.planPanel!==b.dataset.planTab;});
}
export function mountPlanChoice(root,day){
 const fields=[...root.querySelectorAll('input[name="requested_plan"]')],out=root.querySelector('[data-plan-context]');
 const update=()=>{const selection=fields.find(f=>f.checked)?.value||'free';if(out)out.textContent=planContextText(selection,day);const selected=root.querySelector('[data-signup-review-plan]');if(selected)selected.textContent=planById(selection).name;};
 for(const f of fields)f.addEventListener('change',update);update();
}
