// Shared, presentation-only step guidance for cabinet practice workflows.
// The individual modules retain their own state, forms, validations and API calls.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function practiceFlowGuide({step=1,steps=['Alege contextul','Lucrează în fișă','Consultă istoricul'],next='',scope='' }={}){
 const n=Math.max(1,Math.min(3,Number(step)||1));
 return '<section class="practice-flow-guide" aria-label="Pașii de lucru"><ol class="practice-flow-steps">'+steps.map((s,i)=>'<li'+(n===i+1?' aria-current="step"':'')+(i+1<n?' data-completed="true"':'')+'><span aria-hidden="true">'+(i+1<n?'✓':i+1)+'</span><strong>'+esc(s)+'</strong></li>').join('')+'</ol><div class="practice-flow-next"><div><span class="practice-flow-kicker">PASUL URMĂTOR</span><p>'+esc(next)+'</p></div>'+(scope?'<span class="practice-flow-context">'+esc(scope)+'</span>':'')+'</div></section>';
}
export function practiceDetail(label,html,cls=''){return '<details class="practice-flow-detail '+esc(cls)+'"><summary>'+esc(label)+'</summary><div class="practice-flow-detail-content">'+html+'</div></details>';}
export function practiceBoundary(short,full){return '<div class="practice-flow-boundary"><p class="mini">'+esc(short)+'</p>'+practiceDetail('Ce implică această evidență','<p class="mini">'+esc(full)+'</p>')+'</div>';}
export const practiceScope=(clients,id,period='')=>[clients.find(c=>c.id===id)?.name,period].filter(Boolean).join(' · ');
export function practicePrimary(html){return html.replace('class="btn secondary small"','class="btn practice-flow-primary"');}

/**
 * Put the actively edited form (or opened history) first. Saved registers
 * remain accessible as native disclosures, retaining their controls/events.
 * Selectors are authored per module, never from record data.
 */
export function focusPracticePanels(root,{active='',secondary=[],rowForms=[],preferred='',scroll=false}={}){
 if(!root?.querySelector||!root.ownerDocument)return;
 const doc=root.ownerDocument;
 const panelOf=el=>el?.closest?.('section.panel')??null;
 const focus=active?panelOf(root.querySelector(active)):null;
 const list=[...new Set(secondary.map(sel=>panelOf(root.querySelector(sel))).filter(p=>p&&p!==focus))];
 if(focus){
  focus.classList.add('practice-flow-current');
  const first=list.find(p=>p.parentNode===focus.parentNode);
  if(first)first.before(focus);
  for(const p of list){
   const title=p.querySelector('.panelhead h2,.panelhead h3,h3,h2')?.textContent?.trim()||'Înregistrări existente';
   const detail=doc.createElement('details');detail.className='practice-flow-register';
   const summary=doc.createElement('summary');summary.textContent=title+' · consultă lista';
   p.before(detail);detail.append(summary,p);
  }
  if(scroll)focus.scrollIntoView?.({block:'nearest'});
 }else if(preferred){root.querySelector(preferred)?.classList.add('practice-flow-primary');}
 for(const {selector,label} of rowForms){
  for(const f of root.querySelectorAll(selector)){
   if(f.parentNode?.classList?.contains('practice-flow-row-form'))continue;
   const details=doc.createElement('details');details.className='practice-flow-row-form';
   const summary=doc.createElement('summary');summary.textContent=label;
   f.before(details);details.append(summary,f);
  }
 }
}
