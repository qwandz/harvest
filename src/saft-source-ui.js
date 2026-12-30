import {prepFlow,prepDisclosure,prepContext} from './fiscal-prep-flow-ui.js';
// Private, bounded D406 XML source inspection and manually reported validation
// evidence. Does not validate, submit, change declaration work or contact ANAF.
import {SAFT_SOURCE_SCHEMA_REFERENCE,SAFT_SOURCE_GUIDE} from './saft-source-model.js';
import {DECLARATION_STATES} from './declaration-forms.js';
const BASE='/saft-validation-evidence';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const shown=v=>v==null||v===''?'—':esc(v);
const statuses={no_errors_reported:'Fără erori, conform raportului declarat',warnings_reported:'Avertismente, conform raportului declarat',errors_reported:'Erori, conform raportului declarat'};
const fields={audit_file_version:'versiunea fișierului',audit_file_country:'țara fișierului',date_created:'data creării',default_currency:'moneda implicită',segment_index:'indexul segmentului',total_segments:'numărul total de segmente',registration:'identificatorul firmei',start_date:'data de început',end_date:'data de sfârșit',start_period:'perioada de început',start_year:'anul de început',end_period:'perioada de sfârșit',end_year:'anul de sfârșit',header:'antetul',company:'firma',selection_criteria:'criteriile de selecție'};
const sections={Header:'Antet',MasterFiles:'Date de bază',GeneralLedgerEntries:'Înregistrări contabile',SourceDocuments:'Documente sursă'};
const issues={
 bytes:'XML gol, prea mare sau fără flux original de octeți.',encoding:'Se acceptă numai XML UTF-8.',xml:'XML invalid, nesigur sau peste limitele inspecției.',root:'Rădăcină ori spațiu de nume SAF-T nesuportat.',namespace:'Spații de nume neuniforme sau nesuportate.',schema_test_namespace:'Spațiu de nume de test, nu sursă oficială de producție certificată.',country_not_ro:'Țara declarată în antet nu este RO.',segment_out_of_range:'Indexul segmentului depășește numărul total.',segmented_source:'Sursă segmentată. Inspecția nu confirmă existența tuturor segmentelor.',company_mismatch:'Identificatorul comparabil din sursă diferă de CUI-ul firmei selectate.',selected_company_unsupported:'CUI-ul firmei selectate nu poate fi comparat.',selected_period_unsupported:'Perioada de raportare salvată nu poate fi comparată.',ambiguous_period_mode:'Criteriile conțin simultan date calendaristice și numere de perioadă.',reversed_period:'Începutul perioadei este după sfârșit.',accounting_period_not_comparable:'Numerele perioadelor contabile nu pot fi comparate literal cu perioada salvată.',missing_period:'Criteriile nu conțin perioadă comparabilă.',period_mismatch:'Perioada comparabilă din sursă diferă de perioada salvată.'};
