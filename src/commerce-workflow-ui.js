// Presentation-only orchestration for accounting workspaces. The mounted
// modules remain the sole owners of forms, validation, revisions and requests.
// We move existing DOM nodes, never copy or recreate form controls.
const copy = {
  'asset-lifecycle':['Alege firma și bunul','Consemnează schimbarea de stare și valorile cunoscute.','Consultă fișele și corectează ultima observație dacă este necesar.'],
  'asset-inventory':['Alege firma','Numără bunurile active și notează locul/starea observată.','Verifică rezultatele și istoricul inventarului.'],
  'fx-close-evidence':['Alege firma','Introdu pozițiile în valută, cursul, multiplicatorul și sursa declarată.','Verifică diferențele aritmetice și istoricul fișelor.'],
  'asset-custody':['Alege firma și bunul','Consemnează locul și responsabilitatea înainte și după predare.','Consultă predările salvate și corecțiile.'],
  'vehicle-fuel':['Alege firma și vehiculul','Consemnează kilometrajul și consumul cunoscut.','Consultă diferențele și istoricul observațiilor.'],
  'asset-depreciation':['Alege firma și bunul','Introdu valorile declarate și previzualizează proiecția.','Consultă versiunile și descarcă planul salvat.'],
  'stock-counts':['Alege firma','Deschide o fișă existentă sau selectează gestiunea și produsele.','Salvează numărătoarea, apoi verifică diferențele și închide fișa.'],
  'stock-replenishment':['Alege firma','Selectează produsele sub prag și confirmă cantitățile planificate.','Consultă și descarcă planul intern salvat.'],
  'stock-lots':['Alege firma','Adaugă observația de lot, gestiune și data cunoscută.','Consultă fișele declarate și istoricul.'],
  'stock-landed-cost':['Alege firma','Introdu suma, baza și liniile eligibile pentru repartizare.','Verifică distribuția și versiunile păstrate.'],
  'stock-recipes':['Alege firma','Deschide o rețetă sau creează una din articolele existente.','Simulează necesarul și consultă istoricul rețetei.'],
  'production-variance-evidence':['Alege firma','Alege rețeta și loturile; introdu cantități observate independent.','Verifică diferențele și consemnează decizia privată.'],
  'product-contribution-evidence':['Alege firma','Alege articolul, perioada și poziția eligibilă de factură; declară costul direct.','Verifică diferența și consemnează revizuirea.'],
  'supplier-quotes':['Alege firma','Adaugă sau compară oferte pentru același articol, cantitate și monedă.','Consultă referințele și angajamentele rezultate.'],
  'purchase-commitments':['Alege firma','Selectează o ofertă sau creează un angajament de cumpărare declarat.','Verifică termenul și progresul angajamentului.'],
  'purchase-receipts':['Alege firma','Deschide angajamentul și consemnează cantitățile recepționate.','Verifică diferențele și istoricul.'],
  'procurement-match':['Alege firma','Deschide angajamentul și selectează o linie de factură verificată.','Consultă diferențele și dovezile asociate.'],
  'customer-orders':['Alege firma','Deschide sau adaugă o comandă de lucru; consemnează progresul declarat.','Consultă starea, cantitățile rămase și istoricul.'],
  'partner-price-lists':['Alege firma','Adaugă un preț și valabilitatea; simulează cantitatea și reducerea.','Consultă rezultatul și listele păstrate.'],
  'commercial-occurrence-reviews':['Alege firma','Alege contractul și consemnează apariția ori revizuirea.','Consultă deciziile și istoricul.'],
  'commercial-meter-worksheets':['Alege firma','Alege contorul, indicii și referințele independente.','Verifică simularea și fișele declarate.'],
  'sales-delivery-match':['Alege firma','Alege comanda, perioada, predările și liniile de factură.','Verifică asocierea și consemnează decizia privată.'],
  'sales-pickpack':['Alege firma','Alege comanda și declară cantitățile observate la pregătire.','Consultă diferențele și istoricul.'],
  'sales-rma':['Alege firma','Alege comanda și evenimentul eligibil de predare; consemnează returul observat.','Verifică observația și istoricul.'],
  'courier-settlements':['Alege firma','Încarcă borderoul CSV și verifică previzualizarea.','Salvează exact conținutul confirmat și consultă decontul.'],
  'marketplace-settlements':['Alege firma','Încarcă decontul CSV și verifică previzualizarea.','Salvează exact conținutul confirmat și consultă decontul.'],
  'settlement-bank-compare':['Alege firma','Alege un decont și pozițiile bancare observate.','Verifică diferențele fără a aloca plăți.'],
  'settlement-exception-review':['Alege firma','Deschide un decont și citește comparația disponibilă.','Consemnează decizia privată și consultă istoricul.'],
  'retail-tender-review':['Alege firma și ziua raportului Z','Alege raportul și completează valorile din dovezi independente.','Verifică diferențele și consemnează decizia privată.'],
};
const stages = ['Alege contextul','Lucrează','Verifică și consultă'];
const esc = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const commerceWorkflowRoutes=Object.freeze(Object.keys(copy));
export function commerceWorkflowHTML(route,phase=1,hint=''){
 const data=copy[route];if(!data)return '';
 phase=[1,2,3].includes(phase)?phase:1;
 return '<div class="commerce-workflow-guide" aria-label="Pașii de lucru"><div class="commerce-workflow-label"><span class="eyebrow">FLUX DE LUCRU</span><p role="status">'+esc(hint||data[phase-1])+'</p></div><ol class="commerce-workflow-steps">'+stages.map((label,i)=>'<li'+(phase===i+1?' aria-current="step"':'')+(i+1<phase?' data-completed="true"':'')+'><span class="commerce-workflow-number">'+(i+1)+'</span><span>'+esc(label)+'</span></li>').join('')+'</ol></div>';
}
const ownPanel=(root,node)=>{
 if(!node)return null;
 const panel=node.closest?.('section.panel');
 return panel&&root.contains(panel)?panel:null;
};
const findPanel=(root,selector)=>selector?ownPanel(root,root.querySelector(selector)):null;
const panelName=node=>node.querySelector('.panelhead h2,.panelhead h3,h2')?.textContent?.trim()||'Mai multe informații';
/**
 * A module supplies its real current stage and exact selectors for the active
 * work and context. Only when an editor/review is explicitly open, bring it
 * near the context and fold selected supporting lists. Native details keeps
 * every existing control reachable and the exact DOM node/form state intact.
 */
