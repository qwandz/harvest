import {mountYearOpening} from './year-opening-ui.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const currency=n=>Number.isSafeInteger(n)?(n<0?'-':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0')+' RON':'Indisponibil';
const CATEGORIES=[
 ['trial','Balanță și comparații de închidere'],['journal','Registru-jurnal / fișe de cont'],['inventory','Inventarierea activelor și datoriilor'],['confirmations','Confirmări de solduri'],['depreciation','Amortizări'],['adjustments','Regularizări și închiderea conturilor'],['statements','Situații financiare și anexe'],['declarations','Declarații și recipise aplicabile'],['other','Alte verificări și explicații ale contabilului']
];
const LABEL={sealed:'Sigilată',reopened:'Redeschisă',missing:'Nesigilată',draft:'Ciornă',prepared:'Pregătire revizuită',pending:'De verificat',reviewed:'Revizuit',exception:'Excepție',not_applicable:'Declarat neaplicabil'};
const title={month:'Sigiliu de lucru lunar',annual:'Dosar anual de pregătire',pack:'Pachet anual de dovezi'};
const section=(t,b)=>'<section class="panel close-module"><div class="panelhead"><h2>'+esc(t)+'</h2></div><div class="section">'+b+'</div></section>';
const date=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Bucharest'}).slice(0,10);
const options=(items,value,prompt='Alege…')=>'<option value="">'+esc(prompt)+'</option>'+items.map(([id,label])=>'<option value="'+esc(id)+'"'+(id===value?' selected':'')+'>'+esc(label)+'</option>').join('');
const summary=v=>'<div class="close-stat-grid"><div><small>Ciorne active</small><strong>'+esc(v?.active??'—')+'</strong></div><div><small>Arhivate</small><strong>'+esc(v?.archived??'—')+'</strong></div><div><small>Debit ciorne</small><strong>'+esc(currency(v?.debit))+'</strong></div><div><small>Credit ciorne</small><strong>'+esc(currency(v?.credit))+'</strong></div></div>';
const months=items=>'<div class="close-month-grid" aria-label="Cele 12 luni calendaristice">'+(items||[]).map(m=>'<div class="close-month" data-state="'+esc(m.state)+'"><b>'+esc(m.period)+'</b><span>'+esc(LABEL[m.state]||m.state)+'</span><small>'+esc(m.version?'Revizia '+m.version:'Lipsă sursă')+'</small></div>').join('')+'</div>';
const checkForm=(data,checks)=>checks.map((c,i)=>{
 const choices=new Map((data.documents||[]).map(d=>[d.id,d.name+' · '+d.id.slice(0,8)]));
 const old=data.saved?.snapshot?.documents?.find(d=>d.id===c.document);
 if(c.document&&!choices.has(c.document))choices.set(c.document,old?.name||'Referință precedentă · '+c.document.slice(0,8));
 return '<fieldset class="close-check"><legend>'+esc(CATEGORIES[i][1])+'</legend><label>Starea revizuirii<select name="state-'+i+'">'+options([['pending','De verificat'],['reviewed','Revizuit cu original'],['exception','Excepție explicată'],['not_applicable','Declarat neaplicabil']],c.state)+'</select></label><label>Original aprobat / exportat<select name="doc-'+i+'">'+options([...choices],c.document,'Fără original')+'</select></label><label>Explicație sau motiv (necesar pentru excepții / neaplicabilitate)<input name="note-'+i+'" maxlength="250" value="'+esc(c.note)+'" autocomplete="off"></label></fieldset>';
}).join('');
const disclosure=(label,html)=>'<details class="work-flow-details work-flow-register"><summary>'+esc(label)+'</summary>'+html+'</details>';
const blankChecks=()=>CATEGORIES.map(([category])=>({category,state:'pending',document:'',note:''}));
export function mountCloseStudio(root,{api,post,clients,notify=()=>{},mode='month'}){
 if(!root||!Object.hasOwn(title,mode))return ()=>{};
 let client='',value=mode==='month'?date().slice(0,7):String(Number(date().slice(0,4))-1),data=null,checks=blankChecks(),state='draft',review=null,opening=null,busy=false,error='',epoch=0,disposed=false;
 const alive=()=>!disposed&&root.isConnected,base='/close-studio';
 const read=form=>Object.fromEntries(new FormData(form));
 const select=()=>'<form class="close-filter" data-close="filter"><label>Firmă<select name="client" required>'+options(clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')]),client)+'</select></label><label>'+(mode==='month'?'Luna de lucru':'An calendaristic')+'<input name="value" '+(mode==='month'?'type="month" min="2000-01" max="'+esc(date().slice(0,7))+'"':'type="number" min="2000" max="'+esc(date().slice(0,4))+'" step="1"')+' value="'+esc(value)+'" required></label><button class="btn" '+(busy?'disabled':'')+'>Arată dosarul</button></form>';
 function render(){
  if(!alive())return;
  let h='<div class="close-hero"><span class="eyebrow">PREGĂTIRE CONTABILĂ PRIVATĂ</span><h1>'+esc(title[mode])+'</h1><p>'+(mode==='month'?'Verifică fotografia exactă a ciornelor, blochează modificarea lor și redeschide cu motiv dacă este nevoie.':mode==='annual'?'Urmează cele 12 luni, asociază dovezi și consemnează revizuirea pe categorii.':'Descarcă un pachet cu sigiliile lunare și originalele asociate, verificate după amprentă.')+'</p><p class="mini">Nu reprezintă închidere contabilă statutară, certificare, semnare, calcul fiscal sau depunere la autorități.</p></div>'+section('1 · Selectează firma și perioada',select())+(busy?'<p role="status">Se încarcă…</p>':'')+(error?'<p role="alert" class="error">'+esc(error)+'</p>':'');
  if(data&&mode==='month'){
   const r=data.latest,c=data.current,sealed=r?.state==='sealed';
   h+=section('2 · Fotografia contabilă de lucru','<p><strong>'+esc(sealed?'Sigilată':r?'Redeschisă':'Deschisă')+'</strong> · '+esc(data.period)+'</p>'+summary(c?.summary)+(data.problem?'<p class="notice">'+esc(data.problem)+'</p>':'')+(data.stale?'<p role="alert" class="notice">Sursa nu mai corespunde sigiliului. Nu folosi acest instantaneu drept dovadă curentă.</p>':'')+(c?disclosure('Amprenta sursei','<p class="close-hash">SHA-256: '+esc(c.hash)+'</p>'):''));
   if(data.inventory){
    const inv=data.inventory,labels={added:'Adăugat',changed:'Modificat',missing:'Nu mai apare în lună'};
    const transfer={not_sent:'netransmis',sending:'în transmitere',queued:'în coadă',rejected:'respins',unknown:'stare incertă'};
    h+=section('Documente la sigilare · versiunea '+inv.version,
     '<p>'+esc(inv.approved_by)+' · '+inv.originals+' originale din luna de lucru</p>'+
     (inv.total?'<p class="notice"><strong>De analizat după închidere · '+inv.total+'</strong></p><ul>'+inv.changes.map(x=>'<li>'+esc(labels[x.reason])+' · '+(x.reason==='missing'?esc(x.id):'<a class="linktext" target="_blank" rel="noopener" href="/api/documents/'+encodeURIComponent(x.id)+'/file">Deschide '+esc(x.id)+'</a>')+'</li>').join('')+'</ul>'+(inv.total>25?'<p>Se afișează primele 25 de diferențe.</p>':''):'<p>Fără diferențe de inventar detectate.</p>')+
     '<p>Exporturi care includ originale din sigiliu · '+(inv.exports.map(x=>esc(transfer[x.saga_state]||'de verificat')+' '+x.amount).join(' · ')||'niciunul identificat')+'</p>'+
     '<p class="mini">Redeschiderea nu anulează fișierele exportate și nu retrage transferurile SAGA. Verifică diferențele înaintea unei noi predări.</p>');
   }else if(r)h+='<p class="notice">Sigiliu anterior inventarierii. Verifică manual documentele și exporturile.</p>';
   if(sealed||c)h+=section('3 · '+(sealed?'Redeschidere controlată':'Sigilează luna de lucru'),'<p>'+(sealed?'Redeschiderea nu șterge istoricul. Ciornele pot fi modificate iar; ulterior creează un sigiliu nou.':'Blocarea se aplică DOAR notelor contabile în ciornă din această lună, inclusiv arhivare sau mutare între luni. Alte documente și sisteme externe nu sunt blocate. O lună fără ciorne nu înseamnă lipsa activității economice.')+'</p><form data-close="seal"><label>Motivul deciziei<input name="reason" required maxlength="250" autocomplete="off"></label><label class="close-confirm"><input type="checkbox" name="confirm" required> Confirm '+(sealed?'redeschiderea, cu păstrarea istoricului':'fotografia exactă și blocarea ciornelor')+'.</label><button class="btn" '+(busy?'disabled':'')+'>'+esc(sealed?'Redeschide ciornele lunii':'Sigilează ciornele lunii')+'</button></form>');
   h+=disclosure('Istoric nemodificabil · '+(data.history||[]).length,section('Istoric nemodificabil',(data.history||[]).map(x=>'<div class="close-history"><strong>'+esc(LABEL[x.state])+' · '+esc(x.version)+'</strong><p>'+esc(x.reason)+'</p><small>'+esc(x.created_at)+'</small></div>').join('')||'<p class="empty">Nicio decizie în această lună.</p>'));
  }
  if(data&&mode!=='month'){
   const sealedCount=(data.months||[]).filter(m=>m.state==='sealed').length; h+=section('2 · Acoperirea celor 12 luni','<p class="work-flow-next"><b>'+sealedCount+' / 12 luni sigilate</b> · '+(mode==='annual'?'Revizuiește categoriile și documentele.':'Verifică dacă dosarul revizuit este gata de descărcat.')+'</p>'+disclosure('Vezi toate lunile',months(data.months))+'<p class="mini">Fiecare sigiliu privește numai ciornele Harvest; nu confirmă înregistrările sau declarațiile legale.</p>'+(data.saved?'<p>Ultimul dosar: <strong>'+esc(LABEL[data.saved.state])+'</strong> · revizia '+esc(data.saved.version)+(data.stale?' · <b class="notice">surse modificate / indisponibile</b>':'')+'</p>':'')+(data.problem?'<p class="notice">'+esc(data.problem)+'</p>':''));
   if(mode==='annual'){
    const annualForm=section('3 · Revizuiește dovezile','<p>Categoriile sunt o listă internă orientativă, nu o listă de obligații legale. Alege explicit originalul aprobat. Asocierea nu certifică documentul.</p>'+(data.documents_truncated?'<p class="notice">Sunt afișate doar cele mai recente 100 de originale eligibile. Aceasta nu este o listă completă a arhivei.</p>':'')+'<form data-close="annual">'+checkForm(data,checks)+'<label>Rezultatul dorit<select name="state">'+options([['draft','Salvare ciornă'],['prepared','Pregătire revizuită (an încheiat și dovezi complete)']],state)+'</select></label><button class="btn" '+(busy?'disabled':'')+'>Previzualizează dosarul</button></form>');
    if(review)h+=section('4 · Confirmă fotografia de pregătire','<p><b>'+esc(LABEL[review.state])+'</b> · '+esc(review.snapshot.documents.length)+' originale distincte.</p><p class="close-hash">SHA-256: '+esc(review.hash)+'</p><form data-close="annual-confirm"><label>Motivul reviziei<input name="reason" required maxlength="250" autocomplete="off"></label><label class="close-confirm"><input type="checkbox" name="confirm" required> Confirm exact această selecție, stările și referințele, fără efect legal.</label><button class="btn" '+(busy?'disabled':'')+'>Salvează revizia</button></form>');
    h+=(review?disclosure('Revino la selecția categorii și dovezi (schimbarea anulează previzualizarea)',annualForm):annualForm);h+=disclosure('Istoric dosar · '+(data.history||[]).length,section('Istoric dosar',(data.history||[]).map(x=>'<div class="close-history"><strong>'+esc(LABEL[x.state])+' · '+esc(x.version)+'</strong><p>'+esc(x.reason)+'</p><small>'+esc(x.created_at)+'</small></div>').join('')||'<p class="empty">Nicio revizie.</p>'));
   }else{
    const s=data.saved;h+=section('3 · Verificarea înainte de descărcare',s&&s.state==='prepared'&&!data.stale?'<p>'+esc(s.snapshot.documents.length)+' originale selectate · 12 sigilii lunare. La descărcare se verifică din nou toate amprentele, revizia și accesul. Limita este 4 MB/original și 8 MB total.</p><ul>'+s.snapshot.documents.map(d=>'<li>'+esc(d.name)+' <small>('+esc(d.sha256.slice(0,12))+'…)</small></li>').join('')+'</ul><form data-close="pack"><label class="close-confirm"><input type="checkbox" name="confirm" required> Confirm descărcarea privată a selecției; arhiva locală nu este criptată.</label><button class="btn" '+(busy?'disabled':'')+'>Descarcă ZIP verificat</button></form>':'<p class="notice">Pregătește mai întâi dosarul anual (an încheiat, 12 luni sigilate, categorii rezolvate și cel puțin un original revizuit). Sursele modificate impun o nouă revizie.</p>');
   }
  }
  root.innerHTML='<div class="close-studio">'+h+'</div>';
  if(mode==='annual'&&client&&data){
   const key=client+value;if(opening?.key!==key){opening={key,el:document.createElement('section')};root.firstElementChild.append(opening.el);mountYearOpening(opening.el,{api,post,client,year:String(value),notify})}
   else root.firstElementChild.append(opening.el);
  }
 }
 async function load(c=client,v=value){const token=++epoch;client=c;value=v;data=null;review=null;busy=true;error='';render();try{
  const q=new URLSearchParams({client,mode,[mode==='month'?'period':'year']:String(value)});const res=await api(base+'?'+q);
  if(!alive()||token!==epoch)return;data=res;checks=blankChecks().map(c=>res.saved?.snapshot?.checks?.find(x=>x.category===c.category)||c);state=res.saved?.state||'draft';
 }catch(e){if(token===epoch)error=e.message;}finally{if(token===epoch){busy=false;render();}}}
 const input=event=>{if(event.target.closest('[data-close="annual"]')&&review){review=null;const panel=root.querySelector('[data-close="annual-confirm"]')?.closest('section');if(panel)panel.remove();}};
 async function submit(event){
  const f=event.target.closest('form[data-close]');if(!f||!root.contains(f))return;event.preventDefault();if(busy)return;
  const x=read(f),act=f.dataset.close;if(act==='filter'){await load(x.client,x.value);return;}
  if(!data)return;const token=++epoch;
  if(act==='annual'){checks=CATEGORIES.map(([category],i)=>({category,state:x['state-'+i]||'pending',document:x['doc-'+i]||'',note:x['note-'+i]||''}));state=x.state;review=null;}
  const savedReview=review;busy=true;error='';render();
  try{
   if(act==='seal'){
    const sealed=data.latest?.state==='sealed';
    const result=await post(base,{client,action:sealed?'reopen':'seal',period:value,version:data.latest?.version||0,source_hash:sealed?data.latest.source_hash:data.current.hash,reason:x.reason,confirm:x.confirm==='on'});
    if(token===epoch){data=result;notify(sealed?'Luna de lucru a fost redeschisă.':'Ciornele lunii au fost sigilate.');}
   }else if(act==='annual'){
    const result=await post(base,{client,action:'preview-annual',year:String(value),version:data.saved?.version||0,state,checks});
    if(token===epoch)review=result;
   }else if(act==='annual-confirm'&&savedReview){
    const result=await post(base,{client,action:'save-annual',year:String(value),version:data.saved?.version||0,state:savedReview.state,checks:savedReview.snapshot.checks,source_hash:savedReview.hash,reason:x.reason,confirm:x.confirm==='on'});
    if(token===epoch){data=result;checks=result.saved.snapshot.checks;state=result.saved.state;review=null;notify('Revizie anuală salvată.');}
   }else if(act==='pack'){
    const r=await fetch('/api'+base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client,action:'pack',year:String(value),version:data.saved.version,source_hash:data.saved.source_hash,confirm:x.confirm==='on'})});
    if(!r.ok){let er;try{er=await r.json()}catch{}throw Error(er?.error||'Descărcare indisponibilă.');}
    if(!r.headers.get('Content-Type')?.startsWith('application/zip'))throw Error('Răspuns de arhivă nevalid.');
    const blob=await r.blob();if(!alive()||token!==epoch)return;
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Pregatire-anuala-'+value+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Pachetul a fost verificat și descărcat.');
   }
  }catch(e){if(token===epoch){error=e.message;if(act==='annual-confirm')review=null;}}finally{if(token===epoch){busy=false;render();}}
 }
 root.addEventListener('input',input);root.addEventListener('submit',submit);render();
 return ()=>{disposed=true;++epoch;root.removeEventListener('input',input);root.removeEventListener('submit',submit);};
}
