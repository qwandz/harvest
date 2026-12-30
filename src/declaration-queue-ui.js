import {prepFlow,prepDisclosure,prepContext} from './fiscal-prep-flow-ui.js';
import {DECLARATION_QUEUE_SCOPES,DECLARATION_QUEUE_FILTERS} from './declaration-queue.js';
import {DECLARATION_STATES} from './declaration-forms.js';
import {csvCell} from './reviewed-invoice-csv.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opts=(entries,selected)=>entries.map(([k,v])=>'<option value="'+esc(k)+'" '+(k===selected?'selected':'')+'>'+esc(v)+'</option>').join('');
const unavailable=r=>[r.state!=='planned'&&r.state!=='not_required'&&!r.declaration_available?'Declarație indisponibilă':'',['accepted','rejected'].includes(r.state)&&!r.receipt_available?'Recipisă indisponibilă':''].filter(Boolean);
const dateLabels=r=>[r.is_overdue?'Termen salvat depășit':'',r.is_due_today?'Termen salvat astăzi':'',r.state==='submitted'?'Recipisă de verificat'+(r.waiting_days!=null?' · '+r.waiting_days+' zile de la consemnare':''):'',...unavailable(r)].filter(Boolean);
export function declarationQueueCSV(data){
 const header=['Firmă','CUI','Formular','Denumire','Perioadă raportare','Variantă','Luna de lucru','Termen salvat','Stare manuală','Atenționări','Selecție de la','Selecție până la','Filtru','Data consultării','Listă limitată'];
 const rows=(data?.rows||[]).map(r=>[r.client_name,r.cui,r.form_code,r.title,r.report_period,r.variant,r.work_month,r.due_date,DECLARATION_STATES[r.state],dateLabels(r).join('; '),data.from,data.month,DECLARATION_QUEUE_FILTERS[data.filter],data.today,data.truncated?'Da — rezultate parțiale':'Nu']);
 return '\uFEFF'+[header,...rows].map(row=>row.map(csvCell).join(';')).join('\r\n')+'\r\n';
}
export function declarationQueueHTML(data,{month=data?.month||'',scope=data?.scope||'month',filter=data?.filter||'all',client=data?.client||'',clients=[]}={}){
 const list=data?.rows||[],s=data?.summary;
 const form='<form id="declaration-queue-filter" class="wf-review-toolbar wf-queue-toolbar"><div class="field"><label for="declaration-queue-month">Luna până la</label><input id="declaration-queue-month" type="month" name="month" value="'+esc(month)+'" min="2000-01" max="2099-12" required></div><div class="field"><label for="declaration-queue-scope">Interval</label><select id="declaration-queue-scope" name="scope">'+opts(Object.entries(DECLARATION_QUEUE_SCOPES),scope)+'</select></div><div class="field"><label for="declaration-queue-client">Firmă</label><select id="declaration-queue-client" name="client">'+opts([['','Toate firmele'],...clients.map(c=>[String(c.id),c.name||c.id])],client)+'</select></div><div class="field"><label for="declaration-queue-status">Stare</label><select id="declaration-queue-status" name="filter">'+opts(Object.entries(DECLARATION_QUEUE_FILTERS),filter)+'</select></div><button class="btn secondary" type="submit">Aplică filtrele</button><p class="error wf-review-error" role="alert" data-declaration-queue-error></p></form>';
 const metrics=data?.counts?'<div class="wf-review-metrics wf-queue-metrics">'+Object.entries(data.counts).map(([key,count])=>
  '<button type="button" class="btn secondary wf-review-metric" data-queue-metric="'+esc(key)+'" aria-pressed="'+(filter===key)+'"><b>'+esc(count)+'</b><span>'+esc(DECLARATION_QUEUE_FILTERS[key])+'</span></button>').join('')+'</div><p class="mini">Toate paginile din intervalul și firma selectate. Alege un număr pentru lista completă. Categoriile se pot suprapune.</p>':s?'<div class="wf-review-metrics wf-queue-metrics">'+[[s.total,'Fișe afișate'],[s.overdue,'Termene salvate depășite','wf-review-urgent'],[s.due_today,'Termene salvate astăzi','wf-review-urgent'],[s.awaiting_receipt,'Recipise de verificat','wf-review-urgent'],[s.correction,'Corecturi','wf-review-urgent'],[s.evidence_issue,'Fișiere indisponibile','wf-review-urgent'],[s.completed,'Stări încheiate manual']].map(([n,t,tone])=>'<div class="wf-review-metric '+(tone||'')+'"><b>'+esc(n)+'</b><span>'+t+'</span></div>').join('')+'</div><p class="mini wf-review-caption">Indicatorii descriu numai fișele afișate; categoriile se pot suprapune.</p>':'';
 const cards=list.map(r=>{
  const warnings=dateLabels(r),urgent=r.is_overdue||r.state==='rejected'||r.evidence_issue;
  const action=r.state==='submitted'?'Verifică recipisa':r.state==='rejected'?'Verifică fișa':r.state==='planned'?'Pregătește fișa':'Deschide fișa';
  return '<article class="wf-review-card wf-review-queue-row"><div class="wf-review-queue-date'+(r.is_overdue?' wf-review-alert':'')+'"><span>Termen salvat</span><time datetime="'+esc(r.due_date)+'">'+esc(r.due_date)+'</time></div><div class="wf-review-queue-copy"><div class="wf-review-card-head"><div><h3>'+esc(r.form_code+' · '+r.title)+'</h3><p class="mini">'+esc(r.client_name)+' · CUI '+esc(r.cui)+'</p></div><span class="pill '+(r.state==='accepted'?'green':urgent?'amber':'')+'">'+esc(DECLARATION_STATES[r.state]||r.state)+'</span></div><p class="mini">'+esc('Raportare '+r.report_period+' · '+r.variant+' · Luna de lucru '+r.work_month)+'</p>'+(r.internal_due?'<p><b>'+esc('Termen intern '+r.internal_due+' · '+r.responsible)+'</b></p>':'')+(warnings.length?'<div class="wf-review-tags">'+warnings.map(x=>'<span class="pill amber">'+esc(x)+'</span>').join('')+'</div>':'')+'</div><div class="wf-review-actions"><button class="btn '+(urgent||r.state==='submitted'?'':'secondary ')+'small" type="button" data-declaration-queue-open="'+esc(r.id)+'">'+action+'</button></div></article>';
 }).join('');
 const context=data?'<div class="wf-review-context"><span>Interval: '+esc(data.from)+' – '+esc(data.month)+'</span><span>Astăzi (România): '+esc(data.today)+'</span></div>':'<p class="wf-review-empty" role="status">Datele nu au fost încă încărcate.</p>';
 const notice='<p class="wf-review-note">Termenele și stările sunt cele confirmate de contabil. Un termen salvat depășit nu dovedește o întârziere legală. Fișele cu depunere declarată, dar fără recipisă confirmată, se afișează separat. Lipsa unei fișe nu înseamnă lipsa obligației. Fișierele asociate nu sunt validate fiscal.</p>';
 const official='<div class="wf-review-links"><a class="btn secondary small" href="https://www.anaf.ro/declaratii/" target="_blank" rel="noopener noreferrer">Formulare oficiale ANAF ↗</a><a class="btn secondary small" href="https://stare.anaf.ro/StareD112" target="_blank" rel="noopener noreferrer">Verifică recipisa la ANAF ↗</a></div>';
 const pager=data?.truncated?'<nav class="flex" aria-label="Paginile declarațiilor">'+(data.page?'<button class="btn secondary small" data-queue-page="'+(data.page-1)+'">Înapoi</button>':'')+'<span>Pagina '+(data.page+1)+(data.matches!=null?' · '+data.matches+' fișe în total':'')+'</span>'+(data.next?'<button class="btn secondary small" data-queue-page="'+(data.page+1)+'">Înainte</button>':'')+'</nav>':'';
 const results=data?'<section class="wf-review-list"><header class="wf-review-list-head"><div><h2>Fișe de lucru din cabinet</h2><p class="mini">'+esc(list.length)+' fișe în selecția curentă</p></div>'+(list.length?'<button class="btn secondary small" type="button" data-declaration-queue-csv>Descarcă CSV '+(data.truncated?'parțial':'al listei')+'</button>':'')+'</header><div class="wf-review-cards">'+(cards||'<p class="wf-review-empty">Nicio fișă salvată nu corespunde filtrelor. Nu înseamnă că firma nu are obligații fiscale.</p>')+'</div></section>':'';
 return '<section class="wf-review" aria-label="Coada declarațiilor">'+prepFlow({steps:['Alege intervalul','Verifică fișele','Deschide sau descarcă'],current:data?1:0,hint:data?(list.length?'Începe cu fișele urgente și recipisele de verificat.':'Nu există fișe în selecția curentă; verifică filtrele.'):'Alege luna și, dacă este necesar, firma.',context:prepContext(clients,client,month)})+form+context+(data?.truncated?'<p class="notice warn" role="status">Listă parțială. Indicatorii și CSV-ul se referă la pagina curentă.</p>':'')+(metrics?prepDisclosure('Indicatori ai selecției',metrics,{open:!!s?.overdue||!!s?.awaiting_receipt}):'')+pager+results+prepDisclosure('Surse oficiale și limitele evidenței',notice+official)+'</section>';
}
export function bindDeclarationQueue({root=document,data,onChange,onOpen,onError=()=>{}}){
 const form=root.querySelector('#declaration-queue-filter');
 if(form)form.onsubmit=async e=>{
  e.preventDefault();const values=Object.fromEntries(new FormData(form));const controls=[...form.elements].filter(x=>!x.disabled);controls.forEach(x=>x.disabled=true);
  const err=form.querySelector('[data-declaration-queue-error]');err.textContent='';
  try{await onChange(values)}catch(x){if(form.isConnected)err.textContent=x.message;else onError(x.message)}finally{if(form.isConnected)controls.forEach(x=>x.disabled=false)}
 };
 for(const b of root.querySelectorAll('[data-queue-metric]'))b.onclick=async()=>{
  b.disabled=true;
  try{await onChange({month:data.month,client:data.client,scope:data.scope,filter:b.dataset.queueMetric,page:0})}
  catch(x){onError(x.message)}finally{if(b.isConnected)b.disabled=false}
 };
 for(const b of root.querySelectorAll('[data-queue-page]'))b.onclick=async()=>{
  b.disabled=true;
  try{
   const {month,scope,filter,client}=data;
   await onChange({month,scope,filter,client,page:b.dataset.queuePage});
   root.querySelector('#declaration-queue-filter')?.scrollIntoView?.({block:'start'});
  }catch(e){onError(e.message)}finally{if(b.isConnected)b.disabled=false}
 };
 for(const b of root.querySelectorAll('[data-declaration-queue-open]'))b.onclick=async()=>{
  const row=data?.rows?.find(r=>r.id===b.dataset.declarationQueueOpen);if(!row)return;b.disabled=true;
  try{await onOpen(row.client_id,row.work_month,row.id)}catch(e){onError(e.message)}finally{if(b.isConnected)b.disabled=false}
 };
 const download=root.querySelector('[data-declaration-queue-csv]');
 if(download&&data?.rows?.length)download.onclick=()=>{
  const url=URL.createObjectURL(new Blob([declarationQueueCSV(data)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='harvest-declaratii-'+data.month+'-p'+((data.page||0)+1)+(data.truncated?'-partial':'')+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
}
