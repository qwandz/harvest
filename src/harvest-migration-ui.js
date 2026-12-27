import {MIGRATION_ROLES,MIGRATION_FIELDS,suggestMigrationTable,validateMigrationMapping,previewMigration} from './harvest-migration-model.js';
import {AI_FIELDS,suggestClientMapping,headerFingerprint,learningHints} from './harvest-ai.js';
import {CLIENT_IMPORT_LIMIT} from './client-import.js';
import {PILOT} from './plans.js';
// All source tables and relations stay in this mounted screen. Only a chosen,
// confirmed batch of cabinet firms can reach the existing client import endpoint.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const ROLE_LABELS={cabinet_client:'Firme administrate de cabinet',counterparty:'Terți / parteneri comerciali',expense:'Cheltuieli / intrări',invoice:'Facturi (antet sau linii)',payment:'Încasări / plăți',unknown:'Necunoscut / neclasificat'};
export const FIELD_LABELS={id:'Cheie internă a sursei',name:'Denumire',cui:'CUI / CIF',email:'Email opțional',client_ref:'Referință firmă administrată',counterparty_ref:'Referință terț',invoice_ref:'Referință factură',number:'Număr factură',reference:'Document / referință',date:'Dată din sursă',amount:'Sumă din sursă',currency:'Monedă din sursă',status:'Stare textuală din sursă',source_status:'Stare textuală din sursă'};
const LINK_LABELS={resolved:'Legătură textuală unică',missing_reference:'Referință lipsă',target_unselected:'Tabel țintă neales',target_invalid:'Țintă neconfirmată sau incompatibilă',not_found:'Cheie negăsită',ambiguous:'Cheie duplicată / ambiguă',unsupported_reference:'Cheie numerică / tip neacceptat',unmapped:'Coloană nemapată',wrong_scope:'Firmă / domeniu neconcordant',scope_unverified:'Domeniu neconfirmat',scope_mismatch:'Firmă / domeniu neconcordant'};
const TYPE_LABELS={text:'text original',number:'celulă numerică · verifică precizia',date:'celulă dată · verifică originalul',boolean:'valoare logică',blank:'lipsă'};
const RELATIONS={client_ref:'cabinet_client',counterparty_ref:'counterparty',invoice_ref:'invoice'};
const ROLE_OPTIONS=[['','Alege rolul'],...MIGRATION_ROLES.map(r=>[r,ROLE_LABELS[r]||r])];
const PER_PAGE=20;
const panel=(title,sub,html,id='')=>'<section class="panel"'+(id?' id="'+esc(id)+'"':'')+'><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(sub)+'</p></div></header>'+html+'</section>';
const btn=(act,label,disabled=false)=>'<button type="button" class="btn secondary small" data-migration="'+esc(act)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const opts=(pairs,value)=>pairs.map(([k,v])=>'<option value="'+esc(k)+'"'+(String(k)===String(value??'')?' selected':'')+'>'+esc(v)+'</option>').join('');
const select=(name,label,choices,value,attrs='')=>'<div class="field"><label for="migration-'+name+'">'+esc(label)+'</label><select id="migration-'+name+'" name="'+esc(name)+'" '+attrs+'>'+opts(choices,value)+'</select></div>';
const fileLabel=t=>'Fișier '+(t.file_index+1)+' · '+t.file_name+' / '+t.name;
const safeText=v=>{const s=String(v??'');return s.length>240?s.slice(0,240)+'… (prescurtat pentru afișare)':s};
const sourceValue=cell=>cell?.type==='blank'||cell?.value==null?'—':safeText(cell.value);
const textIssues=issues=>Array.isArray(issues)?issues.map(x=>typeof x==='string'?safeText(x):safeText(x?.message||x?.reason||x?.code||'Necesită verificare')).join(' · '):'';
const roleOf=c=>c?.role||'';
const targetChoices=(tables,configs,field,current)=>[['','Fără țintă — nelegat'],...tables.filter(t=>t.id!==current&&configs[t.id]?.role===RELATIONS[field]).map(t=>[t.id,fileLabel(t)])];
const csvCell=v=>{let s=String(v??'');if(typeof v!=='number'&&(/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s)))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
export function migrationManifest(tables,configs,analysis){
 const rows=[['Raport local de verificare – fără efect contabil'],['Fișier index','Fișier','Tabel','Record sursă','Rol confirmat','Mapări','Referințe (doar stare)','Observații']];
 for(const t of tables){const c=configs[t.id],p=analysis?.tables?.find(x=>x.id===t.id),map=c?.confirmed?Object.entries(c.mapping||{}).filter(([,i])=>Number.isInteger(i)).map(([k,i])=>k+': '+t.headers[i]).join(' | '):'Nerevizuit';
  for(const raw of t.rows){const x=p?.rows?.find(r=>r.record===raw.record);rows.push([t.file_index+1,t.file_name,t.name,raw.record,c?.confirmed?ROLE_LABELS[c.role]:'Nerevizuit',map,x?Object.entries(x.relationships||{}).map(([k,v])=>k+': '+(LINK_LABELS[v.status]||v.status)).join(' | '):'',x?textIssues(x.issues):'Necunoscut / fără import']);}
 }
 return '\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n');
}
const demoSources=[
 ['societati.csv','id;denumire;cui\nF-01;Cabinet Demo Alpha SRL;12345678\nF-02;Cabinet Demo Beta SRL;23456789\n'],
 ['terti.csv','id;denumire;cui\nP-01;Partener fictiv SRL;34567890\n'],
 ['cheltuieli.csv','id;client_ref;counterparty_ref;reference;date;amount;currency;status\nE-01;F-01;P-01;BON-01;2026-01-03;125,50;RON;înregistrat\nE-02;F-99;P-01;BON-02;2026-01-04;10,20;RON;neclar\n'],
 ['facturi.csv','id;client_ref;counterparty_ref;number;date;amount;currency;status\nI-01;F-01;P-01;INV-01;2026-01-05;350,25;RON;stare sursă\n'],
 ['plati.csv','id;client_ref;invoice_ref;date;amount;currency;status\nPAY-01;F-01;I-01;2026-01-10;50,25;RON;parțial din sursă\nPAY-02;F-02;I-99;2026-01-11;10,00;EUR;necunoscut\n'],
 ['necunoscut.csv','cod;descriere\nX-01;Valoare demonstrativă\n']
];
export function migrationPage(pilot=false){
 return '<div class="intel-header"><span class="eyebrow">HARVEST AI · MIGRARE ASISTATĂ</span><h2>Înțelege exporturile contabile</h2><p>Analizează împreună listele de firme, terți, cheltuieli, facturi și plăți. Confirmă ce reprezintă fiecare tabel și verifică legăturile după cheile explicite.</p><div class="intel-actions"><button type="button" class="btn secondary" data-act="nav:harvest-ai">Înapoi la Harvest AI</button></div></div>'+
 panel('1. Alege exporturile','Analiză locală în browser. Fișierele nu sunt încărcate la server.','<div class="section"><label class="harvest-ai-file" for="migration-files"><strong>＋ Alege unul sau mai multe fișiere</strong><small>CSV, TSV, JSON cu liste plate, XLSX fără formule · maximum 8 fișiere, 6 MB total, 20 tabele, 2.000 rânduri total, 500/tabel, 64 coloane/tabel</small><input id="migration-files" type="file" multiple accept=".csv,.tsv,.json,.xlsx"></label>'+select('encoding','Codificare text',[['utf-8','UTF-8'],['windows-1250','Windows-1250']],'utf-8')+'<p class="notice">Nu deschidem backupuri, DBF, SQLite, SQL, XML sau arhive brute în această analiză. În SAGA C exportă ecranele necesare ca CSV; convertește XLS vechi local în XLSX. Nu folosi convertoare online. Manualul SAGA distinge exporturile de ecran de transferul DBF; asocierile facturi/plăți pot lipsi. <a href="https://manual.sagasoft.ro/sagac/topic-5-consideratii-generale.html" target="_blank" rel="noopener">Manual SAGA – export de ecran ↗</a>.</p><p class="mini">Alege numai exporturi din același set de date logic; dacă sunt din firme sau baze diferite, analizează loturi separate. Elimină parole, CNP, date bancare și coloane care nu sunt necesare. Exportă CUI-urile și cheile interne ca text; cheile numerice nu confirmă identitatea.</p>'+(pilot?'<p class="notice">Pilot: numai exemple fictive sau date anonimizate. Maximum '+PILOT.clients+' firme de test, fără emailuri.</p>':'')+'<div class="flex">'+btn('analyze','Analizează local')+btn('demo','Încearcă setul fictiv')+btn('clear','Șterge analiza locală')+'</div><p id="migration-status" class="mini" role="status"></p><p id="migration-error" class="error" role="alert"></p></div>')+
 '<div id="migration-result"></div>';
}
export function migrationTableList(tables,configs,active,analysis){
 return panel('2. Inventarul tabelelor','Rolurile sunt propuneri, nu identificări certe. Confirmă separat fiecare tabel.','<div class="section"><p class="notice">Firmele administrate de cabinet sunt diferite de clienții sau furnizorii comerciali ai unei firme. Alege primul rol numai dacă ai verificat această diferență. Nicio cheie nu este potrivită după denumire sau sumă.</p></div><div class="task-list">'+tables.map(t=>{const c=configs[t.id],p=analysis?.tables?.find(x=>x.id===t.id);return '<div class="task-row"><div class="task-main"><span class="pill '+(c?.confirmed?'':'amber')+'">'+(c?.confirmed?'Rol confirmat':'De revizuit')+'</span><h3>'+esc(fileLabel(t))+'</h3><p class="mini">'+t.rows.length+' rânduri · '+t.headers.length+' coloane · '+esc(ROLE_LABELS[c?.role]||'Rol necunoscut')+'</p>'+(c?.reason?'<p class="mini">'+esc(c.reason)+'</p>':'')+(p?.errors?.length?'<p class="mini">'+esc(textIssues(p.errors))+'</p>':'')+'</div>'+btn('table:'+t.id,t.id===active?'Tabel deschis':'Revizuiește',t.id===active)+'</div>'}).join('')+'</div><div class="section">'+btn('manifest','Descarcă inventarul local CSV')+'<p class="mini">Raportul cuprinde proveniența, rolul, maparea și stările legăturilor; fără valorile financiare sau datele din celule. Se descarcă doar pe dispozitiv.</p></div>');
}
function mappingHTML(t,c,tables,configs,pilot,demo){
 const fields=MIGRATION_FIELDS[c.role]||[],checked=c.confirmed?' checked':'';
 return panel('3. Verifică rolul și coloanele',fileLabel(t),' <form id="migration-map-form" class="section">'+select('role','Rolul tabelului',ROLE_OPTIONS,c.role||'')+
 '<div class="harvest-ai-field-grid">'+fields.map(field=>select('field-'+field,FIELD_LABELS[field]||field,[['','Nemapat'],...t.headers.map((h,i)=>[i,h])],c.mapping?.[field],(field==='email'&&(pilot||demo))?' disabled':'')+(c.reasons?.[field]?'<p class="mini">'+esc(c.reasons[field])+'</p>':'')).join('')+'</div>'+
 Object.keys(RELATIONS).filter(field=>fields.includes(field)&&Number.isInteger(c.mapping?.[field])).map(field=>select('target-'+field,'Tabel țintă · '+FIELD_LABELS[field],targetChoices(tables,configs,field,t.id),c.targets?.[field])).join('')+
 '<p class="mini">Coloanele nemapate nu sunt interpretate. Cheile sunt text exact, în tabelul ales explicit; cheile duplicate, numerice sau lipsă nu confirmă identitatea. Sumele/datele/stările sunt valori sursă, nu calcule, validări fiscale, scadențe sau dovezi de plată.</p>'+
 (c.role==='cabinet_client'?'<p class="notice">Confirmă numai firmele administrate de cabinet, nu terții comerciali din contabilitatea unei firme. Emailurile sunt opționale; pilotul nu importă emailuri.</p>':'<p class="notice">Tabelele financiare, terții și tipurile necunoscute rămân numai în analiza locală, chiar dacă rolul și coloanele sunt confirmate.</p>')+
 '<label class="flex mini"><input type="checkbox" name="confirmed"'+checked+' required> Confirm că rolul tabelului, coloanele și eventualele ținte selectate sunt corecte pentru acest export.</label><p class="error" role="alert" data-map-error></p><button class="btn">'+(c.confirmed?'Reconfirmă maparea':'Confirmă maparea')+'</button></form>','migration-mapping');
}
function rowPreview(t,x,tables){
 const fields=Object.entries(x.fields||{}).map(([k,v])=>'<p class="mini"><b>'+esc(FIELD_LABELS[k]||k)+':</b> '+esc(sourceValue(v))+' <small>('+esc(TYPE_LABELS[v.type]||v.precision||'tip neclar')+')</small></p>').join('');
 const links=Object.entries(x.relationships||{}).map(([k,v])=>{const target=tables.find(a=>a.id===v.target_table_id);return '<p class="mini"><b>'+esc(FIELD_LABELS[k]||k)+':</b> '+esc(LINK_LABELS[v.status]||v.status)+(target?' · '+esc(fileLabel(target)):'')+(v.target_row_index!=null?' · record '+esc(v.target_row_index):'')+'</p>'}).join('');
 return '<div class="task-row"><div class="task-main"><h3>Record sursă '+esc(x.record??x.index)+'</h3><p class="mini">'+esc(fileLabel(t))+'</p>'+fields+links+(x.issues?.length?'<p class="notice">'+esc(textIssues(x.issues))+'</p>':'')+'</div><span class="pill amber">Doar previzualizare</span></div>';
}
function renderPreview(t,c,analysis,tables,page,chosen,cap,pilot,demo,lastSuccess){
 if(!c.confirmed)return panel('4. Previzualizarea rândurilor','Rolul și maparea nu sunt confirmate.','<p class="empty">Confirmă maparea ca să vezi interpretarea și legăturile propuse. '+t.rows.length+' rânduri rămân neimportate.</p>');
 const p=analysis?.tables?.find(x=>x.id===t.id),rows=p?.rows||[],clientRows=(analysis?.client_rows||[]).filter(r=>r.table_id===t.id),eligible=new Set((analysis?.eligible_clients||[]).filter(r=>r.table_id===t.id).map(r=>r.index)),isClient=c.role==='cabinet_client',list=isClient?clientRows:rows,start=page*PER_PAGE,shown=list.slice(start,start+PER_PAGE),pages=Math.max(1,Math.ceil(list.length/PER_PAGE));
 const pageBar='<div class="section flex">'+btn('prev','Înapoi',page===0)+btn('next','Înainte',page+1>=pages)+' <span class="mini">Pagina '+(page+1)+' / '+pages+' · '+list.length+' rânduri</span></div>';
 const intro='<div class="section">'+(lastSuccess?'<p class="notice" role="status">'+esc(lastSuccess)+'</p>':'')+(p?.errors?.length?'<p class="notice">'+esc(textIssues(p.errors))+'</p>':'')+'<p class="mini">Tabel sursă: '+esc(fileLabel(t))+' · '+t.rows.length+' rânduri. Record = poziție logică în export, nu identificator contabil.</p></div>';
 if(!isClient)return panel('4. Previzualizare locală · '+ROLE_LABELS[c.role],'Nu se salvează înregistrări contabile, plăți, terți, facturi sau cheltuieli.',intro+'<div class="task-list">'+(shown.length?shown.map(x=>rowPreview(t,x,tables)).join(''):'<p class="empty">Nicio interpretare disponibilă. Tabelul rămâne neimportat.</p>')+'</div>'+pageBar);
 const items=shown.map(x=>'<label class="task-row harvest-ai-row"><input type="checkbox" data-migration-row="'+esc(x.index)+'" '+(chosen.has(x.index)?'checked':'')+' '+(!eligible.has(x.index)||demo?'disabled':'')+'><div class="task-main"><h3>'+esc(x.name||'Fără denumire')+'</h3><p class="mini">CUI '+esc(x.cui||'—')+(!pilot&&!demo&&x.email?' · '+esc(x.email):'')+' · Record sursă '+esc(x.record)+' · '+esc(fileLabel(t))+'</p>'+(x.errors?.length?'<p class="error">'+esc(textIssues(x.errors))+'</p>':'')+'</div><span class="pill '+(eligible.has(x.index)?'':'amber')+'">'+(eligible.has(x.index)?'Eligibil ca format':'Exclus')+'</span></label>').join('');
 return panel('4. Firme din portofoliul cabinetului','Numai firmele selectate explicit pot fi importate; datele existente nu se suprascriu.',intro+'<div class="section"><p class="notice">'+(demo?'Exemplu fictiv: nicio firmă sau mapare nu va fi salvată.':'Eligibilitatea este doar verificare de format și dubluri, nu validare fiscală. Confirmă că aceste firme aparțin portofoliului cabinetului.')+'</p><p class="mini">'+eligible.size+' eligibile · '+(clientRows.length-eligible.size)+' excluse · maximum '+cap+' în lot.</p><div class="flex">'+btn('select-batch','Selectează lotul eligibil',demo||!cap||!eligible.size)+btn('deselect','Deselectează',demo||!chosen.size)+'</div></div><form id="migration-import-form"><div class="task-list">'+items+'</div>'+pageBar+'<div class="section"><p class="mini" id="migration-selection">'+chosen.size+' firme selectate</p><label class="flex mini"><input type="checkbox" name="learn" '+(demo?'disabled':'')+'> Reține maparea acestor firme numai în cabinet (amprente de antet și câmpuri; fără valori sau fișiere).</label><label class="flex mini"><input type="checkbox" name="confirm" required '+(demo?'disabled':'')+'> Confirm importul exclusiv al firmelor selectate, după verificare; nu se importă terți, documente, sume sau legături contabile.</label><p class="error" data-import-error role="alert"></p><button class="btn" id="migration-import-submit" '+(demo||!chosen.size?'disabled':'')+'>Importă firmele confirmate</button></div></form>');
}
export function mountMigration(root,{api,post,getClients,pilot,notify,onImported}){
 root.innerHTML=migrationPage(pilot);const q=s=>root.querySelector(s);let disposed=false,generation=0,worker=null,timeout=null,tables=[],configs={},active='',analysis=null,page=0,chosen=new Set(),demo=false,importing=false,lastSuccess='',learned=[];
 const live=()=>!disposed&&root.isConnected;
 const capacity=()=>Math.max(0,Math.min(CLIENT_IMPORT_LIMIT,pilot?PILOT.clients-getClients().length:CLIENT_IMPORT_LIMIT));
 const loadHints=async()=>{try{const r=await api('/clients/import-hints');if(live())learned=r.hints||[]}catch{}};
 const hintsPromise=loadHints();
 function stop(){if(timeout!==null)clearTimeout(timeout);timeout=null;worker?.terminate();worker=null}
 function resetResult(){tables=[];configs={};active='';analysis=null;chosen.clear();page=0;lastSuccess='';q('#migration-result').innerHTML=''}
 function error(e){if(live())q('#migration-error').textContent=e?.message||'Analiza nu a putut fi efectuată.'}
 function current(){return tables.find(t=>t.id===active)}
 function calc(){analysis=previewMigration(tables,configs,demo?[]:getClients(),pilot||demo)}
 function draw(){if(!live()||!tables.length)return;const t=current(),c=configs[active];if(!t||!c)return;calc();q('#migration-result').innerHTML=migrationTableList(tables,configs,active,analysis)+mappingHTML(t,c,tables,configs,pilot,demo)+renderPreview(t,c,analysis,tables,page,chosen,capacity(),pilot,demo,lastSuccess)}
 const controls=disabled=>{root.querySelectorAll('input,select,button[data-migration],#migration-map-form button,#migration-import-form button').forEach(el=>{el.disabled=disabled})};
 async function start(files,isDemo=false){
  if(importing)return;const n=++generation;stop();resetResult();demo=isDemo;q('#migration-error').textContent='';q('#migration-status').textContent='Analizez local exporturile…';
  if(!files.length||files.length>8||files.some(f=>f.size<1||f.size>2_000_000)||files.reduce((n,f)=>n+f.size,0)>6_000_000){error(Error('Alege 1–8 fișiere, maximum 2 MB fiecare și 6 MB în total.'));q('#migration-status').textContent='';return}
  try{const inputs=await Promise.all(files.map(async f=>({name:f.name,bytes:await f.arrayBuffer()})));if(!live()||n!==generation)return;
   const result=await new Promise((resolve,reject)=>{const w=new Worker(new URL('./harvest-migration-worker.js',import.meta.url),{type:'module'});worker=w;const done=(e,v)=>{if(worker===w)stop();e?reject(e):resolve(v)};w.onmessage=({data})=>data.error?done(Error(data.error)):done(null,data);w.onerror=()=>done(Error('Citirea nu a reușit. Exportă un format simplu.'));timeout=setTimeout(()=>done(Error('Analiza durează prea mult; alege loturi mai mici.')),25000);w.postMessage({files:inputs,encoding:isDemo?'utf-8':q('#migration-encoding').value},inputs.map(x=>x.bytes))});
   await hintsPromise;if(!live()||n!==generation)return;const nextTables=result.tables,nextConfigs={};
   for(const t of nextTables){const s=await suggestMigrationTable(t),mapping={...s.mapping},reasons={...s.reasons};
    if(s.role==='cabinet_client'&&!isDemo&&learned.length){const textOnly={...t,rows:t.rows.map(r=>r.cells.map(c=>c.type==='text'?c.value:''))},v=await suggestClientMapping(textOnly,learned);for(const f of AI_FIELDS)if(v.reasons[f]?.startsWith('Învățat')&&Number.isInteger(v.mapping[f])){mapping[f]=v.mapping[f];reasons[f]=v.reasons[f]}}
    if(pilot||isDemo)mapping.email=null;nextConfigs[t.id]={role:s.role||'',confirmed:false,mapping,reasons,reason:s.reason,targets:{}}}
   if(!live()||n!==generation)return;tables=nextTables;configs=nextConfigs;active=tables[0]?.id;if(!active)throw Error('Nu există tabele cu date.');q('#migration-status').textContent=result.stats.files+' fișiere · '+result.stats.tables+' tabele · '+result.stats.rows+' rânduri. '+(demo?'Exemplu fictiv, fără salvare.':'Confirmă fiecare rol separat.');draw();
  }catch(e){if(live()&&n===generation){resetResult();q('#migration-status').textContent='';error(e)}}
 }
 function invalidate(){configs[active].confirmed=false;chosen.clear();page=0;lastSuccess=''}
 const change=e=>{if(importing)return;if(['migration-files','migration-encoding'].includes(e.target.id)){++generation;stop();resetResult();demo=false;q('#migration-status').textContent='Selecția a fost modificată. Pornește analiza locală.';q('#migration-error').textContent='';return}const name=e.target.name,v=e.target.value,t=current(),c=configs[active];if(!t||!c)return;
  if(name==='role'){c.role=v;c.mapping={};c.reasons={};c.targets={};const suggested=suggestMigrationTable(t);if(suggested.role===v){c.mapping={...suggested.mapping};c.reasons={...suggested.reasons}}if(pilot||demo)c.mapping.email=null;invalidate();draw();return}
  if(name==='confirmed'&&!e.target.checked){invalidate();draw();return}
  if(name.startsWith('field-')){c.mapping[name.slice(6)]=v===''?null:Number(v);invalidate();draw();return}
  if(name.startsWith('target-')){c.targets[name.slice(7)]=v||null;invalidate();draw();return}
  if(e.target.hasAttribute('data-migration-row')){const x=Number(e.target.dataset.migrationRow),ok=(analysis.eligible_clients||[]).some(r=>r.table_id===active&&r.index===x);if(e.target.checked&&ok&&chosen.size<capacity())chosen.add(x);else{chosen.delete(x);e.target.checked=false}q('#migration-selection').textContent=chosen.size+' firme selectate';const b=q('#migration-import-submit');if(b)b.disabled=!chosen.size;return}
 };
 const submit=async e=>{const f=e.target;e.preventDefault();if(importing)return;const t=current(),c=configs[active];if(!t||!c)return;
  if(f.id==='migration-map-form'){if(!f.elements.confirmed.checked)return;const v=validateMigrationMapping(t,{...c,confirmed:true});if(!v.valid){f.querySelector('[data-map-error]').textContent=textIssues(v.errors);return}c.confirmed=true;chosen.clear();page=0;draw();return}
  if(f.id!=='migration-import-form'||demo||!f.elements.confirm.checked||c.role!=='cabinet_client'||!c.confirmed||!chosen.size||chosen.size>capacity())return;
  calc();const rows=(analysis.eligible_clients||[]).filter(r=>r.table_id===active&&chosen.has(r.index));if(rows.length!==chosen.size){f.querySelector('[data-import-error]').textContent='Selecția s-a modificat. Verifică din nou rândurile.';return}
  importing=true;const n=generation,remember=f.elements.learn.checked;controls(true);
  try{const learn=remember?learningHints(await Promise.all(t.headers.map(headerFingerprint)),c.mapping):[];if(!live()||n!==generation)return;
   const result=await post('/clients/import',{confirm:true,rows:rows.map(r=>({name:r.name,cui:r.cui,email:pilot?'':r.email||''})),...(learn.length?{learn,confirm_learning:true}:{})});
   if(!live()||n!==generation)return;lastSuccess=result.imported+' firme importate. Fișierele și tabelele financiare nu au fost salvate.';notify(lastSuccess);
   if(!await onImported()){resetResult();q('#migration-status').textContent='Importul a reușit. Reîncarcă pagina înainte de alt import.';return}
   chosen.clear();page=0;draw();
  }catch(e){if(live()){const x=q('[data-import-error]');if(x)x.textContent=e.message}}
  finally{importing=false;if(live()){q('#migration-files').disabled=false;q('#migration-encoding').disabled=false;for(const act of ['analyze','demo','clear'])q('[data-migration="'+act+'"]').disabled=false;const p=q('#migration-result');if(p?.innerHTML){const old=q('[data-import-error]')?.textContent;draw();if(old&&q('[data-import-error]'))q('[data-import-error]').textContent=old}else controls(false)}}
 };
 const click=e=>{const b=e.target.closest('[data-migration]');if(!b||b.disabled||!root.contains(b)||importing)return;const [act,id]=b.dataset.migration.split(':');
  if(act==='analyze'){void start([...q('#migration-files').files]);return}
  if(act==='demo'){q('#migration-files').value='';void start(demoSources.map(([name,text])=>new File([text],name,{type:'text/csv'})),true);return}
  if(act==='clear'){++generation;stop();resetResult();q('#migration-files').value='';q('#migration-status').textContent='Analiza locală a fost ștearsă.';q('#migration-error').textContent='';return}
  if(act==='table'&&configs[id]){active=id;page=0;chosen.clear();lastSuccess='';draw();root.querySelector('#migration-mapping')?.scrollIntoView({block:'start'});return}
  if(act==='manifest'){const u=URL.createObjectURL(new Blob([migrationManifest(tables,configs,analysis)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='Harvest-inventar-local.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);return}
  if(act==='prev'&&page>0){page--;draw()}else if(act==='next'){page++;draw()}else if(act==='select-batch'&&!demo){chosen=new Set((analysis.eligible_clients||[]).filter(r=>r.table_id===active).slice(0,capacity()).map(r=>r.index));page=0;draw()}else if(act==='deselect'){chosen.clear();draw()}
 };
 root.addEventListener('change',change);root.addEventListener('submit',submit);root.addEventListener('click',click);
 return ()=>{disposed=true;generation++;stop();tables=[];configs={};analysis=null;chosen.clear();root.removeEventListener('change',change);root.removeEventListener('submit',submit);root.removeEventListener('click',click)};
}
