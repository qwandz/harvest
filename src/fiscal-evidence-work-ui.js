import {prepFlow,prepDisclosure,prepContext} from './fiscal-prep-flow-ui.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(act,label)=>'<button type="button" class="btn secondary small" data-fe="'+act+'">'+esc(label)+'</button>';
const panel=(title,html)=>'<section class="panel fe-panel"><h3>'+esc(title)+'</h3>'+html+'</section>';
const states={approved:'Aprobat',exported:'Exportat',review:'De verificat',rejected:'Respins',published:'Publicat anterior',revoked:'Retras'};
const issues={identity:'Identitate nevalidă',missing:'Original indisponibil',metadata:'Metadate neconforme',size:'Dimensiune nevalidă',budget:'Peste limita totală',changed:'Original schimbat',read:'Citire incompletă',hash:'Amprentă diferită',document_not_reviewed:'Document neaprobat',report_not_available:'Raport indisponibil',not_pdf:'Nu este PDF'};
const bases={intake:'Dosar de intrare',reviewed_date:'Data revizuită (fără dosar)',report_period:'Luna raportului'};
const fields={number:'Număr',date:'Data',due:'Scadență',currency:'Monedă','seller.name':'Furnizor','seller.cui':'CUI furnizor','buyer.name':'Client','buyer.cui':'CUI client',net:'Bază',vat:'TVA',total:'Total',payable:'De plată','lines.count':'Număr linii',description:'Descriere',quantity:'Cantitate',unit:'UM',unitPrice:'Preț unitar',vatRate:'Cotă TVA'};
const fieldLabel=key=>{const m=/^line\.(\d+)\.(.+)$/.exec(key);return m?'Linia '+m[1]+' · '+(fields[m[2]]||m[2]):fields[key]||key};
const val=x=>x==null||x===''?'Nespecificat':esc(x);
function inspectHTML(r){
 if(!r)return '';
 return panel('Comparație locală UBL','<p class="notice">Nu este validare fiscală, semnătură electronică verificată sau confruntare cu SPV. Liniile se compară după poziție doar când numărul lor coincide; valorile TVA derivate și conturile contabile nu se compară. Unitatea de măsură nu se compară deoarece parserul poate completa o valoare implicită.</p><p>Document: '+esc(r.document)+' · '+esc(r.original_mime)+' · '+esc(r.source)+'</p><p class="fe-hash">SHA-256 original: '+esc(r.original_sha256)+'<br>SHA-256 date revizuite: '+esc(r.reviewed_sha256)+'</p><p>Identitate CUI firmă în original: '+(r.client_cui_match?'Coincide':'Nu coincide')+'</p><div class="fe-stats"><b>'+r.counts.match+' coincid</b><b>'+r.counts.different+' diferă</b><b>'+r.counts.not_comparable+' necomparabile</b></div><div class="fe-scroll"><table><thead><tr><th>Câmp</th><th>Original</th><th>Revizuit</th><th>Rezultat</th></tr></thead><tbody>'+r.fields.map(f=>'<tr><th>'+esc(fieldLabel(f.field))+'</th><td>'+val(f.original)+'</td><td>'+val(f.reviewed)+'</td><td>'+({match:'Coincide',different:'Diferență',not_comparable:'Necomparabil'}[f.state]||'Necunoscut')+'</td></tr>').join('')+'</tbody></table></div>');
}
function snapshotHTML(r,save=true){
 if(!r)return '';
 const s=r.snapshot;
 return panel(save?'Previzualizare privată':'Rezultat reverificare','<p class="notice">'+(s.ready?'Artefactele selectate au trecut verificările locale de disponibilitate.':'Există blocaje pentru artefactele selectate.')+' Nu este închidere lunară, dosar complet, validare fiscală sau publicare.</p><p class="fe-hash">Amprentă selecție: '+esc(r.fingerprint)+'</p>'+s.items.map(i=>'<article class="fe-row"><strong>'+esc(i.name)+'</strong><p>'+esc(i.family==='report'?'Raport':'Original')+' · '+esc(i.kind)+' · '+esc(states[i.state]||i.state)+' · '+esc(bases[i.period_basis]||i.period_basis)+' · '+esc(i.period)+'</p><p class="fe-hash">ID: '+esc(i.id)+' · SHA-256: '+esc(i.sha256||'Indisponibil')+'</p><p>'+esc(i.bytes==null?'Dimensiune neverificată':i.bytes+' octeți verificați')+' · '+(i.issues.length?i.issues.map(x=>esc(issues[x]||x)).join(' · '):'Fără blocaje locale')+'</p></article>').join('')+(save?'<form data-fe-form="review" class="fe-form"><label>Notă privată<textarea name="note" maxlength="400" required></textarea></label><label><input type="checkbox" name="confirm" required> Confirm revizuirea acestei previzualizări; nu transmit nimic.</label><button class="btn">Salvează revizuirea</button></form>':''));
}
export function fiscalEvidenceHTML(st,clients){
 const {filters:f,data:d}=st,packageMode=f.mode==='package';
 let out='<div class="intel-header"><span class="eyebrow">CABINET · DOVEZI LOCALE</span><h2>'+(packageMode?'Pachet lunar de artefacte':'Diferențe e-Factura')+'</h2><p>'+(packageMode?'Selectează originale sau rapoarte deja existente și examinează disponibilitatea înainte de orice partajare.':'Compară originalul UBL local cu câmpurile deja aprobate sau exportate.')+'</p></div>'+prepFlow({steps:['Firmă și lună',packageMode?'Selectează artefactele':'Alege factura',packageMode?'Revizuiește pachetul':'Consultă diferențele'],current:st.preview||st.inspection||st.checked?2:d?1:0,hint:st.preview?'Verifică rezultatul local și confirmă revizuirea.':st.inspection?'Consultă diferențele observate.':st.checked?'Verifică actualitatea revizuirii.':d?(packageMode?'Selectează artefactele, apoi previzualizează pachetul.':'Alege factura exactă și confirmă comparația.'):'Alege firma și luna.',context:prepContext(clients,f.client,f.period)})+'<div class="fe-controls">'+btn('mode:efactura','Diferențe e-Factura')+btn('mode:package','Pachet lunar')+'</div>'+panel('Firmă și lună','<form data-fe-form="filters" class="fe-form"><label>Firmă<select name="client" required><option value="">Selectează…</option>'+clients.map(c=>'<option value="'+esc(c.id)+'" '+(c.id===f.client?'selected':'')+'>'+esc(c.name)+'</option>').join('')+'</select></label><label>Luna<input type="month" name="period" value="'+esc(f.period)+'" min="2000-01" max="2099-12" required></label><button class="btn">Arată dosarul</button></form>');
 if(st.loading)return out+'<p role="status">Se încarcă…</p>';
 if(st.error)return out+'<p role="alert" class="error">'+esc(st.error)+'</p>'+btn('reload','Reîncarcă');
 if(!d)return out;
 if(packageMode)out+=panel('Selecție explicită','<p class="mini">Maximum 12 artefacte și 20 MB în total. Selecția persistă între pagini; alte artefacte din firmă sunt excluse.</p><p>'+st.selection.length+' artefacte selectate</p>'+btn('clear','Golește selecția')+' <form data-fe-form="preview" class="fe-form"><label><input type="checkbox" name="confirm" required> Confirm verificarea locală a fișierelor selectate.</label><button class="btn" '+(!st.selection.length?'disabled':'')+'>Previzualizează pachetul</button></form>');
 const rows=d.rows.map((r,i)=>'<article class="fe-row"><strong>'+esc(r.name)+'</strong><p>'+esc(states[r.state]||r.state)+' · '+esc(r.kind)+' · '+esc(bases[r.period_basis]||r.period_basis)+' · '+esc(r.source)+'</p><p class="fe-hash">SHA-256: '+esc(r.sha256||'Indisponibil')+'</p>'+(packageMode?'<label><input type="checkbox" data-fe-select="'+esc(r.token)+'" '+(st.selection.includes(r.token)?'checked':'')+'> Include artefactul</label>':'<form data-fe-form="inspect" data-index="'+i+'" class="fe-form"><label><input type="checkbox" name="confirm" required> Confirm comparația cu originalul local.</label><button class="btn">Compară</button></form>')+'</article>').join('');
 out+=panel(packageMode?'Artefacte disponibile în evidență':'Facturi XML / ZIP aprobate sau exportate',rows||'<p class="empty">Nicio înregistrare în selecție.</p>');
 out+='<div class="fe-controls">'+(f.after?btn('first','Prima pagină'):'')+(d.next?btn('next','Pagina următoare'):'')+'</div>';
 if(!packageMode)return out+inspectHTML(st.inspection);
 out+=snapshotHTML(st.preview);
 const reviews=st.reviews||{rows:[]};
 out+=prepDisclosure('Revizuiri private salvate ('+reviews.rows.length+')',panel('Revizuiri salvate','<p class="mini">O revizuire rămâne imuabilă. Reverifică disponibilitatea și amprenta înainte de a folosi o revizuire veche.</p>'+reviews.rows.map((r,i)=>'<article class="fe-row"><strong>'+esc(r.created_at)+' · '+(r.ready?'Fără blocaje locale la revizuire':'Cu blocaje la revizuire')+'</strong><p>'+esc(r.note)+'</p><p class="fe-hash">'+esc(r.fingerprint)+'</p><form data-fe-form="check" data-index="'+i+'" class="fe-form"><label><input type="checkbox" name="confirm" required> Confirm reverificarea.</label><button class="btn">Verifică actualitatea</button></form></article>').join('')+'<div class="fe-controls">'+(st.reviewAfter?btn('review-first','Primele revizuiri'):'')+(reviews.next?btn('review-next','Următoarele revizuiri'):'')+'</div>'),{open:!!st.checked||!!st.reviewAfter});
 if(st.checked)out+=panel('Actualitatea revizuirii','<p role="status">'+(st.checked.stale?'Revizuire neactuală: sursele sau amprenta s-au schimbat.':'Amprenta coincide la momentul reverificării.')+'</p>')+(st.checked.current?snapshotHTML({snapshot:st.checked.current,fingerprint:st.checked.current_fingerprint},false):'');
 return out;
}
export function mountFiscalEvidenceWork(el,{api,clients=[],initial={},notify=()=>{},onFilters}){
 const path='/fiscal-evidence-work';
 let disposed=false,epoch=0,st={filters:{mode:initial.mode==='package'?'package':'efactura',client:initial.client||'',period:initial.period||new Date().toISOString().slice(0,7),after:''},selection:[],data:null,preview:null,inspection:null,reviews:null,reviewAfter:'',checked:null,error:'',loading:false};
 const live=()=>!disposed&&el.isConnected,draw=()=>{if(live()){el.classList.add('fiscal-evidence');el.innerHTML=fiscalEvidenceHTML(st,clients)}};
 const common=()=>({client:st.filters.client,period:st.filters.period});
 async function load(f=st.filters,preserve=false){
  const n=++epoch,selection=preserve?st.selection:[];st={...st,filters:f,selection,data:null,preview:null,inspection:null,checked:null,reviews:null,reviewAfter:'',loading:true,error:''};onFilters?.(f);draw();
  try{if(!f.client){st.loading=false;draw();return}
   const data=await api(path+'?'+new URLSearchParams(f)),reviews=f.mode==='package'?await api(path+'/reviews?'+new URLSearchParams({client:f.client,period:f.period})):null;
   if(live()&&n===epoch){st={...st,data,reviews,loading:false};draw()}
  }catch(e){if(live()&&n===epoch){st={...st,loading:false,error:e.message};draw()}}
 }
 const submit=async ev=>{
  const form=ev.target.closest('[data-fe-form]');if(!form||!el.contains(form))return;ev.preventDefault();const v=Object.fromEntries(new FormData(form)),kind=form.dataset.feForm,i=Number(form.dataset.index);
  if(kind==='filters'){void load({...st.filters,client:v.client,period:v.period,after:''});return}
  const token=epoch,controls=[...form.elements];controls.forEach(x=>x.disabled=true);
  try{if(v.confirm!=='on')throw Error('Confirmă verificarea.');let endpoint,payload={...common(),confirm:true};
   if(kind==='inspect'){endpoint='/inspect';payload.document=st.data.rows[i].id}
   else if(kind==='preview'){endpoint='/preview';payload.selection=st.selection}
   else if(kind==='review'){endpoint='/review';payload.selection=st.preview.snapshot.selection;payload.fingerprint=st.preview.fingerprint;payload.note=v.note}
   else if(kind==='check'){endpoint='/review/'+st.reviews.rows[i].id+'/check'}else return;
   const result=await api(path+endpoint,{method:'POST',body:JSON.stringify(payload)});
   if(!live()||epoch!==token)return;
   if(kind==='review'){notify('Revizuirea privată a fost salvată.');await load(st.filters,true);return}
   st={...st,[kind==='inspect'?'inspection':kind==='preview'?'preview':'checked']:result};draw();
  }catch(e){if(live()&&token===epoch){form.querySelector('[role=alert]')?.remove();const msg=document.createElement('p');msg.className='error';msg.setAttribute('role','alert');msg.textContent=e.message||'Verificarea nu a reușit.';form.append(msg)}}finally{if(form.isConnected)controls.forEach(c=>c.disabled=false)}
 };
 const change=ev=>{const item=ev.target.closest('[data-fe-select]');if(!item||!el.contains(item))return;
  if(item.checked&&st.selection.length>=12){item.checked=false;notify('Maximum 12 artefacte.');return}
  st.selection=item.checked?[...new Set([...st.selection,item.dataset.feSelect])]:st.selection.filter(t=>t!==item.dataset.feSelect);st.preview=null;epoch++;draw();
 };
 const click=async ev=>{
  const b=ev.target.closest('[data-fe]');if(!b||!el.contains(b))return;const [act,arg]=b.dataset.fe.split(':');
  if(act==='mode'){void load({...st.filters,mode:arg,after:''});return}
  if(act==='reload'){void load();return}
  if(act==='first'||act==='next'){void load({...st.filters,after:act==='first'?'':st.data.next},true);return}
  if(act==='clear'){st.selection=[];st.preview=null;epoch++;draw();return}
  if(act==='review-first'||act==='review-next'){const token=epoch,after=act==='review-first'?'':st.reviews.next;try{const reviews=await api(path+'/reviews?'+new URLSearchParams({...common(),after}));if(live()&&epoch===token){st={...st,reviews,reviewAfter:after,checked:null};draw()}}catch(e){if(live())notify(e.message)}}
 };
 el.addEventListener('submit',submit);el.addEventListener('click',click);el.addEventListener('change',change);void load();
 return()=>{disposed=true;epoch++;el.classList.remove('fiscal-evidence');el.removeEventListener('submit',submit);el.removeEventListener('click',click);el.removeEventListener('change',change)};
}