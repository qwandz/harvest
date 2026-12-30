import {mountInvoiceBatch} from './invoice-batch-ui.js';
import {mountSagaReceiptFlow} from './saga-receipt-ui.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const modes=[['receipts','Bonuri fiscale','Sesiune de până la 40 de bonuri'],['invoices','Facturi','Lot de facturi aprobate'],['z','Rapoarte Z','Centralizator pentru verificare'],['history','Istoric','Fișiere și rezultate în SAGA']];
const status={ready:['Cheie configurată','Cheia WEB este salvată. Confirmarea importului se face în SAGA.'],reauthorize:['Necesită reautorizare','Actualizează cheia înainte de a trimite un lot.'],sending:['Trimitere în curs','Verifică starea lotului înainte de a retrimite.']};
const eState={not_sent:'Netrimis',sending:'În curs',queued:'În coada SAGA',rejected:'Respins',unknown:'Verificare necesară'};
const validTab=v=>modes.some(([id])=>id===v)?v:'receipts';
function rowCount(value){try{const ids=JSON.parse(value);return Array.isArray(ids)?ids.length:'—'}catch{return '—'}}
export function renderSagaExportWorkspace({hero,button,icon,clients=[],saga,checks=[],exports=[],initial={},date,formErr}){
 const c=clients.find(c=>c.id===initial.client),tab=validTab(initial.tab),[state,detail]=status[saga?.state]||['Neconectat','Poți genera XML pentru SAGA Desktop fără conectare.'];
 const card=(title,body)=>'<section class="panel saga-work-panel"><h2>'+title+'</h2>'+body+'</section>';
 const connection='<section class="saga-connection"><div class="saga-connection-info"><span class="eyebrow">CONEXIUNE SAGA WEB</span><div class="saga-connection-status"><span class="saga-connection-dot '+(saga?.state==='ready'?'is-ready':'')+'"></span><strong>'+state+'</strong></div><p>'+detail+'</p></div><div class="saga-connection-actions">'+button('connection-service:saga',saga?.state==='ready'?'Gestionează conexiunea':'Conectează SAGA WEB','secondary','sync')+(saga?.connected?'<details><summary>Setări cheie</summary>'+button('saga-disconnect','Șterge cheia','secondary small')+'</details>':'')+'</div></section>';
 const form='<section class="panel saga-scope"><form id="saga-scope-form"><label class="saga-receipt-field"><span>Firma</span><select id="saga-company" name="client" required><option value="">Alege firma</option>'+clients.map(x=>'<option value="'+esc(x.id)+'"'+(c?.id===x.id?' selected':'')+'>'+esc(x.name+(x.cui?' · '+x.cui:''))+'</option>').join('')+'</select></label><label class="saga-receipt-field"><span>Luna dosarului</span><input id="saga-receipt-month" name="period" type="month" required value="'+esc(initial.period||'')+'"></label><button class="btn" type="submit">Deschide dosarul</button></form><p id="saga-active-scope" class="mini" role="status">'+(c?'Dosar selectat: '+esc(c.name):'Alege firma pentru a începe.')+'</p><p id="saga-scope-error" class="error" role="alert" hidden></p></section>';
 const nav='<nav class="saga-tabs" aria-label="Tip document">'+modes.map(([id,label,sub])=>'<button type="button" data-saga-tab="'+id+'" aria-pressed="'+(tab===id)+'" class="'+(tab===id?'active':'')+'"><strong>'+label+'</strong><small>'+sub+'</small></button>').join('')+'</nav>';
 const work=(id,body)=>'<div data-saga-panel="'+id+'"'+(tab===id?'':' hidden')+'>'+body+'</div>';
 const actions=exports.map(e=>'<tr data-saga-history-client="'+esc(e.client_id)+'"><td>'+esc(e.client_name)+'</td><td>'+esc(date(e.created_at))+'</td><td>'+rowCount(e.document_ids)+'</td><td>'+esc(eState[e.saga_state]||'Netrimis')+'</td><td>'+(saga?.state==='ready'&&e.saga_state==='not_sent'?button('saga-send:'+e.id,'Trimite în SAGA','secondary small','upload')+' ':'')+'<a class="btn secondary small" href="/api/exports/'+esc(e.id)+'">'+icon('download')+' XML</a></td></tr>').join('');
 return hero('PREGĂTIRE DATE','Export SAGA','Alege firma, pregătește lotul și verifică importul în SAGA.')+'<div id="saga-workspace">'+connection+form+nav+
 work('receipts','<div id="saga-receipt-flow"></div>')+
 work('invoices',card('Facturi · pregătește lotul','<div class="saga-scope-required"'+(c?' hidden':'')+'>Alege și deschide o firmă mai sus.</div><form id="export-form" class="saga-company-action"'+(c?'':' hidden')+'><input type="hidden" name="client_id" id="client_id" value="'+esc(c?.id||'')+'"><p class="saga-current-company"></p><p>Maximum 100 facturi RON aprobate ale firmei per lot. Se aplică luna dosarului sau, dacă lipsește, data facturii.</p><div data-invoices aria-live="polite"></div><label class="flex mini"><input name="confirm" type="checkbox" required> Confirm firma, luna și facturile bifate pe această pagină.</label>'+formErr()+'<button type="submit" disabled class="btn">'+icon('download')+' Generează fișier XML</button></form><details class="saga-extra"><summary>Instrucțiuni de import și CSV</summary><p>În SAGA Desktop: backup → Diverse → Import date → verificare → validare. CSV-ul generic nu este import SAGA/Ciel certificat.</p>'+button('nav:management','Rapoarte interne · CSV','secondary','download')+'</details>'))+
 work('z',card('Rapoarte Z · centralizator','<div class="saga-scope-required"'+(c?' hidden':'')+'>Alege și deschide o firmă mai sus.</div><div class="saga-company-action"'+(c?'':' hidden')+'><input type="hidden" id="z_client" value="'+esc(c?.id||'')+'"><p class="saga-current-company"></p><p>Descarcă centralizatorul CSV al firmei pentru verificare. Nu generează note contabile și nu se importă automat. Luna de mai sus nu filtrează centralizatorul.</p>'+button('z-summary','Descarcă centralizator Z','secondary','download')+'</div><details class="saga-extra"><summary>Cum se operează rapoartele Z</summary><p>Tratamentul contabil se configurează separat: vânzări pe cote TVA, numerar, POS, alte încasări și conturi. Pentru fișierele originale A4200 consultă <a href="https://manual.sagasoft.ro/sagac/topic-97-introducerea-raportului-fiscal-z.html" target="_blank" rel="noopener">ghidul SAGA</a>.</p></details>'))+
 work('history',card('Istoric exporturi','<p>Fișiere create; importul nu este confirmat automat.</p><div class="saga-history-actions">'+button('nav:export-import-results','Consemnează rezultatul importului','secondary','check')+'<label class="flex mini"><input id="saga-history-all" type="checkbox"'+(c?'':' checked')+'> Toate firmele</label></div>'+(actions?'<div class="tablewrap"><table class="table"><thead><tr><th>Firmă</th><th>Data</th><th>Documente</th><th>SAGA WEB</th><th></th></tr></thead><tbody>'+actions+'</tbody></table></div><p id="saga-history-empty" class="mini" hidden>Niciun export pentru firma selectată.</p>':'<p class="mini">Niciun export generat.</p>')))+ '</div>';
}
export function mountSagaExportWorkspace(el,options){
 if(!el)return ()=>{};
 const form=el.querySelector('#saga-scope-form'),firm=el.querySelector('#saga-company'),month=el.querySelector('#saga-receipt-month'),error=el.querySelector('#saga-scope-error'),scope=el.querySelector('#saga-active-scope'),all=el.querySelector('#saga-history-all');
 const invoices=mountInvoiceBatch(el,options);
 let activeClient='',activePeriod='',activeTab=validTab(options.initial?.tab);
 function filterHistory(){const rows=[...el.querySelectorAll('[data-saga-history-client]')];let n=0;for(const row of rows){row.hidden=!(all?.checked||!activeClient||row.dataset.sagaHistoryClient===activeClient);if(!row.hidden)n++}const empty=el.querySelector('#saga-history-empty');if(empty)empty.hidden=!!n}
 function notifyScope(){options.onSelection?.(activeClient,activePeriod,activeTab)}
 function commit(client,period){
  const c=options.clients.find(c=>c.id===client);if(!c)return;
  const changed=activeClient!==client||activePeriod!==period;activeClient=client;activePeriod=period;
  scope.textContent='Dosar activ: '+c.name+' · '+period;
  if(activeTab==='invoices')invoices.show(client,period);else invoices.reset();
  for(const name of ['#client_id','#z_client'])el.querySelector(name).value=client;
  for(const e of el.querySelectorAll('.saga-current-company'))e.textContent='Firma: '+c.name;
  for(const e of el.querySelectorAll('.saga-company-action'))e.hidden=false;
  for(const e of el.querySelectorAll('.saga-scope-required'))e.hidden=true;
  if(changed){el.querySelector('#export-form [name=confirm]').checked=false;if(all)all.checked=false}
  filterHistory();notifyScope();
 }
 function selectTab(tab){activeTab=validTab(tab);for(const b of el.querySelectorAll('[data-saga-tab]')){const a=b.dataset.sagaTab===activeTab;b.classList.toggle('active',a);b.setAttribute('aria-pressed',String(a))}for(const box of el.querySelectorAll('[data-saga-panel]'))box.hidden=box.dataset.sagaPanel!==activeTab;if(activeClient){notifyScope();if(activeTab==='invoices'&&firm.value===activeClient&&month.value===activePeriod)invoices.show(activeClient,activePeriod)}}
 for(const tab of el.querySelectorAll('[data-saga-tab]'))tab.onclick=()=>selectTab(tab.dataset.sagaTab);
 if(all)all.onchange=filterHistory;
 selectTab(activeTab);
 const cleanup=mountSagaReceiptFlow(el.querySelector('#saga-receipt-flow'),{...options,sharedScope:{form,firm,month,error},onSelection:commit});
 return cleanup;
}
