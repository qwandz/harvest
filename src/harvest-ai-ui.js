import {AI_FIELDS,AI_FIELD_LABELS,AI_IMPORT_LIMITS,suggestClientMapping,mappedClientRows,validateMapping,learningHints,SAGA_SAMPLE_CSV} from './harvest-ai.js';
import {CLIENT_IMPORT_LIMIT} from './client-import.js';
import {PILOT} from './plans.js';
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const emptyMapping=()=>({name:null,cui:null,email:null});
const PER_PAGE=25;
export function harvestAIPage(pilot=false){
 return '<section class="harvest-ai-hero migration-workflow-hero"><div><span class="eyebrow">HARVEST AI · ASISTENT ADAPTIV V1</span><h1>Importă portofoliul de clienți.</h1><p>Nu trebuie să refaci lista de firme de la zero. Alege fișierul, verifică propunerea de mapare și confirmă ce vrei să imporți.</p><div class="harvest-ai-pills"><span aria-current="step">1 · Încarcă</span><span>2 · Verifică maparea</span><span>3 · Confirmă</span></div><p id="harvest-ai-next-step" class="control-next" role="status">Alege lista de firme pentru analiză locală.</p></div><button type="button" class="btn secondary" data-act="nav:home">Mergi la panou →</button></section>'+
 '<div class="harvest-ai-layout"><section class="card harvest-ai-upload"><h2>1. Alege fișierul</h2><p class="muted">CSV, TSV, TXT delimitat, JSON cu liste de obiecte, Excel XLSX și baze SQLite (.db, .sqlite, .sqlite3).</p><label class="harvest-ai-file" for="harvest-ai-file"><strong>＋ Alege baza sau lista de clienți</strong><small>Maximum 2 MB · maximum 500 rânduri și 64 coloane/tabel</small><input id="harvest-ai-file" type="file" accept=".csv,.tsv,.txt,.json,.xlsx,.xls,.db,.sqlite,.sqlite3"></label><details class="ai-source-guide workflow-disclosure"><summary>Opțiuni de citire</summary><div class="field"><label for="harvest-ai-encoding">Codificare fișier text</label><select id="harvest-ai-encoding"><option value="utf-8">UTF-8</option><option value="windows-1250">Windows-1250 (exporturi vechi)</option></select></div></details><p id="harvest-ai-status" role="status" class="mini">Aștept fișierul.</p><p id="harvest-ai-error" role="alert" class="error"></p><div id="harvest-ai-tables"></div><details class="ai-source-guide workflow-disclosure"><summary>Import din SAGA C sau alt program</summary><p class="mini">În SAGA C caută tabelul societăților administrate de cabinet, nu lista de clienți a unei singure firme. Dacă exportul oferă CSV, alege-l. Dacă primești XLS vechi, deschide fișierul local în Excel sau LibreOffice Calc și salvează o copie XLSX ori CSV UTF-8. Opțiunile diferă în funcție de versiune. Nu redenumi extensia și nu încărca date într-un convertor online.</p><p class="mini">Exemplul folosește două firme fictive și CUI-uri demonstrative, neconfirmate la ANAF. Nu este un export SAGA certificat.</p><div class="flex"><button class="btn secondary small" type="button" id="ai-demo">Încearcă exemplul (fără salvare)</button><button class="btn secondary small" type="button" id="ai-sample">Descarcă CSV fictiv</button></div></details></section>'+
 '<aside class="card harvest-ai-explain"><details class="control-optional"><summary>Mapări memorate și confidențialitate</summary><span class="eyebrow">SETĂRI CABINET · OPȚIONAL</span><h2>Mapări memorate</h2><p>Asistentul compară denumirile coloanelor cu formatele valorilor și poate reține mapările aprobate pentru acest cabinet. Nu este un model lingvistic și nu decide tratamentul fiscal.</p><div class="harvest-ai-meter"><strong id="harvest-ai-learned">—</strong><span>mapări memorate</span></div><button type="button" class="btn secondary small" id="ai-reset-hints" disabled>Uită mapările cabinetului</button><p class="mini" id="ai-reset-status" role="status"></p><p class="mini">Prelucrarea fișierului are loc pe dispozitiv. Doar rândurile confirmate (denumire, CUI și email opțional) și, cu acordul tău, amprentele anteturilor și mapările sunt trimise la Harvest. Nu se transmit fișierele către un serviciu AI extern.</p>'+(pilot?'<div class="notice">Pilot: exclusiv date fictive sau anonimizate, cel mult '+PILOT.clients+' firme; emailurile nu sunt importate.</div>':'')+'<p class="mini">Backupurile proprietare, fișierele XLS vechi și SQL nu sunt executate. Exportă lista într-un format acceptat. Nu se importă facturi, solduri sau documente.</p></details></aside></div><div id="harvest-ai-result"></div>';
}
export function mountHarvestAI(root,{api,post,getClients,pilot,onImported,notify=()=>{}}){
 let closed=false,epoch=0,worker=null,timeout=null,tables=[],active=0,learned=[],hashes=[],mapping=emptyMapping(),reasons={},preview=[],selected=new Set(),page=0,importing=false,resetting=false,demo=false,lastSuccess='';
 const q=s=>root.querySelector(s),input=q('#harvest-ai-file'),encoding=q('#harvest-ai-encoding'),status=q('#harvest-ai-status'),error=q('#harvest-ai-error'),tableSlot=q('#harvest-ai-tables'),result=q('#harvest-ai-result'),counter=q('#harvest-ai-learned');
 if(!input||!result)return ()=>{};
 function activeNow(){return !closed&&root.isConnected}
 function setStage(index){root.dataset.controlStage=String(index);root.querySelectorAll('.harvest-ai-pills span').forEach((el,i)=>{if(i===index)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current')});const next=q('#harvest-ai-next-step');if(next)next.textContent=['Alege lista de firme pentru analiză locală.','Corectează coloanele dacă sunt necesare.','Verifică firmele propuse și selectează explicit ce imporți.'][index]}
 function stopWorker(){if(timeout!==null)clearTimeout(timeout);timeout=null;worker?.terminate();worker=null}
 async function loadHints(){
  try{const r=await api('/clients/import-hints');if(!activeNow())return;learned=r.hints??[];counter.textContent=String(learned.length);q('#ai-reset-hints').disabled=importing||resetting||!learned.length}
  catch{if(activeNow()){counter.textContent='—';learned=[];q('#ai-reset-hints').disabled=true}}
 }
 const hintsPromise=loadHints();
 function parseFile(file,chosenEncoding){
  return new Promise((resolve,reject)=>{
   const w=new Worker(new URL('./harvest-ai-worker.js',import.meta.url),{type:'module'});worker=w;
   const done=(err,value)=>{if(worker===w)stopWorker();if(err)reject(err);else resolve(value)};
   w.onmessage=({data})=>data.error?done(Error(data.error)):done(null,data.tables);
   w.onerror=()=>done(Error('Fișierul nu a putut fi citit. Exportă într-un format simplu.'));
   timeout=setTimeout(()=>done(Error('Citirea durează prea mult. Exportă un lot mai mic.')),20000);
   file.arrayBuffer().then(bytes=>{if(worker===w)w.postMessage({name:file.name,encoding:chosenEncoding,bytes},[bytes])}).catch(()=>done(Error('Fișierul nu a putut fi deschis.')));
  });
 }
 async function start(file=input.files?.[0],isDemo=false){
  if(importing||resetting)return;setStage(0);demo=isDemo;const generation=++epoch;stopWorker();tables=[];lastSuccess='';result.innerHTML='';tableSlot.innerHTML='';error.textContent='';status.textContent=file?'Analizez fișierul pe dispozitiv…':'Aștept fișierul.';if(!file)return;
  if(file.size<1||file.size>AI_IMPORT_LIMITS.bytes){status.textContent='';error.textContent='Alege un fișier de maximum 2 MB.';return}
  try{const parsed=await parseFile(file,demo?'utf-8':encoding.value);await hintsPromise;if(!activeNow()||generation!==epoch)return;
   tables=parsed;if(!tables.length)throw Error('Nu am găsit tabele.');
   status.textContent=tables.length+' tabel(e) identificat(e). Alege tabelul cu clienți.';
   tableSlot.innerHTML='<div class="field"><label for="harvest-ai-table">Tabel / foaie</label><select id="harvest-ai-table">'+tables.map((t,i)=>'<option value="'+i+'">'+esc(t.name)+' · '+t.rows.length+' rânduri</option>').join('')+'</select></div>';
   q('#harvest-ai-table').onchange=()=>chooseTable(Number(q('#harvest-ai-table').value));
   await chooseTable(0);if(demo&&activeNow())result.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  }catch(e){if(activeNow()&&generation===epoch){status.textContent='';error.textContent=e.message}}
 }
 input.onchange=()=>start();encoding.onchange=()=>{if(!demo)start()};
 q('#ai-demo').onclick=()=>{if(importing||resetting)return;input.value='';start(new File([SAGA_SAMPLE_CSV],'Harvest-demo.csv',{type:'text/csv'}),true)};
 q('#ai-sample').onclick=()=>{const url=URL.createObjectURL(new Blob([SAGA_SAMPLE_CSV],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='harvest-exemplu-fictiv.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 q('#ai-reset-hints').onclick=async()=>{
  if(importing||resetting||!learned.length||!window.confirm('Uiți toate mapările memorate ale cabinetului? Firmele și documentele rămân neschimbate. Dacă ai un tabel deschis, propunerile vor fi recalculate.'))return;
  resetting=true;q('#ai-reset-hints').disabled=true;input.disabled=true;encoding.disabled=true;const sel=q('#harvest-ai-table');if(sel)sel.disabled=true;
  ++epoch;stopWorker();result.innerHTML='';const message=q('#ai-reset-status');message.textContent='Șterg mapările memorate…';
  try{await post('/clients/import-hints/reset',{confirm:true});if(!activeNow())return;await loadHints();if(!activeNow())return;message.textContent=learned.length?'Alte mapări au fost confirmate între timp.':'Mapările au fost uitate. Firmele nu s-au modificat.';notify(message.textContent)}
  catch(e){if(activeNow())message.textContent=e.message}
  finally{resetting=false;if(activeNow()){input.disabled=false;encoding.disabled=false;if(sel&&sel.isConnected)sel.disabled=false;q('#ai-reset-hints').disabled=!learned.length;if(tables.length)await chooseTable(active);else status.textContent='Alege un fișier sau exemplul.'}}
 };
 async function chooseTable(index){
  if(importing||resetting)return;const generation=++epoch;active=index;result.innerHTML='<p class="mini">Harvest AI verifică anteturile și formatele…</p>';selected.clear();page=0;error.textContent='';
  const t=tables[index];if(!t)return;
  try{const s=await suggestClientMapping(t,demo?[]:learned);if(!activeNow()||generation!==epoch)return;mapping={...s.mapping};reasons=s.reasons;hashes=s.hashes;setStage(1);drawMapping();calculate(true)}
  catch(e){if(activeNow()&&generation===epoch){result.innerHTML='';error.textContent=e.message}}
 }
 function drawMapping(){
  const t=tables[active];
  result.innerHTML='<section class="card harvest-ai-mapping"><h2>2. Confirmă maparea sugerată</h2><p class="muted">Harvest AI a analizat anteturile și exemplele. Confirmă sau corectează fiecare coloană; câmpurile nemapate sunt ignorate.</p><div class="harvest-ai-field-grid">'+AI_FIELDS.map(field=>'<div class="field"><label for="ai-field-'+field+'">'+AI_FIELD_LABELS[field]+'</label><select id="ai-field-'+field+'" data-ai-field="'+field+'"'+((pilot||demo)&&field==='email'?' disabled':'')+'><option value="">'+(field==='email'?'Nu importa':'Alege coloana')+'</option>'+t.headers.map((h,i)=>'<option value="'+i+'" '+(mapping[field]===i?'selected':'')+'>'+esc(h)+'</option>').join('')+'</select><p class="mini" id="ai-reason-'+field+'">'+esc((pilot||demo)&&field==='email'?(demo?'Emailurile sunt ignorate în exemplu.':'Emailurile sunt ignorate în pilot.'):reasons[field]??'Verifică și alege manual.')+'</p></div>').join('')+'</div><details class="control-optional"><summary>Exemple din coloanele selectate</summary><div id="harvest-ai-samples" class="mini"></div></details><div id="harvest-ai-preview"></div></section>';
  if(pilot||demo){mapping.email=null;const el=q('#ai-field-email');el.value=''}
  for(const field of AI_FIELDS){const el=q('#ai-field-'+field);el.onchange=()=>{mapping[field]=el.value===''?null:Number(el.value);q('#ai-reason-'+field).textContent='Alegere manuală — verifică exemplele.';calculate(true)}}
 }
 function capacity(){return Math.max(0,Math.min(CLIENT_IMPORT_LIMIT,pilot?PILOT.clients-getClients().length:CLIENT_IMPORT_LIMIT))}
 function calculate(reset){
  const t=tables[active],slot=q('#harvest-ai-preview');if(!slot)return;
  q('#harvest-ai-samples').innerHTML=AI_FIELDS.filter(f=>mapping[f]!==null).map(f=>'<div><b>'+AI_FIELD_LABELS[f]+':</b> '+esc(t.rows.slice(0,3).map(r=>r[mapping[f]]||'—').join(' · '))+'</div>').join('');
  if(!validateMapping(mapping,t.headers)){setStage(1);preview=[];selected.clear();slot.innerHTML='<p class="notice">Alege două coloane distincte pentru Denumire și CUI înainte de previzualizare.</p>';return}
  try{preview=mappedClientRows(t,mapping,demo?[]:getClients(),pilot||demo)}catch(e){slot.innerHTML='<p class="error">'+esc(e.message)+'</p>';return}
  if(reset){selected=new Set(preview.filter(x=>!x.errors.length).slice(0,capacity()).map(x=>x.index));page=0;}
  setStage(2);drawPreview();
 }
 function drawPreview(){
  const slot=q('#harvest-ai-preview');if(!slot)return;
  if(demo){slot.innerHTML='<div class="notice">Exemplu fictiv · doar previzualizare. Nu se salvează firme, documente sau mapări.</div><div class="task-list">'+preview.map(r=>'<div class="task-row"><div class="task-main"><b>'+esc(r.name)+'</b><p class="mini">CUI demonstrativ: '+esc(r.cui)+'</p>'+(r.errors.length?'<p class="error">'+esc(r.errors.join(' '))+'</p>':'')+'</div><span class="pill '+(r.errors.length?'red':'green')+'">'+(r.errors.length?'Exclus':'Valid ca format')+'</span></div>').join('')+'</div><button class="btn secondary" type="button" id="ai-own-file">Alege fișierul tău</button>';q('#ai-own-file').onclick=()=>input.click();return}
  const valid=preview.filter(r=>!r.errors.length).length,invalid=preview.length-valid,cap=capacity(),start=page*PER_PAGE;
  slot.innerHTML='<div class="harvest-ai-preview-head"><h2>3. Verifică și importă</h2>'+(lastSuccess?'<div class="harvest-ai-success" role="status"><b>✓ '+esc(lastSuccess)+'</b><button class="btn secondary small" type="button" data-act="nav:clients">Vezi firmele</button></div>':'')+'<p class="muted">'+preview.length+' rânduri · '+valid+' valide · '+invalid+' excluse. Maximum '+cap+' firme în lotul curent; datele existente nu sunt suprascrise.</p><div class="flex"><button type="button" class="btn secondary small" id="ai-select-batch">Selectează următorul lot</button><button type="button" class="btn secondary small" id="ai-clear">Deselectează</button></div></div><form id="ai-import-form"><div class="task-list harvest-ai-row-list">'+preview.slice(start,start+PER_PAGE).map(r=>'<label class="task-row harvest-ai-row"><input type="checkbox" data-ai-row="'+r.index+'" '+(selected.has(r.index)?'checked':'')+(r.errors.length?' disabled':'')+'><div class="task-main"><b>'+esc(r.name||'Fără denumire')+'</b><p class="mini">CUI: '+esc(r.cui||'—')+(!pilot&&r.email?' · '+esc(r.email):'')+'</p>'+(r.errors.length?'<p class="error">'+esc(r.errors.join(' '))+'</p>':'')+'</div><span class="pill '+(r.errors.length?'red':'green')+'">'+(r.errors.length?'Exclus':'Valid')+'</span></label>').join('')+'</div><div class="flex harvest-ai-pager"><button type="button" class="btn secondary small" id="ai-prev" '+(!page?'disabled':'')+'>Înapoi</button><span class="mini">Pagina '+(page+1)+' / '+Math.max(1,Math.ceil(preview.length/PER_PAGE))+'</span><button type="button" class="btn secondary small" id="ai-next" '+(start+PER_PAGE>=preview.length?'disabled':'')+'>Înainte</button></div><p class="mini" id="ai-selection"></p><label class="flex mini"><input type="checkbox" name="learn"> Reține maparea aprobată pentru fișierele viitoare (numai amprentele anteturilor și câmpurile alese, fără valorile clienților).</label><label class="flex mini"><input type="checkbox" name="confirm" required> Confirm importul rândurilor selectate și verificarea denumirii, CUI și a emailului opțional. Nu se modifică firme existente.</label><p class="error" id="ai-submit-error" role="alert"></p><button class="btn" id="ai-submit" type="submit">Importă lotul confirmat</button></form>';
  const form=q('#ai-import-form');const count=()=>{q('#ai-selection').textContent=selected.size+' firme selectate · '+(preview.length-selected.size)+' neincluse în lot.';q('#ai-submit').disabled=importing||!selected.size||selected.size>cap||!form.elements.confirm.checked;};
  form.querySelectorAll('[data-ai-row]').forEach(el=>el.onchange=()=>{const i=Number(el.dataset.aiRow);if(el.checked){if(selected.size>=cap){el.checked=false;q('#ai-submit-error').textContent='Limita lotului a fost atinsă.';}else selected.add(i)}else selected.delete(i);count()});
  q('#ai-select-batch').onclick=()=>{selected=new Set(preview.filter(r=>!r.errors.length).slice(0,cap).map(r=>r.index));page=0;drawPreview()};q('#ai-clear').onclick=()=>{selected.clear();drawPreview()};
  q('#ai-prev').onclick=()=>{if(page>0){page--;drawPreview()}};q('#ai-next').onclick=()=>{if(start+PER_PAGE<preview.length){page++;drawPreview()}};
  form.elements.confirm.onchange=count;count();
  form.onsubmit=async e=>{
   e.preventDefault();if(demo||resetting||importing||!form.elements.confirm.checked||selected.size<1||selected.size>cap)return;
   const rows=preview.filter(r=>selected.has(r.index)&&!r.errors.length).map(r=>({name:r.name,cui:r.cui,email:r.email}));if(rows.length!==selected.size)return;
   const learn=form.elements.learn.checked?learningHints(hashes,mapping):[];
   importing=true;q('#ai-reset-hints').disabled=true;root.querySelectorAll('input,select,#ai-import-form button').forEach(el=>{el.disabled=true});q('#ai-submit-error').textContent='';
   try{const r=await post('/clients/import',{rows,confirm:true,...(learn.length?{learn,confirm_learning:true}:{})});
    if(!activeNow())return;
    lastSuccess=r.imported+' firme importate cu succes.';status.textContent=lastSuccess+(r.learned_total!==undefined?' Mapări memorate: '+r.learned_total+'.':'');notify(lastSuccess);
    if(r.learned_total!==undefined)counter.textContent=String(r.learned_total);
    const refreshed=await onImported();if(!activeNow())return;
    if(!refreshed){result.innerHTML='<p class="notice">Importul a reușit. Reîncarcă pagina pentru a actualiza lista înainte de alt import.</p>';return}
    importing=false;selected.clear();page=0;drawMapping();calculate(true);await loadHints();
   }catch(ex){if(activeNow()){q('#ai-submit-error').textContent=ex.message;importing=false;drawMapping();calculate(false);const err=q('#ai-submit-error');if(err)err.textContent=ex.message}}
   finally{importing=false;if(activeNow()){q('#ai-reset-hints').disabled=!learned.length;input.disabled=false;encoding.disabled=false;const sel=q('#harvest-ai-table');if(sel)sel.disabled=false}}
  };
 }
 return ()=>{closed=true;epoch++;stopWorker();tables=[];preview=[];selected.clear();};
}
