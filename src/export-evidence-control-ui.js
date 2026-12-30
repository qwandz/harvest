const sourceLabels={observed:'Original citit acum · identități concordante',identity_mismatch:'Identitățile XML nu coincid cu lista salvată',invalid_reference:'Referință de stocare necanonică',invalid_intended_ids:'Lista documentelor intenționate este indisponibilă',missing_original:'Original indisponibil',invalid_xml:'Structură XML invalidă sau nesuportată',over_limit:'Original peste limita de inspecție',unavailable_original:'Citirea originalului a eșuat'};
const docLabels={missing_current:'Documentul curent nu este disponibil',unavailable_current:'Metadate curente indisponibile',differs_current:'Câmpuri selectate sau stare diferite acum',selected_fields_match:'Câmpuri selectate concordante acum',not_intended:'Identitate absentă din lista salvată'};
const reviewLabels={none:'Fără verificare declarată',current:'Verificare declarată pentru această observație',stale:'Verificare anterioară · sursa sau metadatele s-au schimbat',unavailable:'Verificare anterioară · sursă indisponibilă'};
const states={matched:'Regăsit conform verificării manuale',missing:'Neregăsit la verificarea manuală',rejected:'Respins conform rezultatului consultat',unknown:'Rezultat necunoscut'};
const sagaLabels={not_sent:'Nicio trimitere înregistrată',sending:'Trimitere în curs',queued:'În coada SAGA',rejected:'Trimitere respinsă',unknown:'Rezultat trimitere incert'};
const make=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=String(txt);if(cls)e.className=cls;return e};
const btn=(text,type='button')=>{const e=make('button',text,'btn secondary');e.type=type;return e};
const opt=(value,text)=>{const e=make('option',text);e.value=value;return e};
const field=(title,control)=>{const l=make('label',undefined,'export-evidence-field');l.append(make('span',title),control);return l};
const fold=(title,...children)=>{const d=make('details',undefined,'control-optional');d.append(make('summary',title),...children);return d};
const hashLine=(label,value)=>{const p=make('p',undefined,'mini export-evidence-hash');p.append(make('b',label+' '),make('code',value||'Indisponibil'));return p};
const description=(row)=>[row.receipt_type?'Bon '+row.receipt_type:'Factură',row.number,row.date,row.currency,'Furnizor CIF '+row.seller_cui,'Client CIF '+row.buyer_cui].join(' · ');
function reviewItem(v){
 const card=make('article',undefined,'panel export-evidence-card');card.append(make('h3','Versiunea '+v.version_no+' · '+v.created_at),hashLine('Amprentă observată:',v.source_sha256),hashLine('Amprentă manifest:',v.manifest_sha256));
 for(const r of v.results){const item=make('p',r.document_id+' · '+(states[r.state]||'Necunoscut')+(r.reference?' · Referință: '+r.reference:'')+(r.note?' · Notă: '+r.note:''),'mini');card.append(item)}
 return card;
}
export function mountExportEvidenceControl(el,{api,post,clients=[],mode='manifest',initialClient='',initialExport='',notify}){
 const resultsMode=mode==='results';let disposed=false,epoch=0,busy=false,client=initialClient||'',cursor='',next=null,stack=[],detail=null,history=null;
 const live=()=>!disposed&&el.isConnected;
 const wrapper=make('section',undefined,'export-evidence-wrap'),intro=make('div',undefined,'intel-header');
 intro.append(make('span','CABINET · CONTROL EXPORTURI','eyebrow'),make('h2',resultsMode?'Reconciliere rezultate externe SAGA':'Inspecție manifest export SAGA'),make('p',resultsMode?'Declară rezultatul consultat separat, pentru fiecare identitate GUID a lotului salvat.':'Inspectează originalul XML păstrat și lista exactă a documentelor intenționate.'));
 const notice=make('p','Inspecția descrie octeții citiți acum, nu certifică originalitatea istorică, semnătura, integralitatea contabilă, sincronizarea sau importul. Nu trimitem fișiere, nu importăm și nu modificăm documente, contabilitatea sau stările SAGA.','notice');
 const filters=make('form',undefined,'export-evidence-tools');filters.dataset.exportEvidenceFilter='';
 const select=make('select');select.name='client';select.required=true;select.append(opt('','Alege firma'));for(const c of clients)select.append(opt(c.id,c.name+(c.cui?' · '+c.cui:'')));if(client&&!clients.some(c=>c.id===client))select.append(opt(client,'Firma selectată'));select.value=client;
 const filter=btn('Deschide exporturile','submit');filter.className='btn';filters.append(field('Firmă',select),filter);
 const errors=make('p',undefined,'error');errors.setAttribute('role','alert');
 const exportList=make('div',undefined,'export-evidence-list');const pager=make('div',undefined,'export-evidence-tools');
 const prev=btn('Pagina anterioară'),more=btn('Pagina următoare'),page=make('span',undefined,'mini');pager.append(prev,page,more);
 const content=make('div',undefined,'export-evidence-list');
 const nextStep=make('p','Alege firma pentru a consulta loturile salvate.','control-next');nextStep.setAttribute('role','status');const listing=make('details',undefined,'control-optional');listing.open=true;listing.append(make('summary','Loturi salvate'),exportList,pager);
 wrapper.append(intro,filters,nextStep,errors,content,listing,fold('Limitele verificării',notice));el.replaceChildren(wrapper);
 function setBusy(v){busy=v;for(const b of wrapper.querySelectorAll('button,input,select,textarea'))b.disabled=v;prev.disabled=v||!stack.length;more.disabled=v||!next}
 function drawDetail(){
  content.replaceChildren();if(!detail)return;const d=detail;
  const card=make('article',undefined,'panel export-evidence-card');card.dataset.exportEvidenceDetail=d.export.id;
  card.append(make('h3','Lot '+d.export.created_at),make('p',d.export.client_name,'mini'),make('p',sagaLabels[d.export.saga_state]||'Starea trimiterii indisponibilă','mini'),make('strong',sourceLabels[d.source_state]||'Stare indisponibilă'),fold('Identitate, amprente și limite',make('p',d.export.id,'mini'),hashLine('SHA-256 al octeților citiți:',d.source_sha256),hashLine('SHA-256 al manifestului observat:',d.manifest_sha256),make('p','Nu există o amprentă istorică de export pentru a confirma neschimbarea. Comparăm numai identitățile și câmpurile specificate, nu întreaga contabilitate.','notice')));
  if(d.size_bytes!=null)card.append(make('p','Dimensiunea originalului: '+d.size_bytes+' octeți','mini'));
  const refresh=btn('Reinspectează originalul');refresh.addEventListener('click',()=>{if(!busy)inspect(d.export.id)});card.append(refresh);
  if(d.manifest){const m=d.manifest;card.append(make('p','Documente intenționate: '+m.intended_ids.length+' · documente identificate XML: '+m.invoice_count,'mini'));
   if(m.missing_intended_ids.length)card.append(make('p','ID-uri intenționate neidentificate: '+m.missing_intended_ids.join(', '),'notice'));
   if(m.unexpected_ids.length)card.append(make('p','ID-uri XML neprevăzute: '+m.unexpected_ids.join(', '),'notice'))}
  content.append(card);
  const review=make('article',undefined,'panel export-evidence-card');
  review.append(make('h3','Verificări private'),make('p',reviewLabels[d.review_state]||'Indisponibil'));
  if(d.review){review.append(make('p','Ultima versiune: '+d.review.version_no+' · '+d.review.created_at,'mini'));const hist=btn(history?'Închide istoricul':'Vezi istoricul');hist.addEventListener('click',async()=>{if(busy)return;if(history){history=null;drawDetail();return}const n=++epoch;setBusy(true);try{const h=await api('/export-evidence-control/'+d.export.id+'/history');if(!live()||n!==epoch)return;history=h.versions;drawDetail();setBusy(false)}catch(e){if(!live()||n!==epoch)return;errors.textContent=e.message||'Istoric indisponibil.';setBusy(false)}});review.append(hist)}
  nextStep.textContent=resultsMode?(d.can_review?'Consultă rezultatul extern pentru fiecare document, apoi confirmă observațiile private.':'Reinspectează originalul înainte de a înregistra o verificare nouă.'):'Consultă identitățile și câmpurile observate în XML.';
  const manifest=d.manifest;
  if(manifest){
   const form=make(resultsMode?'form':'section',undefined,'export-evidence-list');form.dataset.exportEvidenceReview='';
   const controls=[];
   if(resultsMode&&d.can_review)form.append(make('p','Pentru fiecare GUID, consultă rezultatul extern și alege explicit o stare; pentru regăsit și respins indică referința verificată. Nu atestă importul efectiv.','notice'));
   for(const row of manifest.invoices){
    const item=make('article',undefined,'panel export-evidence-card');item.dataset.exportEvidenceGuid=row.document_id;
    item.append(make('h3',description(row)),fold('Identitate XML și linii',make('p','GUID: '+row.document_id+' · '+row.line_count+' linii','mini')),make('p',docLabels[row.current_state]||'Indisponibil',(row.current_state==='selected_fields_match'?'mini':'notice')));
    if(row.current_status)item.append(make('p','Stare document curentă: '+row.current_status,'mini'));
    if(resultsMode&&d.can_review){
     const old=d.review_state==='current'?d.review?.results.find(x=>x.document_id===row.document_id):null;
     const group=make('div',undefined,'export-evidence-fields'),st=make('select');st.name='state';st.required=true;st.append(opt('','Alege rezultatul'));for(const [k,v] of Object.entries(states))st.append(opt(k,v));st.value=old?.state||'';
     const reference=make('input');reference.name='reference';reference.maxLength=240;reference.value=old?.reference||'';reference.required=['matched','rejected'].includes(st.value);
     st.addEventListener('change',()=>{reference.required=['matched','rejected'].includes(st.value)});
     const note=make('textarea');note.name='note';note.maxLength=240;note.rows=2;note.value=old?.note||'';
     group.append(field('Rezultat manual',st),field('Referință externă',reference),fold('Notă privată (opțional)',field('Notă privată',note)));item.append(group);controls.push({row,st,reference,note});
    }
    form.append(item);
   }
   if(resultsMode){
    if(!d.can_review)form.append(make('p','Salvarea unei noi verificări nu este disponibilă: verifică originalul, lista de identități sau limita de versiuni.','notice'));
    else{
     const check=make('input');check.type='checkbox';check.required=true;check.name='confirm';form.append(field('Confirm că am consultat rezultatul extern și salvez numai observațiile private.',check));
     const save=btn('Salvează verificarea manuală','submit');form.append(save);
     form.addEventListener('submit',async e=>{
      e.preventDefault();if(busy||!form.reportValidity())return;
      const results=controls.map(x=>({document_id:x.row.document_id,state:x.st.value,reference:x.reference.value.trim(),note:x.note.value.trim()}));
      const body={source_sha256:d.source_sha256,manifest_sha256:d.manifest_sha256,revision:d.review?.revision??null,results,confirm:true};const n=++epoch;setBusy(true);
      try{if(post)await post('/export-evidence-control/'+d.export.id,body);else await api('/export-evidence-control/'+d.export.id,{method:'POST',body:JSON.stringify(body)});if(!live()||n!==epoch)return;notify?.('Verificare privată salvată.');await inspect(d.export.id)}
      catch(e){if(!live()||n!==epoch)return;errors.textContent=(e.message||'Salvare indisponibilă.')+' Reinspectează originalul înainte de o nouă încercare.';setBusy(false)}
     });
    }
   }
   content.append(form);
  }
  content.append(review);if(history){const hist=make('section',undefined,'export-evidence-list');hist.append(make('h3','Istoric imuabil (observații private)'));for(const v of history)hist.append(reviewItem(v));content.append(hist)}
 }
 async function inspect(id){
  const n=++epoch;detail=null;history=null;errors.textContent='';content.replaceChildren(make('p','Se inspectează originalul…','muted'));setBusy(true);
  try{const d=await api('/export-evidence-control/'+id);if(!live()||n!==epoch)return;detail=d;listing.open=false;drawDetail();setBusy(false)}
  catch(e){if(!live()||n!==epoch)return;content.replaceChildren();errors.textContent=e.message||'Inspecție indisponibilă.';setBusy(false)}
 }
 async function load(){
  const n=++epoch;next=null;detail=null;history=null;errors.textContent='';content.replaceChildren();exportList.replaceChildren();setBusy(true);
  nextStep.textContent=client?'Alege un lot pentru a consulta originalul.':'Alege firma pentru a consulta loturile salvate.';listing.open=true;if(!client){setBusy(false);return}
  exportList.append(make('p','Se încarcă loturile…','muted'));
  try{const d=await api('/export-evidence-control?'+new URLSearchParams({client,after:cursor}));if(!live()||n!==epoch)return;
   next=d.next;exportList.replaceChildren();if(!d.exports.length)exportList.append(make('p','Niciun export salvat în selecție.','empty'));
   for(const exp of d.exports){const row=make('article',undefined,'panel export-evidence-card');row.dataset.exportEvidenceRow=exp.id;row.append(make('h3',exp.created_at),make('p',sagaLabels[exp.saga_state]||'Stare indisponibilă','mini'),fold('Identitatea lotului',make('p',exp.id,'mini')));const b=btn(resultsMode?'Verifică rezultatul':'Inspectează manifestul');b.dataset.exportEvidenceOpen=exp.id;b.addEventListener('click',()=>{if(!busy)inspect(exp.id)});row.append(b);exportList.append(row)}page.textContent='Pagina '+(stack.length+1)+' · '+d.exports.length+' loturi';setBusy(false)}
  catch(e){if(!live()||n!==epoch)return;exportList.replaceChildren();errors.textContent=e.message||'Exporturi indisponibile.';setBusy(false)}
 }
 filters.addEventListener('submit',e=>{e.preventDefault();if(!busy){client=select.value;cursor='';stack=[];load()}});prev.addEventListener('click',()=>{if(!busy&&stack.length){cursor=stack.pop();load()}});more.addEventListener('click',()=>{if(!busy&&next){stack.push(cursor);cursor=next;load()}});
 load().then(()=>{if(live()&&initialExport&&client===initialClient&&!busy)inspect(initialExport)});return ()=>{disposed=true;epoch++};
}