export function saftSourceIssueLabel(code){
 if(Object.hasOwn(issues,code))return issues[code];
 if(typeof code!=='string')return 'Diagnostic structural neclasificat.';
 for(const [prefix,label] of [['missing_','Lipsește'],['invalid_','Valoare nevalidă pentru'],['ambiguous_','Date ambigue pentru']]){
  if(code.startsWith(prefix)&&Object.hasOwn(fields,code.slice(prefix.length)))return label+' '+fields[code.slice(prefix.length)]+'.';
 }
 if(code.startsWith('duplicate_section_')&&Object.hasOwn(sections,code.slice(18)))return 'Secțiune repetată: '+sections[code.slice(18)]+'.';
 return 'Diagnostic structural neclasificat.';
}
const safeRef=(url,label)=>'<a class="btn secondary small" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>';
const btn=(act,label,disabled=false)=>'<button class="btn secondary small" type="button" data-ss-act="'+esc(act)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const panel=(title,subtitle,inner)=>'<section class="panel"><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(subtitle)+'</p></div></header><div class="section">'+inner+'</div></section>';
const opt=(entries,selected='')=>entries.map(([k,v])=>'<option value="'+esc(k)+'" '+(String(k)===String(selected)?'selected':'')+'>'+esc(v)+'</option>').join('');
const control=(id,label,html)=>'<div class="field"><label for="ss-'+esc(id)+'">'+esc(label)+'</label>'+html+'</div>';
const select=(n,label,entries,selected='')=>control(n,label,'<select id="ss-'+n+'" name="'+n+'" required>'+opt(entries,selected)+'</select>');
const input=(n,label,type='text',attrs='')=>control(n,label,'<input id="ss-'+n+'" name="'+n+'" type="'+type+'" '+attrs+'>');
const notice='<p class="notice">Inspecție structurală locală, nu validare oficială. Harvest nu decide aplicabilitatea D406, perioada, scadența sau completitudinea fișierului; nu rulează XSD, Soft J / DUK sau alte validatoare ANAF, nu depune și nu confirmă recipise ori acceptarea de către ANAF. Stările din registrul declarațiilor rămân neschimbate.</p>';
const dataPair=(label,value,cls='')=>'<dt>'+esc(label)+'</dt><dd'+(cls?' class="'+cls+'"':'')+'>'+shown(value)+'</dd>';
const comparison=(value,yes,no)=>value===true?yes:value===false?no:'Nu poate fi comparat';
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const sourceAvailable=r=>r.declaration_doc&&validHash(r.declaration_sha256)&&['prepared','submitted','accepted','rejected'].includes(r.state);
const docsLabel=x=>x.name+' · '+(x.mime==='application/pdf'?'PDF':'XML')+' · SHA-256 '+x.sha256;
export function saftSourcePageHTML(clients,initialClient=''){
 const scoped=clients.some(c=>String(c.id)===String(initialClient))?String(initialClient):'';
 return '<div class="saft-source-work"><div class="intel-header migration-workflow-hero"><span class="eyebrow">HARVEST · D406 · EVIDENȚĂ PRIVATĂ</span><h2>SAF-T · verificarea sursei și dovezi de validare</h2><p>Inspectează numai XML-ul original legat deja unei fișe D406 existente și păstrează observații manuale ale validatorului extern, separat de recipisă.</p></div><div data-ss-flow>'+prepFlow({steps:['Fișă D406','XML original','Dovadă manuală'],hint:'Alege firma și luna pentru a identifica fișa existentă.'})+'</div>'+panel('1. Identifică fișa D406 existentă','Alege explicit firma și luna de lucru; luna nu este perioada de raportare.',notice+'<details class="workflow-disclosure"><summary>Documentație ANAF și limitele inspecției</summary><div class="ss-actions">'+safeRef(SAFT_SOURCE_GUIDE,'Sursa oficială ANAF · ghid și validator D406')+safeRef(SAFT_SOURCE_SCHEMA_REFERENCE,'Referință XSD ANAF · versiune publicată')+'</div><p class="mini">Consultă pagina ANAF pentru versiunea oficială aplicabilă. Linkul XSD este o referință publicată, nu dovadă a versiunii necesare pentru fișa curentă și nu este descărcat sau rulat de Harvest. Inspecția acceptă XML UTF-8 de maximum 5.000.000 octeți, cu limite structurale; fără trunchiere.</p></details><form data-ss-form="filter"><div class="ss-fields">'+select('client','Firmă',[['','Alege firma'],...clients.map(c=>[c.id,c.name+' · CUI '+(c.cui||'—')])],scoped)+input('month','Luna de lucru','month','required min="2000-01" max="2099-12"')+'</div><button class="btn">Încarcă fișele D406</button><p class="error" role="alert" data-ss-filter-error></p></form><div data-ss-list role="region" aria-label="Fișe D406 existente"></div>')+'<div data-ss-context></div><div data-ss-inspection></div><div data-ss-evidence></div></div>';
}
export function saftLedgerControlHTML(r){
 if(!r)return '';
 const reasons={local_size_limit:'Fișierul depășește limita locală de 1 MiB pentru controalele contabile.',scope_unconfirmed:'Controlul necesită XML normal D406, firmă și perioadă calendaristică concordante, un singur segment și secțiunile contabile exacte.',local_record_limit:'Numărul de înregistrări depășește limita locală.',ambiguous_or_unsupported_structure:'Structura contabilă conține câmpuri lipsă, ambigue sau valori în afara formatului acceptat.'};
 if(r.status!=='calculated')return '<section class="ss-card"><h3>Control aritmetic al registrului contabil</h3><p class="notice ss-warning">'+esc(reasons[r.reason]||'Controlul nu a putut fi calculat.')+'</p><p class="mini">Folosește validatorul oficial pentru fișierul complet; nu se calculează totaluri parțiale.</p></section>';
 const match=(v)=>v===true?'Concordant':v===false?'Diferență':'Nedeclarat';
 const row=(label,x)=>'<tr><th scope="row">'+esc(label)+'</th><td data-label="Declarat XML">'+shown(x.declared)+'</td><td data-label="Calculat">'+shown(x.calculated)+'</td><td data-label="Diferență">'+shown(x.difference)+'</td><td data-label="Rezultat">'+esc(match(x.match))+'</td></tr>';
 const position=(x)=>'Jurnal '+x.journal+' / notă '+x.transaction+(x.line?' / linie '+x.line:'');
 const list=(title,rows,render)=>rows?.length?'<h4>'+esc(title)+'</h4><ul>'+rows.map(x=>'<li>'+esc(render(x))+'</li>').join('')+'</ul>':'';
 return '<section class="ss-card ss-ledger-control"><h3>Control aritmetic al registrului contabil · '+esc(r.currency)+'</h3><p class="mini">Calcul din octeții originali, în moneda implicită, fără rotunjiri sau date inventate. Nu este validare ANAF, declarație generată sau dovadă de completitudine.</p><div class="ss-grid"><div><dl>'+dataPair('Conturi în fișier',r.accounts)+dataPair('Jurnale în fișier',r.journals)+dataPair('Note contabile în fișier',r.transactions)+dataPair('Linii în fișier',r.lines)+'</dl></div><div><dl>'+dataPair('Sold inițial net',r.opening_net)+dataPair('Mișcare netă debit minus credit',r.journal_net)+dataPair('Sold final net',r.closing_net)+dataPair('Diferență de reconciliere netă',r.balance_difference)+'</dl></div></div><div class="ss-table-wrap"><table><thead><tr><th>Control</th><th>Declarat XML</th><th>Calculat</th><th>Diferență</th><th>Rezultat</th></tr></thead><tbody>'+row('Număr note',r.entry_count)+row('Total debit',r.total_debit)+row('Total credit',r.total_credit)+'</tbody></table></div><h4>Elemente de revizuit</h4><dl>'+dataPair('Note cu debit/credit diferite',r.unbalanced_transactions)+dataPair('Note cu dată GL în afara perioadei',r.out_of_period_transactions)+dataPair('Linii fără cont în fișierul de bază',r.unmapped_lines)+dataPair('Conturi cu diferență de sold',r.account_differences)+'</dl><p class="mini">Poziții numerotate din XML (maximum 25 per categorie), fără identificatori personali sau conținut brut.</p>'+list('Note cu diferențe',r.examples?.transactions,x=>position(x)+' · '+x.difference)+list('Linii fără cont corespondent',r.examples?.unmapped_lines,position)+list('Conturi cu diferențe',r.examples?.accounts,x=>'Contul de la poziția '+x.account+' · '+x.difference)+'</section>';
}
export function saftSourceInspectionHTML(result){
 const m=result.metadata,diags=Array.isArray(result.issues)?result.issues:[];
 const base='<p class="notice"><b>Validare oficială: nerulată.</b> Acesta este un rezultat structural limitat, nu un verdict de validitate, corectitudine sau completitudine. Identificatorul brut al firmei și conținutul XML nu sunt reproduse.</p><dl>'+dataPair('Document sursă · ID',result.document,'ss-hash')+dataPair('Revizie exactă a fișei',result.revision,'ss-hash')+dataPair('Versiune inspecție',result.model_version)+dataPair('Octeți',result.byte_length)+dataPair('SHA-256 octeți originali',result.sha256,'ss-hash')+dataPair('Spațiu de nume declarat',result.namespace,'ss-hash')+'</dl>';
 const comparisonGrid='<div class="ss-grid"><article class="ss-card"><h3>Firmă</h3><p class="'+(result.company_match===false?'ss-warning':'')+'">'+esc(comparison(result.company_match,'Identificator comparabil concordant','Identificator comparabil diferit'))+'</p><p class="mini">Comparație literală a identificatorului; nu dovadă a identității sau autenticității sursei.</p></article><article class="ss-card"><h3>Perioadă</h3><p class="'+(result.period_match===false?'ss-warning':'')+'">'+esc(comparison(result.period_match,'Valori comparabile concordante','Valori comparabile diferite'))+'</p><p class="mini">'+esc(result.period_comparison_basis==='accounting_period_numbers'?'Comparație literală a numerelor de perioadă; nu confirmă corespondența cu lunile calendaristice.':result.period_comparison_basis==='calendar_dates'?'Comparație a datelor calendaristice cu perioada salvată manual.':'Comparație indisponibilă; fără inferențe.')+'</p></article></div>';
 const details=m?'<div class="ss-grid"><article class="ss-card"><h3>Metadate structurale</h3><dl>'+dataPair('Versiune declarată',m.audit_file_version)+dataPair('Țara declarată',m.audit_file_country)+dataPair('Data creării',m.date_created)+dataPair('Moneda implicită',m.default_currency)+dataPair('Segment',m.segment_index)+dataPair('Total segmente declarat',m.total_segments)+'</dl></article><article class="ss-card"><h3>Perioada din XML</h3><dl>'+(m.period?.mode==='calendar_dates'?dataPair('Data de început',m.period.start_date)+dataPair('Data de sfârșit',m.period.end_date):m.period?.mode==='accounting_period_numbers'?dataPair('Număr perioadă de început',m.period.start_period)+dataPair('An de început',m.period.start_year)+dataPair('Număr perioadă de sfârșit',m.period.end_period)+dataPair('An de sfârșit',m.period.end_year):dataPair('Perioadă','Necunoscută sau ambiguă'))+'</dl></article><article class="ss-card"><h3>Secțiuni de nivel superior</h3><dl>'+Object.entries(sections).map(([k,label])=>dataPair(label+' · apariții',m.sections?.[k])).join('')+'</dl><p class="mini">Prezența unei secțiuni nu confirmă conținutul sau corectitudinea ei.</p></article></div>':'<p class="notice ss-warning">Nu sunt disponibile metadate structurale; inspecția nu oferă o concluzie de validitate.</p>';
 const diagnostics='<h3>Diagnostice structurale locale</h3>'+(diags.length?'<ul class="ss-warning">'+diags.map(code=>'<li>'+esc(saftSourceIssueLabel(code))+'</li>').join('')+'</ul>':'<p>Nu au fost raportate diagnostice în această inspecție limitată. Nu înseamnă validare, acceptare sau absența erorilor.</p>');
 return panel('3. Rezultatul inspecției sursei','Metadate structurale și controale aritmetice contabile distincte, fără validare fiscală.',base+comparisonGrid+details+diagnostics+saftLedgerControlHTML(result.ledger_control));
}
export function saftSourceContextHTML(r,client){
 return panel('2. Contextul exact al fișei','Identificatori din registrul de lucru existent, fără modificări.', '<div class="ss-grid"><article class="ss-card"><h3>'+esc(client?.name||'Firma selectată')+'</h3><dl>'+dataPair('CUI din evidență',client?.cui)+dataPair('Formular','D406 · SAF-T')+dataPair('Perioadă de raportare salvată',r.report_period)+dataPair('Variantă',r.variant)+dataPair('Luna de lucru',r.work_month)+dataPair('Stare manuală a fișei',DECLARATION_STATES[r.state]||'Necunoscută')+'</dl>'+prepDisclosure('Identificatori ai fișei','<dl>'+dataPair('ID fișă',r.id,'ss-hash')+dataPair('Revizie curentă',r.revision,'ss-hash')+'</dl>')+'</article><article class="ss-card"><h3>XML sursă legat deja</h3><dl>'+dataPair('Nume document',r.declaration_name)+dataPair('ID document',r.declaration_doc,'ss-hash')+dataPair('SHA-256',r.declaration_sha256,'ss-hash')+'</dl>'+(sourceAvailable(r)?'<form data-ss-form="inspect"><label class="ss-confirm"><input type="checkbox" name="confirm" required> Confirm inspecția numai a acestui document și a reviziei afișate.</label><button class="btn">Inspectează XML sursă și reconciliază contabilitatea</button><p class="error" role="alert" data-ss-inspect-error></p></form>':'<p class="notice ss-warning">XML-ul original este indisponibil ori neeligibil. Deschide registrul declarațiilor pentru a verifica legătura existentă. Nu se poate selecta alt fișier aici.</p>')+'</article><article class="ss-card"><h3>Index de depunere / recipisă · doar citire</h3><dl>'+dataPair('Index extern declarat',r.index_ref)+dataPair('Recipisă asociată manual',r.receipt_name)+dataPair('ID recipisă',r.receipt_doc,'ss-hash')+dataPair('SHA-256 recipisă',r.receipt_sha256,'ss-hash')+'</dl><p class="mini">Aceste referințe provin din registrul existent. Nu au fost consultate sau verificate în sistemul ANAF; nu sunt dovezi de validare ale XML-ului. Nu se modifică aici.</p></article></div>');
}
export function saftValidationEvidenceHTML(d){
 const r=d.record,items=d.evidence||[],docs=(d.documents||[]).filter(x=>validHash(x.sha256)&&x.sha256!==r.declaration_sha256&&x.id!==r.declaration_doc&&x.id!==r.receipt_doc&&!items.some(i=>i.validator_doc===x.id)),canWrite=sourceAvailable(r)&&items.length<30;
 const manual='<p class="notice">Separat de inspecția structurală: înregistrezi ce ai observat tu într-un raport al validatorului oficial rulat în afara Harvest. Nu interpretăm raportul, nu îl certificăm și nu verificăm dacă provine de la ANAF. Nu înregistrăm o recipisă sau o depunere aici. Documentul încărcat în Documente păstrează vizibilitatea normală; doar observația adăugată aici este privată.</p>';
 const rows=items.length?'<div class="ss-grid">'+items.map(x=>'<article class="ss-card"><span class="pill '+(x.stale?'amber':'')+'">'+esc(x.stale?'Neactuală pentru revizia / sursa curentă':'Asociată contextului curent')+'</span><h3>'+esc(statuses[x.reported_status]||'Rezultat manual necunoscut')+'</h3><dl>'+dataPair('Versiune validator declarată',x.validator_version)+dataPair('Dată observată',x.observed_date)+dataPair('Document raport',x.validator_name||'Document indisponibil')+dataPair('ID raport',x.validator_doc,'ss-hash')+dataPair('SHA-256 raport',x.validator_sha256,'ss-hash')+dataPair('Revizie fișă la consemnare',x.declaration_revision,'ss-hash')+dataPair('ID XML la consemnare',x.declaration_doc,'ss-hash')+dataPair('SHA-256 XML la consemnare',x.declaration_sha256,'ss-hash')+dataPair('Consemnată la',x.created_at)+dataPair('Observație privată',x.note,'ss-note')+'</dl><p class="mini">Raport declarat manual; nu este validare executată de Harvest și nu dovedește acceptarea.</p></article>').join('')+'</div>':'<p class="empty">Nu există observații manuale pentru această fișă.</p>';
 const pagination='<div class="ss-actions">'+btn('prev','Documente anterioare',d.page===0)+btn('next','Documente următoare',d.next==null)+'<span class="mini">Pagina '+(Number(d.page||0)+1)+' · '+esc(d.matched??0)+' documente în selecția serverului</span></div>';
 const form=canWrite?'<h3>Consemnează rezultatul observat manual</h3><p class="mini">Alege un raport PDF/XML deja încărcat de titular în Documente, diferit de XML-ul sursă și de recipisă. Nu deducem rezultatul din fișier. Raportul se poate consemna o singură dată în spațiul de lucru, fără suprascriere. Dacă sursa sau revizia se schimbă, observația veche rămâne neactuală; este necesară o nouă dovadă distinctă, nu relabelarea vechii dovezi.</p>'+pagination+(docs.length?'<form data-ss-form="manual"><div class="ss-fields">'+select('validator_doc','Document raport validator',[['','Alege documentul exact'],...docs.map(x=>[x.id,docsLabel(x)])])+input('validator_version','Versiune validator oficial folosit','text','required maxlength="80"')+input('observed_date','Dată observată în validator','date','required')+select('reported_status','Rezultat declarat manual',[['','Alege rezultatul observat'],...Object.entries(statuses)])+'</div>'+control('note','Observație privată / referință raport','<textarea id="ss-note" name="note" required maxlength="240" rows="3"></textarea>')+'<label class="ss-confirm"><input type="checkbox" name="confirm" required> Confirm că am rulat/verificat manual validatorul oficial extern pentru exact XML-ul și revizia afișate, am ales raportul distinct și consemnez rezultatul observat fără a certifica acceptarea ANAF.</label><button class="btn">Consemnează observația manuală</button><p class="error" role="alert" data-ss-manual-error></p></form>':'<p class="empty">Nu există rapoarte eligibile pe această pagină. Încarcă documentul în Documente sau consultă paginile următoare.</p>'):'<p class="notice ss-warning">Consemnarea este indisponibilă pentru sursa curentă sau limita de 30 de observații pe fișă a fost atinsă.</p>';
 return panel('4. Dovezi ale validatorului extern · manual','Observații imuabile; 30 / fișă, 1.000 / spațiu; documente eligibile 25 / pagină.',manual+form+prepDisclosure('Istoricul observațiilor · '+items.length,rows));
}
function recordList(records){
 return records.length?'<div class="task-list">'+records.map(r=>'<article class="task-row"><div class="task-main"><h3>D406 · '+esc(r.report_period)+' · '+esc(r.variant)+'</h3><p class="mini">Luna de lucru '+esc(r.work_month)+' · '+esc(DECLARATION_STATES[r.state]||'Stare necunoscută')+'</p><p class="mini">'+esc(r.declaration_name||'Nicio sursă disponibilă')+'</p></div><div class="task-controls">'+btn('open:'+r.id,'Deschide fișa D406')+'</div></article>').join('')+'</div>':'<p class="empty">Nicio fișă D406 existentă pentru această firmă și lună de lucru. Lipsa fișei nu indică lipsa obligației fiscale.</p>';
}
export function mountSaftSource(el,{api,post,clients,initialClient='',notify=()=>{}}){
 let disposed=false,epoch=0,list=[],filter=null,current=null,evidence=null,busy=false;
 const live=()=>!disposed&&el.isConnected,at=s=>el.querySelector(s);
 el.innerHTML=saftSourcePageHTML(clients,initialClient);
 const f=at('[data-ss-form="filter"]'),listEl=at('[data-ss-list]'),contextEl=at('[data-ss-context]'),inspectEl=at('[data-ss-inspection]'),evidenceEl=at('[data-ss-evidence]'),filterErr=at('[data-ss-filter-error]');
 const lock=(form,on)=>{for(const x of form.elements)x.disabled=on};
 let inspected=false;
 const flow=()=>{const x=at('[data-ss-flow]');if(x)x.innerHTML=prepFlow({steps:['Fișă D406','XML original','Dovadă manuală'],current:current?(inspected?2:1):0,hint:current?(inspected?'Consultă rezultatul și consemnează dovada externă, dacă există.':'Confirmă și inspectează originalul asociat; raportul extern rămâne separat.'):list.length?'Alege fișa D406 exactă din listă.':'Alege firma și luna pentru a identifica fișa existentă.',context:filter?prepContext(clients,filter.client,filter.month):''})};
 const clearContext=()=>{current=null;evidence=null;inspected=false;contextEl.innerHTML='';inspectEl.innerHTML='';evidenceEl.innerHTML='';flow()};
 function clearAll(){epoch++;list=[];filter=null;listEl.innerHTML='';filterErr.textContent='';clearContext()}
 function stale(e){
  epoch++;current=null;evidence=null;inspectEl.innerHTML='';evidenceEl.innerHTML='';inspected=false;flow();contextEl.innerHTML='<p class="notice ss-warning" role="alert">'+esc(e?.message||'Fișa, revizia sau documentul curent s-au modificat.')+' Reîncarcă fișele D406 și selectează din nou contextul exact.</p>';list=[];listEl.innerHTML='';
 }
 async function loadList(){
  clearAll();const n=epoch,fd=new FormData(f),client=fd.get('client'),month=fd.get('month');
  if(!clients.some(c=>String(c.id)===client)||!/^20\d\d-(0[1-9]|1[0-2])$/.test(month||'')){filterErr.textContent='Alege firma și luna de lucru explicit.';return}
  filter={client,month};listEl.innerHTML='<p role="status">Se încarcă fișele existente…</p>';lock(f,true);
  try{const d=await api('/declaration-work?'+new URLSearchParams(filter));if(!live()||n!==epoch)return;list=(d.records||[]).filter(x=>x.form_code==='D406');listEl.innerHTML=recordList(list);flow()}
  catch(e){if(live()&&n===epoch){listEl.innerHTML='';filterErr.textContent=e.message}}
  finally{if(live())lock(f,false)}
 }
 const same=(seed,r)=>r&&r.id===seed.id&&r.revision===seed.revision&&r.declaration_doc===seed.declaration_doc&&r.client_id===filter?.client;
 async function loadEvidence(seed,page=0,preserve=false){
  const n=++epoch;if(!preserve)clearContext();evidence=null;evidenceEl.innerHTML='<p role="status">Se încarcă dovezile și contextul exact…</p>';
  try{
   const d=await api(BASE+'?'+new URLSearchParams({client:filter.client,record:seed.id,page}));
   if(!live()||n!==epoch)return;
   if(!same(seed,d.record)||preserve&&current?.declaration_sha256!==d.record.declaration_sha256){stale();return}
   current=d.record;evidence=d;flow();
   if(!preserve)contextEl.innerHTML=saftSourceContextHTML(current,clients.find(c=>String(c.id)===filter.client));
   evidenceEl.innerHTML=saftValidationEvidenceHTML(d);
  }catch(e){if(live()&&n===epoch){if([404,409].includes(e.status))stale(e);else evidenceEl.innerHTML='<p class="error" role="alert">'+esc(e.message)+'</p>'}}
 }
 const change=e=>{if(f.contains(e.target))clearAll()};
 const submit=async e=>{
  const form=e.target,type=form.dataset.ssForm;if(!type||!el.contains(form))return;e.preventDefault();if(busy)return;
  if(type==='filter'){await loadList();return}
  const fd=new FormData(form);if(fd.get('confirm')!=='on'||!current||!filter)return;
  const snapshot=current,n=epoch;busy=true;lock(form,true);
  try{
   if(type==='inspect'){
    if(!sourceAvailable(snapshot))throw Error('XML-ul legat nu este disponibil pentru revizia exactă.');
    inspectEl.innerHTML='<p role="status">Se inspectează XML-ul original legat de revizia selectată…</p>';
    const r=await post('/saft-source/inspect',{client:filter.client,record:snapshot.id,revision:snapshot.revision,document:snapshot.declaration_doc,confirm:true});
    if(!live()||n!==epoch)return;
    if(r.client!==filter.client||r.record!==snapshot.id||r.revision!==snapshot.revision||r.document!==snapshot.declaration_doc||r.sha256!==snapshot.declaration_sha256||r.official_validation!=='not_run'){stale();return}
    inspectEl.innerHTML=saftSourceInspectionHTML(r);inspected=true;flow();inspectEl.querySelector('h2')?.scrollIntoView({block:'nearest'});
   }else if(type==='manual'){
    const doc=evidence?.documents?.find(x=>String(x.id)===fd.get('validator_doc'));
    if(!doc||!validHash(doc.sha256)||doc.sha256===snapshot.declaration_sha256||doc.id===snapshot.declaration_doc||doc.id===snapshot.receipt_doc||evidence.evidence.some(x=>x.validator_doc===doc.id)||!Object.hasOwn(statuses,fd.get('reported_status'))||!sourceAvailable(snapshot))throw Error('Alege raportul exact și rezultatul observat.');
    await post(BASE,{client_id:filter.client,record_id:snapshot.id,declaration_revision:snapshot.revision,declaration_doc:snapshot.declaration_doc,declaration_sha256:snapshot.declaration_sha256,validator_doc:doc.id,validator_sha256:doc.sha256,validator_version:fd.get('validator_version'),observed_date:fd.get('observed_date'),reported_status:fd.get('reported_status'),note:fd.get('note'),confirm:true});
    if(!live()||n!==epoch)return;notify('Observație manuală consemnată, fără validare sau depunere.');await loadEvidence(snapshot,evidence.page,true);
   }
  }catch(err){
   if(live()&&n===epoch){if([404,409].includes(err.status)){stale(err)}else{if(type==='inspect')inspectEl.innerHTML='';const error=form.querySelector('[role="alert"]');if(error)error.textContent=err.message}}
  }finally{busy=false;if(live()&&form.isConnected)lock(form,false)}
 };
 const click=async e=>{
  const b=e.target.closest('[data-ss-act]');if(!b||!el.contains(b)||busy||b.disabled||!filter)return;
  const [act,id]=b.dataset.ssAct.split(':');
  if(act==='open'){const r=list.find(x=>x.id===id);if(r)await loadEvidence(r);return}
  if(act==='prev'&&current&&evidence?.page>0)await loadEvidence(current,evidence.page-1,true);
  if(act==='next'&&current&&evidence?.next!=null)await loadEvidence(current,evidence.next,true);
 };
 el.addEventListener('input',change);el.addEventListener('change',change);el.addEventListener('submit',submit);el.addEventListener('click',click);
 return ()=>{disposed=true;epoch++;el.removeEventListener('input',change);el.removeEventListener('change',change);el.removeEventListener('submit',submit);el.removeEventListener('click',click)};
}
