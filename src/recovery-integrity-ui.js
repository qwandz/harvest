// Owner-private metadata inventory only. No object reads, hash computations,
// restore operations, exports, mutations, external requests or backup claims.
const BASE='/recovery-integrity';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const count=v=>Number.isSafeInteger(v)&&v>=0?String(v):'—';
const familyLabels={document:'Documente',export:'Exporturi',report:'Rapoarte'};
const stateLabels={archived:'Arhivat · original păstrat',deleting:'Ștergere în curs · verifică arhiva',review:'De verificat',approved:'Aprobat în registrul existent',exported:'Exportat în registrul existent',rejected:'Respins',published:'Publicat',revoked:'Revocat',recorded:'Înregistrat',unknown:'Necunoscut'};
const referenceLabels={canonical:'Referință conformă sintactic',missing:'Referință lipsă',invalid:'Referință nevalidă'};
const metadataLabels={available:'Metadată disponibilă',unavailable:'Nu este disponibilă în această evidență',missing:'Metadată lipsă',invalid:'Metadată nevalidă'};
const label=(map,value)=>Object.hasOwn(map,value)?map[value]:'Necunoscut';
const checkText='Nerulată';
const title='Inventar de recuperare și integritate';
const notice='<p class="notice"><b>Doar inventar de metadate.</b> Nu se citesc fișierele din stocare și nu se calculează hash-uri. Referința conformă sintactic, hash-ul așteptat sau dimensiunea așteptată NU dovedesc existența ori integritatea obiectului. Verificarea stocării, integrității și copiilor de rezervă nu a fost rulată. Completitudinea și posibilitatea de recuperare nu sunt stabilite; acesta nu este un manifest de backup, un test de restaurare sau o certificare.</p>';
const panel=(heading,sub,inner)=>'<section class="panel"><header class="panelhead"><div><h2>'+esc(heading)+'</h2><p class="muted">'+esc(sub)+'</p></div></header><div class="section">'+inner+'</div></section>';
const btn=(act,text,off=false)=>'<button type="button" class="btn secondary small" data-ri-act="'+esc(act)+'" '+(off?'disabled':'')+'>'+esc(text)+'</button>';
const metric=(labelText,n)=>'<article class="ri-card"><h3>'+esc(labelText)+'</h3><p><b>'+esc(count(n))+'</b></p></article>';
export function recoveryIntegrityHTML(clients,initialClient=''){
 const selected=clients.some(c=>String(c.id)===String(initialClient))?String(initialClient):'';
 const opts=[['','Alege firma'],...clients.map(c=>[c.id,c.name+' · CUI '+(c.cui||'—')])].map(([k,v])=>'<option value="'+esc(k)+'" '+(String(k)===selected?'selected':'')+'>'+esc(v)+'</option>').join('');
 const form='<form data-ri-form="filter"><div class="ri-fields"><div class="field"><label for="ri-client">Firmă</label><select id="ri-client" name="client" required>'+opts+'</select></div></div><p class="mini">Selecția este numai pentru firma aleasă, nu pentru întregul cabinet. Include documente respinse, rapoarte revocate și exporturi înregistrate. Inventarul se bazează pe referințe și metadate istorice din registrul curent; nu include obiecte neînregistrate, fișiere șterse din evidență ori alte familii de date.</p><button type="submit" class="btn secondary">Încarcă inventarul de metadate</button><p class="error" role="alert" data-ri-error></p></form>';
 return '<div class="recovery-integrity-work"><div class="intel-header"><span class="eyebrow">HARVEST · LUCRU INTERN · DOAR CITIRE</span><h2>'+title+'</h2><p>Consultă referințele de metadate pentru documente, exporturi și rapoarte ale firmei selectate.</p></div>'+panel('1. Alege firma','Nu se efectuează operațiuni asupra fișierelor.','<p class="control-next">Alege o firmă. Vei consulta doar referințele din registrul ei, fără acces la fișiere.</p>'+form+'<details class="control-optional"><summary>Ce nu verifică inventarul</summary>'+notice+'</details>')+'<div data-ri-results role="region" aria-label="Fila curentă a inventarului"></div></div>';
}
function metadataSummary(s){
 return '<div class="ri-grid">'+metric('Referințe conforme sintactic',s.canonical_references)+metric('Referințe lipsă / nevalide',s.invalid_or_missing_references)+metric('Hash așteptat disponibil',s.available_hashes)+metric('Hash indisponibil în evidență',s.unavailable_hashes)+metric('Hash lipsă / nevalid',s.invalid_or_missing_hashes)+metric('Dimensiune așteptată disponibilă',s.available_sizes)+metric('Dimensiune indisponibilă în evidență',s.unavailable_sizes)+metric('Dimensiune lipsă / nevalidă',s.invalid_or_missing_sizes)+'</div>';
}
function row(item){
 const size=item.expected_size_state==='available'&&Number.isSafeInteger(item.expected_size_bytes)&&item.expected_size_bytes>=0?'<br><b>'+esc(count(item.expected_size_bytes))+' octeți așteptați</b>':'';
 return '<tr><th scope="row">'+esc(label(familyLabels,item.family))+'<details class="control-optional"><summary>Identificator</summary><span class="mini ri-id">ID: '+esc(item.id)+'</span></details></th><td>'+esc(label(stateLabels,item.record_state))+'</td><td class="'+(item.reference_state==='canonical'?'':'ri-warning')+'">'+esc(label(referenceLabels,item.reference_state))+'</td><td>'+esc(label(metadataLabels,item.expected_hash_state))+'</td><td>'+esc(label(metadataLabels,item.expected_size_state))+size+'</td><td>'+checkText+'</td><td>'+checkText+'</td></tr>';
}
export function recoveryIntegrityResultsHTML(d,{clientLabel='',page=0,canPrev=false}={}){
 const s=d.summary||{},families=d.matched_by_family||{},items=Array.isArray(d.items)?d.items:[];
 const totals='<p>Firmă: <b>'+esc(clientLabel)+'</b></p><h3>Înregistrări potrivite în interogarea curentă</h3><div class="ri-grid">'+metric('Total referințe în selecție',d.matched)+Object.entries(familyLabels).map(([k,l])=>metric(l,families[k])).join('')+'</div>';
 const status='<div class="ri-grid"><article class="ri-card"><h3>Verificarea stocării</h3><p class="pill amber">Nerulată</p></article><article class="ri-card"><h3>Verificarea integrității</h3><p class="pill amber">Nerulată</p></article><article class="ri-card"><h3>Verificarea copiilor de rezervă</h3><p class="pill amber">Nerulată</p></article><article class="ri-card"><h3>Completitudine / recuperare</h3><p class="pill amber">Nestabilită</p></article></div>';
 const pageSummary='<h3>Metadate · numai pagina curentă</h3><p class="mini">'+esc(count(d.returned))+' rânduri returnate dintr-o limită de '+esc(count(d.page_limit??100))+' per cerere. Fila '+esc(count(page+1))+' · '+(d.has_more?'Mai există înregistrări · rezultat parțial.':'Nu mai există o filă următoare în această interogare.')+' Fiecare cerere reflectă propria fotografie a metadatelor; între file, datele pot fi schimbate. Cifrele nu constituie un inventar complet la un singur moment.</p><div class="ri-grid">'+Object.entries(familyLabels).map(([k,l])=>metric(l+' în pagina curentă',s.families?.[k])).join('')+'</div>'+metadataSummary(s);
 const list=items.length?'<div class="ri-scroll" tabindex="0" role="region" aria-label="Referințe de metadate, derulare orizontală"><table><caption>Referințe de metadate · fără chei de stocare sau valori hash brute</caption><thead><tr><th scope="col">Familie / identificator</th><th scope="col">Stare în registru</th><th scope="col">Referință</th><th scope="col">Hash așteptat</th><th scope="col">Dimensiune așteptată</th><th scope="col">Stocare</th><th scope="col">Integritate</th></tr></thead><tbody>'+items.map(row).join('')+'</tbody></table></div>':'<p class="empty">Nu există referințe pe această filă. Nu dovedește lipsa fișierelor ori existența unei copii de rezervă.</p>';
 const pager='<div class="ri-actions">'+btn('prev','Fila anterioară',!canPrev)+btn('next','Fila următoare',!d.has_more||!d.next_cursor)+btn('reload','Reia de la început')+'</div>';
 return panel('2. Inventarul firmei','Metadatele așteptate nu sunt rezultate ale verificării.',totals+'<p class="control-next" role="status">'+(s.invalid_or_missing_references>0?'Verifică referințele lipsă sau nevalide din pagina curentă.':'Consultă referințele din pagina curentă; stocarea și integritatea nu au fost verificate.')+'</p>'+list+pager+'<details class="control-optional"><summary>Statistici ale paginii și limitele inventarului</summary>'+status+pageSummary+notice+'</details>');
}
export function mountRecoveryIntegrity(el,{api,clients,initialClient=''}){
 let disposed=false,epoch=0,current=null,client=null,cursors=[null],page=0;
 const live=()=>!disposed&&el.isConnected,at=s=>el.querySelector(s);
 el.innerHTML=recoveryIntegrityHTML(clients,initialClient);
 const form=at('[data-ri-form="filter"]'),results=at('[data-ri-results]'),error=at('[data-ri-error]');
 const lock=on=>{for(const x of form.elements)x.disabled=on};
 function clear(){epoch++;current=null;client=null;cursors=[null];page=0;results.innerHTML='';error.textContent=''}
 async function load(cursor,index){
  if(!client)return;
  const n=++epoch,selected=client;current=null;results.innerHTML='<p role="status">Se încarcă metadatele firmei…</p>';error.textContent='';lock(true);
  try{
   const query=new URLSearchParams({client:String(selected.id)});if(cursor)query.set('after',cursor);
   const d=await api(BASE+'?'+query);
   if(!live()||n!==epoch)return;
   if(d.client!==String(selected.id)||d.scope!=='selected_client_metadata'||d.storage_check!=='not_run'||d.backup_check!=='not_run'||d.completeness!=='not_established'||d.snapshot!=='per_request'||d.summary_scope!=='page')throw Error('Răspunsul nu confirmă scopul limitat al inventarului. Actualizează selecția.');
   current=d;page=index;
   cursors=cursors.slice(0,index+1);cursors[index]=cursor;
   results.innerHTML=recoveryIntegrityResultsHTML(d,{clientLabel:selected.name+' · CUI '+(selected.cui||'—'),page,canPrev:index>0});
  }catch(e){if(live()&&n===epoch){results.innerHTML='';error.textContent=e.message}}
  finally{if(live()&&n===epoch)lock(false)}
 }
 const change=e=>{if(form.contains(e.target))clear()};
 const submit=e=>{
  if(e.target!==form)return;e.preventDefault();
  const selected=String(new FormData(form).get('client')||'');
  clear();client=clients.find(c=>String(c.id)===selected)||null;if(!client){error.textContent='Alege explicit o firmă.';return}
  void load(null,0);
 };
 const click=e=>{
  const b=e.target.closest('[data-ri-act]');if(!b||!el.contains(b)||b.disabled||!current||!client)return;
  if(b.dataset.riAct==='prev'&&page>0)void load(cursors[page-1],page-1);
  if(b.dataset.riAct==='next'&&current.has_more&&typeof current.next_cursor==='string'&&current.next_cursor)void load(current.next_cursor,page+1);
  if(b.dataset.riAct==='reload')void load(null,0);
 };
 el.addEventListener('change',change);el.addEventListener('submit',submit);el.addEventListener('click',click);
 return ()=>{disposed=true;epoch++;el.removeEventListener('change',change);el.removeEventListener('submit',submit);el.removeEventListener('click',click)};
}
