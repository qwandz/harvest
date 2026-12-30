import {financeFold} from './finance-flow-ui.js';
// Private historical ledger evidence only. No accounting/fiscal writes.
import {projectLedgerMigration,LEDGER_MIGRATION_HEADERS} from './ledger-migration-model.js';
import {normalizeClientCui} from './client-import.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BASE='/historical-ledger';
const roles={opening:'Solduri inițiale',transactions:'Mișcări contabile',closing:'Balanță finală independentă'};
const states={pending:'De verificat',reviewed:'Verificat ca evidență',acknowledged:'Diferențe consemnate',rejected:'Respins din dosar'};
const statuses={matched:'Concordanță aritmetică',mismatch:'Diferențe de verificat',invalid:'Nevalid · calcul oprit'};
const issueLabels={input:'Date de intrare incomplete sau neacceptate.',identity:'Identificator sursă, tranzacție sau linie invalid.',period:'Perioadă invalidă.',currency:'Moneda nu este RON sau nu corespunde.',file_limit:'Limită de fișier depășită.',row_limit:'Limită de rânduri depășită.',account_limit:'Limită de conturi depășită.',csv_quotes:'Ghilimele CSV nevalide.',csv_line_endings:'Sfârșit de rând CSV nevalid.',header:'Antet diferit de schema exactă.',width:'Număr incorect de coloane.',source:'ID firmă diferit de sursa declarată.',date:'Dată nevalidă sau în afara perioadei.',account:'Cod de cont nevalid.',amount:'Valoare în bani întregi invalidă sau debit/credit simultan.',missing_balance:'Lipsesc soldurile.',duplicate_account:'Cont duplicat în balanță.',unbalanced_trial_balance:'Balanța nu este echilibrată debit/credit.',missing_opening_account:'Lipsește un cont din balanța inițială.',missing_closing_account:'Lipsește un cont din balanța finală independentă.',duplicate_line:'ID linie duplicat.',transaction_date:'Aceeași tranzacție are date diferite.',unbalanced_transaction:'Tranzacție dezechilibrată sau fără minimum două linii.',closing_mismatch:'Sold final independent diferit de soldul calculat.',overflow:'Calculul depășește limita exactă.',invalid:'Date nevalide.'};
const money=v=>Number.isSafeInteger(v)?(v<0?'−':'')+Math.floor(Math.abs(v)/100)+','+String(Math.abs(v)%100).padStart(2,'0'):'—';
const field=(name,label,html)=>'<div class="field"><label for="hl-'+name+'">'+esc(label)+'</label>'+html+'</div>';
const input=(n,label,type='text',attrs='')=>field(n,label,'<input id="hl-'+n+'" name="'+n+'" type="'+type+'" '+attrs+'>');
const select=(n,label,opts,value='')=>field(n,label,'<select id="hl-'+n+'" name="'+n+'" '+(n==='client_id'?'required':'')+'>'+opts.map(([k,v])=>'<option value="'+esc(k)+'" '+(String(k)===String(value)?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select>');
const btn=(a,label,disabled=false)=>'<button type="button" class="btn secondary small" data-hl-act="'+esc(a)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const panel=(title,sub,html)=>'<section class="panel"><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(sub)+'</p></div></header><div class="section">'+html+'</div></section>';
const notice='<p class="notice">Dosar privat de migrare: comparăm doar valori istorice declarate. Nu se postează note contabile, nu se modifică balanța curentă sau soldurile reale, nu se depun declarații și nu se confirmă conformitatea contabilă sau fiscală.</p>';
const opts=clients=>clients.map(c=>[c.id,c.name+' · CUI '+(c.cui||'—')]);
const allowed=(state,status)=>state==='pending'?(status==='matched'?['reviewed','rejected']:status==='mismatch'?['acknowledged','rejected']:['rejected']):['pending'];
const reviewLabels={reviewed:'Marchează verificat',acknowledged:'Consemnează diferențele',rejected:'Respinge',pending:'Redeschide'};
export function ledgerTemplateCSV(role){if(!Object.hasOwn(roles,role))throw Error('Tip de fișier necunoscut.');return LEDGER_MIGRATION_HEADERS[role].join(',')+'\r\n'}
function downloadTemplate(role){const u=URL.createObjectURL(new Blob([ledgerTemplateCSV(role)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='Harvest-'+role+'-schema.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function sourcesHTML(d){
 const o=d.owner||{},p=d.provenance||{};
 return '<p class="hl-break"><b>Sursă stabilă:</b> '+esc(d.namespace)+' · <b>ID firmă sursă:</b> '+esc(o.source_id||d.source)+' · <b>CUI declarat:</b> '+esc(o.cui||'—')+'</p><p class="hl-break">Proveniență firmă: '+esc(o.file_name)+' / '+esc(o.table_name)+' / rând '+esc(o.record)+' · SHA-256 '+esc(o.file_sha256)+'</p><div class="hl-cards">'+Object.entries(roles).map(([k,l])=>'<article class="hl-card"><h3>'+esc(l)+'</h3><p>'+esc(p[k]?.file_name||'—')+' / '+esc(p[k]?.table_name||'—')+'</p><p>SHA-256: '+esc(p[k]?.file_sha256||'—')+'</p>'+(typeof d[k]==='string'?'<details class="workflow-disclosure"><summary>CSV sursă exact (ID-uri, rânduri și valori)</summary><pre class="hl-break" style="white-space:pre-wrap">'+esc(d[k])+'</pre></details>':'')+'</article>').join('')+'</div>';
}
const columns=[['opening_debit_minor','Inițial D'],['opening_credit_minor','Inițial C'],['debit_minor','Mișcări D'],['credit_minor','Mișcări C'],['expected_debit_minor','Calculat D'],['expected_credit_minor','Calculat C'],['closing_debit_minor','Independent D'],['closing_credit_minor','Independent C'],['difference_minor','Diferență netă']];
const cells=a=>columns.map(([k])=>'<td class="hl-money'+(k==='difference_minor'&&a[k]!==0?' hl-difference':'')+'">'+(k==='difference_minor'&&a[k]!==0?'<b>'+esc(money(a[k]))+' · Diferență</b>':esc(money(a[k])))+'</td>').join('');
export function historicalLedgerProjectionHTML(p){
 const issues=p.issues||[],accounts=p.accounts||[];
 let html='<p role="status"><span class="pill '+(p.status==='matched'?'':'amber')+'">'+esc(statuses[p.status]||'Rezultat necunoscut')+'</span></p>';
 html+='<p class="mini">Concordanța aritmetică nu certifică autenticitatea, independența sau exhaustivitatea surselor. Valorile sunt în RON, calculate exact în bani întregi. O stare finală se poate modifica numai după redeschiderea dosarului.</p>';
 if(issues.length)html+='<div class="hl-conflict"><h3>Conflicte și observații</h3><ul>'+issues.map(i=>'<li>'+esc(issueLabels[i.code]||i.message||'Conflict de verificat')+(i.table?' · '+esc(roles[i.table]||i.table):'')+(i.record!=null?' · rând '+esc(i.record):'')+(i.account?' · cont '+esc(i.account):'')+'</li>').join('')+'</ul></div>';
 if(p.withheld||p.status==='invalid')return html+'<p class="notice">Calculele sunt reținute: corectează sursele, apoi recalculează. Nu se poate depune această previzualizare.</p>';
 html+='<div class="monthly-stats hl-metrics"><div><b>'+esc(p.transactions_count)+'</b><span>Tranzacții</span></div><div><b>'+esc(p.lines_count)+'</b><span>Linii</span></div><div><b>'+accounts.length+'</b><span>Conturi</span></div><div><b>'+issues.filter(x=>x.code==='closing_mismatch').length+'</b><span>Diferențe de sold</span></div></div>';
 if(!accounts.length)return html+'<p class="empty">Nu există conturi calculate.</p>';
 html+='<div class="hl-scroll" tabindex="0" role="region" aria-label="Balanțe istorice pe cont, derulare orizontală"><table><caption>Comparație pe cont · RON · D debit, C credit</caption><thead><tr><th scope="col">Cont</th>'+columns.map(([,l])=>'<th scope="col" class="hl-money">'+esc(l)+'</th>').join('')+'</tr></thead><tbody>'+accounts.map(a=>'<tr><th scope="row">'+esc(a.account)+'</th>'+cells(a)+'</tr>').join('')+'</tbody>'+(p.totals?'<tfoot><tr><th scope="row">Total</th>'+cells(p.totals)+'</tr></tfoot>':'')+'</table></div>';
 html+='<p class="mini">Inițial + mișcări = sold final calculat; comparația folosește separat balanța finală furnizată. Totalul diferențelor nete este întotdeauna zero pentru intrări echilibrate și NU este criteriu de concordanță: verifică fiecare cont. Diferența nu este o notă de corecție și nu justifică automat ajustări.</p>';
 return html;
}
export function historicalLedgerHTML(clients,initialClient=''){
 const form='<form data-hl-form="intake"><p class="hl-intro">Exportă trei fișiere CSV UTF-8 separate, cu antete exacte, date ISO și valori în bani întregi. Balanța finală trebuie să provină independent.</p><details class="workflow-disclosure"><summary>Schema exactă și limitele fișierelor</summary><p> Maximum 500.000 octeți pe fișier, 640.000 octeți pentru cererea completă, 2.000 rânduri în total și 500 conturi. Nicio trunchiere. Antetele trebuie păstrate exact, separator virgulă, date ISO YYYY-MM-DD, valori debit/credit în bani întregi fără semn sau fracții; fără separatori de mii. Nu converti valori ambigue și nu genera balanța finală din aceleași mișcări.</p><div class="hl-actions">'+Object.entries(roles).map(([k,l])=>btn('template:'+k,'Descarcă schema CSV · '+l)).join('')+'</div></details><h3>Firmă, sursă și perioadă</h3><div class="hl-fields">'+select('client_id','Firmă destinatară',[['','Alege firma'],...opts(clients)],initialClient)+input('namespace','Identificator stabil al sursei','text','required maxlength="80" pattern="[a-z0-9][a-z0-9._\\-]{0,79}" placeholder="saga-2024-cabinet"')+input('source_id','ID firmă în sursă','text','required maxlength="80" pattern="[A-Za-z0-9][A-Za-z0-9._:\\-]{0,79}"')+input('cui','CUI exact din sursă','text','required maxlength="20"')+input('from','De la','date','required')+input('to','Până la','date','required')+'</div><p class="mini">Monedă: RON. Alege de la / până la explicit; perioada este independentă de luna din centrul de lucru. Folosește același identificator stabil pentru reexporturi; alt identificator sau fișier nu garantează detectarea tuturor dublurilor. Dosarele sunt imuabile. Corectarea aceleiași surse și perioade nu este disponibilă în această etapă: poți respinge dosarul, dar nu îl poți suprascrie. Nu redenumi sursa sau fișierele pentru a ocoli dublurile. ID-ul firmei din sursă (coloana source) trebuie păstrat identic în toate cele trei CSV-uri. Include toate conturile în ambele balanțe chiar dacă soldul este zero. Fiecare linie a unei tranzacții are ID unic; toate liniile unei tranzacții au aceeași dată și totaluri D/C egale.</p><h3>Proveniența firmei din export</h3><div class="hl-fields">'+input('owner_file','Nume fișier firmă','text','required maxlength="160"')+input('owner_table','Tabel firmă','text','required maxlength="100"')+input('owner_record','Rând firmă','number','required min="1" max="100000000" step="1"')+input('owner_sha','SHA-256 fișier firmă','text','required pattern="[0-9A-Fa-f]{64}" minlength="64" maxlength="64"')+'</div><p class="mini">Identificatorul, CUI-ul, tabelul, rândul și amprenta fișierului firmei sunt declarate de tine. Nu reprezintă o verificare a identității sursei.</p><div class="hl-cards">'+Object.entries(roles).map(([k,l])=>'<article class="hl-card"><h3>'+esc(l)+'</h3>'+input(k,l+' · fișier CSV','file','required accept=".csv,text/csv"')+input(k+'_table','Tabel sursă · '+l,'text','required maxlength="100"')+'</article>').join('')+'</div><label class="hl-confirm"><input type="checkbox" name="independent" required> Confirm că balanța finală provine dintr-un export independent, pentru aceeași firmă și perioadă, nu din calculul de aici.</label><div class="hl-actions"><button type="submit" class="btn">Calculează previzualizarea</button></div><p data-hl-intake-error role="alert" class="error"></p></form><div data-hl-preview></div>';
 const filters='<form data-hl-form="filter"><div class="hl-fields">'+select('client','Firmă',[['','Toate firmele'],...opts(clients)],initialClient)+'</div><button class="btn">Actualizează registrul</button></form><div data-hl-list role="region" aria-label="Dosare istorice"></div><div data-hl-detail></div>';
 return '<div class="historical-ledger"><div class="intel-header migration-workflow-hero"><span class="eyebrow">HARVEST · DOSAR ISTORIC PRIVAT</span><h2>Migrarea registrului contabil istoric</h2><p>Solduri inițiale, tranzacții istorice și balanță finală independentă, comparate pe fiecare cont.</p><ol class="migration-workflow-steps" aria-label="Etapele dosarului"><li aria-current="step">1 · Surse și identitate</li><li>2 · Compară pe cont</li><li>3 · Consemnează verificarea</li></ol></div>'+panel('1. Pregătește sursele','CSV explicit, fără import în contabilitatea curentă.',notice+'<button class="btn" type="button" data-hl-intake-toggle aria-expanded="false" aria-controls="hl-intake-body">Începe un dosar nou</button><div id="hl-intake-body" hidden>'+form+'</div>')+panel('2. Registrul de verificare','Dosare păstrate și stări de revizuire private.',filters)+'</div>';
}
const statusPill=x=>'<span class="pill '+(x.projection_status==='matched'?'':'amber')+'">'+esc(statuses[x.projection_status]||'Necunoscut')+'</span> · <b>'+esc(states[x.state]||'Stare necunoscută')+'</b>';
function listHTML(d){
 return '<p class="mini">'+esc(d.matched)+' dosare în selecție · limită 200 dosare / spațiu, 25 / pagină, 50 versiuni / dosar · pagina '+(d.page+1)+'</p><div class="task-list">'+(d.rows.length?d.rows.map(x=>'<article class="task-row"><div class="task-main">'+statusPill(x)+'<h3>'+esc(x.client_name)+' · '+esc(x.namespace)+'</h3><p class="mini">'+esc(x.from)+' – '+esc(x.to)+' · '+esc(x.currency)+' · sursă '+esc(x.source)+'</p></div><div class="task-controls">'+btn('detail:'+x.id,'Deschide dosarul')+'</div></article>').join(''):'<p class="empty">Niciun dosar pentru această selecție.</p>')+'</div><div class="hl-actions">'+btn('prev','Înapoi',d.page===0)+btn('next','Înainte',d.next==null)+'</div>';
}
function detailHTML(x){
 return '<article class="hl-card"><h3 tabindex="-1" data-hl-focus>Dosar · '+esc(x.client_name)+' · '+esc(x.namespace)+'</h3><p>'+statusPill(x)+' · revizia '+esc(x.revision)+'</p><p>'+esc(x.from)+' – '+esc(x.to)+' · '+esc(x.currency)+'</p>'+financeFold('Surse și proveniență exactă',sourcesHTML(x))+historicalLedgerProjectionHTML(x.projection||{})+'<div class="hl-actions">'+allowed(x.state,x.projection_status).map(k=>btn('review:'+k,reviewLabels[k])).join('')+btn('history','Istoric verificări')+btn('close','Închide dosarul')+'</div><div data-hl-editor></div></article>';
}
function editorHTML(x,state){
 return '<form data-hl-form="review"><h3>'+esc(reviewLabels[state])+'</h3><p>Starea va fi „'+esc(states[state])+'”, numai în dosarul privat. Sursele și calculele rămân neschimbate.</p>'+input('reason','Motiv / observație privată','text','required maxlength="180"')+'<label class="hl-confirm"><input type="checkbox" name="confirm" required> Confirm schimbarea stării pentru revizia '+esc(x.revision)+', fără efect contabil sau fiscal.</label><button class="btn">Salvează verificarea</button> '+btn('clear-editor','Renunță')+'<p role="alert" class="error" data-hl-review-error></p></form>';
}
async function csvFile(f){
 if(!(f instanceof File)||!f.size||f.size>500000)throw Error('Fișierul lipsește, este gol sau depășește 500.000 octeți.');
 const raw=await f.arrayBuffer(),value=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
 return {value,hash,name:f.name};
}
export function mountHistoricalLedger(el,{api,post,clients,initialClient='',notify=()=>{}}){
 initialClient=clients.some(c=>String(c.id)===String(initialClient))?String(initialClient):'';
 let disposed=false,listEpoch=0,detailEpoch=0,inputEpoch=0,busy=false,preview=null,detail=null,reviewState=null,list=null,filter={client:initialClient,page:0};
 const live=()=>!disposed&&el.isConnected,at=s=>el.querySelector(s);
 el.innerHTML=historicalLedgerHTML(clients,initialClient);
 const form=at('[data-hl-form="intake"]'),target=at('[data-hl-preview]'),listEl=at('[data-hl-list]'),detailEl=at('[data-hl-detail]'),intakeErr=at('[data-hl-intake-error]');
 const toggle=at('[data-hl-intake-toggle]'),intakeBody=at('#hl-intake-body');
 const step=n=>{[...el.querySelectorAll('.migration-workflow-steps li')].forEach((li,i)=>{if(i===n)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current')})};
 toggle.onclick=()=>{const open=intakeBody.hidden;intakeBody.hidden=!open;toggle.setAttribute('aria-expanded',String(open));toggle.textContent=open?'Ascunde formularul de dosar nou':'Începe un dosar nou';if(open){step(0);at('#hl-client_id')?.focus()}};
 const lock=(f,on)=>{for(const ctrl of f.elements)ctrl.disabled=on};
 function invalidate(){inputEpoch++;preview=null;target.innerHTML='';intakeErr.textContent='';step(detail?2:0);}
 async function load(next=filter){
  const epoch=++listEpoch;detailEpoch++;detail=null;reviewState=null;list=null;filter=next;detailEl.innerHTML='';listEl.hidden=false;step(0);listEl.innerHTML='<p role="status">Se încarcă dosarele…</p>';
  try{const r=await api(BASE+'?'+new URLSearchParams(filter));if(!live()||epoch!==listEpoch)return;list=r;listEl.innerHTML=listHTML(r)}
  catch(e){if(live()&&epoch===listEpoch)listEl.innerHTML='<p class="error" role="alert">'+esc(e.message)+'</p>'}
 }
 async function open(id){
  const epoch=++detailEpoch;detail=null;reviewState=null;detailEl.innerHTML='<p role="status">Se încarcă dosarul…</p>';
  try{const r=await api(BASE+'/'+encodeURIComponent(id));if(!live()||epoch!==detailEpoch)return;detail=r.row;detailEl.innerHTML=detailHTML(detail);listEl.hidden=true;step(2);at('[data-hl-focus]')?.focus()}
  catch(e){if(live()&&epoch===detailEpoch)detailEl.innerHTML='<p class="error" role="alert">'+esc(e.message)+'</p>'}
 }
 async function calculate(){
  invalidate();const epoch=inputEpoch,fd=new FormData(form);busy=true;lock(form,true);intakeErr.textContent='';target.innerHTML='<p role="status">Se citesc fișierele și se verifică balanțele…</p>';
  try{
   const d=Object.fromEntries(fd),client=clients.find(c=>String(c.id)===d.client_id);
   if(!client||!d.independent)throw Error('Confirmă firma și proveniența independentă.');
   if(!normalizeClientCui(d.cui)||normalizeClientCui(d.cui)!==normalizeClientCui(client.cui))throw Error('CUI-ul declarat nu corespunde exact firmei selectate.');
   const payload={namespace:d.namespace,client_id:d.client_id,owner:{source_id:d.source_id,cui:d.cui,file_name:d.owner_file,table_name:d.owner_table,record:Number(d.owner_record),file_sha256:d.owner_sha.toLowerCase()},from:d.from,to:d.to,currency:'RON',confirm:true,provenance:{}};
   for(const k of Object.keys(roles)){const f=await csvFile(fd.get(k));payload[k]=f.value;payload.provenance[k]={file_name:f.name,table_name:d[k+'_table'],file_sha256:f.hash}}
   if(new TextEncoder().encode(JSON.stringify(payload)).length>640000)throw Error('Cererea depășește limita de 640.000 octeți. Niciun rând nu a fost trunchiat.');
   const hashes=Object.values(payload.provenance).map(x=>x.file_sha256);
   const p=projectLedgerMigration({opening:payload.opening,transactions:payload.transactions,closing:payload.closing,source:payload.owner.source_id,from:payload.from,to:payload.to,currency:payload.currency});
   if(!live()||epoch!==inputEpoch)return;
   if(hashes.includes(payload.owner.file_sha256))throw Error('Amprenta fișierului de identificare a firmei trebuie să fie distinctă de cele trei fișiere de balanță și mișcări.');
   const sameDayNoMoves=payload.from===payload.to&&p.lines_count===0&&!p.withheld&&payload.provenance.opening.file_name!==payload.provenance.closing.file_name;
   if(hashes[1]===hashes[0]||hashes[1]===hashes[2]||hashes[0]===hashes[2]&&!sameDayNoMoves)throw Error('Fișierele de solduri trebuie să aibă amprente distincte. Numai pentru o singură zi fără mișcări se admit solduri identice, din fișiere cu nume distincte și balanță finală independentă.');
   const valid=!p.withheld&&['matched','mismatch'].includes(p.status);
   preview=valid?{payload,epoch}:null;
   step(1);target.innerHTML=panel('Previzualizare · '+client.name+' · CUI '+client.cui,payload.from+' – '+payload.to,notice+financeFold('Surse și proveniență exactă',sourcesHTML(payload))+historicalLedgerProjectionHTML(p)+(valid?'<form data-hl-form="save"><label class="hl-confirm"><input type="checkbox" name="confirm" required> Confirm firma destinatară, identificatorii, fișierele exacte și'+(p.status==='mismatch'?' diferențele afișate; depun numai un dosar de verificat.':' depunerea numai pentru verificare.')+'</label><button class="btn">Depune pentru verificare</button><p class="error" role="alert" data-hl-save-error></p></form>':''));
  }catch(e){if(live()&&epoch===inputEpoch){target.innerHTML='';intakeErr.textContent=e.message}}
  finally{busy=false;if(live())lock(form,false)}
 }
 const change=e=>{if(form.contains(e.target))invalidate()};
 const submit=async e=>{
  const f=e.target,type=f.dataset.hlForm;if(!type)return;e.preventDefault();if(busy)return;
  if(type==='filter'){void load({client:new FormData(f).get('client'),page:0});return}
  if(type==='intake'){await calculate();return}
  const fd=new FormData(f);if(fd.get('confirm')!=='on')return;
  if(type==='save'&&preview&&preview.epoch===inputEpoch){
   const snapshot=preview;busy=true;lock(f,true);lock(form,true);
   try{const r=await post(BASE,snapshot.payload);if(!live())return;form.reset();invalidate();notify('Dosar istoric depus, fără efect contabil.');await load({...filter,page:0});if(live()&&r.row?.id)await open(r.row.id)}
   catch(e){if(live()&&f.isConnected){const er=at('[data-hl-save-error]');er.textContent=e.status===409?'Conflict sau dublură: '+e.message+' Actualizează registrul. Dosarul deja depus poate fi respins, dar nu suprascris; nu redenumi sursa pentru a ocoli dublurile.':e.message;if(e.status===409){preview=null;f.querySelector('button').disabled=true}}}
   finally{busy=false;if(live()){lock(form,false);if(f.isConnected){lock(f,false);if(!preview)f.querySelector('button').disabled=true}}}return;
  }
  if(type==='review'&&detail&&reviewState&&allowed(detail.state,detail.projection_status).includes(reviewState)&&String(fd.get('reason')||'').trim()){
   const x=detail,epoch=detailEpoch;busy=true;lock(f,true);
   try{await post(BASE+'/'+encodeURIComponent(x.id)+'/review',{revision:x.revision,state:reviewState,reason:fd.get('reason'),confirm:true});if(live()&&epoch===detailEpoch){notify('Verificare istorică salvată.');await load(filter);if(live())await open(x.id)}}
   catch(e){if(live()&&f.isConnected){at('[data-hl-review-error]').textContent=e.status===409?'Revizie schimbată sau conflict. Redeschide dosarul înainte de a încerca din nou. '+e.message:e.message;if(e.status===409)reviewState=null}}
   finally{busy=false;if(live()&&f.isConnected){lock(f,false);if(!reviewState)f.querySelector('button').disabled=true}}
  }
 };
 const click=async e=>{
  const b=e.target.closest('[data-hl-act]');if(!b||!el.contains(b)||b.disabled||busy)return;const [action,value]=b.dataset.hlAct.split(':');
  if(action==='template'&&Object.hasOwn(roles,value)){downloadTemplate(value);return}
  if(action==='prev'&&list&&list.page>0){void load({...filter,page:list.page-1});return}
  if(action==='next'&&list?.next!=null){void load({...filter,page:list.next});return}
  if(action==='detail'){void open(value);return}
  if(action==='close'){detailEpoch++;detail=null;reviewState=null;detailEl.innerHTML='';listEl.hidden=false;step(preview?1:0);listEl.querySelector('button')?.focus();return}
  if(action==='clear-editor'){reviewState=null;at('[data-hl-editor]').innerHTML='';return}
  if(action==='review'&&detail&&allowed(detail.state,detail.projection_status).includes(value)){reviewState=value;at('[data-hl-editor]').innerHTML=editorHTML(detail,value);at('[data-hl-form="review"] input')?.focus();return}
  if(action==='history'&&detail){
   const epoch=detailEpoch,id=detail.id;reviewState=null;b.disabled=true;at('[data-hl-editor]').innerHTML='<p role="status">Se încarcă istoricul…</p>';
   try{const h=await api(BASE+'/'+encodeURIComponent(id)+'/history');if(live()&&epoch===detailEpoch&&!reviewState)at('[data-hl-editor]').innerHTML='<h3>Istoric verificări</h3><ul>'+h.versions.map(v=>'<li>Revizia '+esc(v.version_no??v.revision)+' · '+esc(states[v.state]||v.state)+' · '+esc(v.changed_at||v.created_at)+' · '+esc(v.reason||'')+'</li>').join('')+'</ul>'}
   catch(e){if(live()&&epoch===detailEpoch&&!reviewState)at('[data-hl-editor]').innerHTML='<p role="alert" class="error">'+esc(e.message)+'</p>'}
   finally{if(b.isConnected)b.disabled=false}
  }
 };
 el.addEventListener('input',change);el.addEventListener('change',change);el.addEventListener('submit',submit);el.addEventListener('click',click);void load();
 return ()=>{disposed=true;listEpoch++;detailEpoch++;inputEpoch++;el.removeEventListener('input',change);el.removeEventListener('change',change);el.removeEventListener('submit',submit);el.removeEventListener('click',click)};
}