export function presentCommerceWorkflow(root,route,{phase=1,hint='',context='',focus=[],fold=[],primary=''}={}){
 if(!copy[route]||!root?.ownerDocument?.createElement||!root.querySelector||!root.querySelectorAll)return;
 const ctx=findPanel(root,context)||root.querySelector('section.panel');
 if(!ctx||!root.contains(ctx))return;
 const doc=root.ownerDocument;
 const holder=doc.createElement('div');holder.innerHTML=commerceWorkflowHTML(route,phase,hint);
 const guide=holder.firstElementChild;
 ctx.before(guide);ctx.classList.add('commerce-workflow-context');
 const selected=(Array.isArray(focus)?focus:[focus]).map(s=>findPanel(root,s)).filter(Boolean);
 const active=[...new Set(selected)].filter(p=>p!==ctx);
 // Sort as they appear to preserve the dependency order within the workflow
 // (source/preview first, explicit confirmation second).
 active.sort((a,b)=>a.compareDocumentPosition(b)&4?-1:1);
 let cursor=ctx;
 for(const panel of active){
  panel.classList.add('commerce-workflow-current');
  if(panel.parentNode===ctx.parentNode){cursor.after(panel);cursor=panel;}
 }
 if(active.length){
  const supporting=[...new Set(fold.flatMap(s=>[...root.querySelectorAll(s)].map(n=>ownPanel(root,n))).filter(Boolean))];
  for(const panel of supporting){
   if(panel===ctx||active.includes(panel)||panel.closest('details.commerce-workflow-support')||panel.parentNode!==ctx.parentNode)continue;
   const details=doc.createElement('details');details.className='commerce-workflow-support';
   const summary=doc.createElement('summary');summary.textContent=panelName(panel);
   const sub=doc.createElement('span');sub.textContent=' Vezi detaliile';sub.className='commerce-workflow-support-label';
   summary.append(sub);details.append(summary);panel.before(details);details.append(panel);
  }
 }
 if(primary){const action=root.querySelector(primary);if(action&&!action.disabled)action.classList.add('commerce-workflow-primary');}
}
