import {minorText} from './amounts.js';
import {prepFlow,prepContext,prepDisclosure} from './fiscal-prep-flow-ui.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fiscalMoneyInput=n=>Number.isSafeInteger(n)?(n<0?'-':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0'):'';
const money=n=>Number.isSafeInteger(n)?minorText(n)+' RON':'Nespecificat';
const modes={rol:'Fișă ROL · comparație declarată',treasury:'Trezorerie · comparație declarată',notice:'Notificări SPV · registru de dovezi',mandate:'Mandate · registru de dovezi'};
const outcomes={pending:'De verificat',investigate:'De investigat',reviewed:'Revizuit intern',closed:'Închis intern'};
const panel=(title,body)=>'<section class="panel"><div class="panelhead"><h2>'+esc(title)+'</h2></div><div class="section">'+body+'</div></section>';
const btn=(a,t,dis=false)=>'<button type="button" class="btn secondary small" data-fae="'+esc(a)+'" '+(dis?'disabled':'')+'>'+esc(t)+'</button>';
const input=(n,t,v='',attrs='')=>'<label>'+esc(t)+'<input name="'+n+'" value="'+esc(v)+'" '+attrs+'></label>';
const sel=(n,t,items,v='')=>'<label>'+esc(t)+'<select name="'+n+'" required><option value="">Alege…</option>'+items.map(([k,l])=>'<option value="'+esc(k)+'" '+(k===v?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>';
const conf=(label,text)=>'<label class="evidence-confirm"><input type="checkbox" name="confirm" required> '+esc(label)+'</label><button class="btn">'+esc(text)+'</button>';
const isCompare=m=>m==='rol'||m==='treasury';
const val=x=>x==null||x===''?'Nespecificat':esc(x);
const recordSource=d=>d.source_document_id?'<p class="evidence-hash">Document local: '+esc(d.source_document_id)+' · SHA-256: '+esc(d.source_hash||'Nespecificată')+'</p>':'<p class="mini">Fără document local asociat; sursa rămâne o declarație manuală.</p>';
const noticeLabels={owner:'Responsabil · cod intern',communicated:'Data comunicării verificate',communication_proof:'Referință dovadă comunicare',deadline:'Termen verificat',response:'Număr răspuns',receipt:'Referință recipisă'};
const paymentLabels={obligation:'Obligație (RON)',paid:'Plată (RON)',allocated:'Alocare confirmată (RON)',allocation_proof:'Referință dovadă alocare'};
function trackingForm(m,d){
 if(m==='mandate')return '';
 const notice=m==='notice';
 return '<fieldset class="evidence-wide"><legend>'+(notice?'Dosar SPV · completare manuală':'Urmărire plată · opțional')+'</legend><p class="mini">'+(notice?'Introdu un cod de responsabil fără nume sau CNP. Lasă termenul gol dacă necesită verificare. Înregistrează numai referințele documentelor.':'Lasă sumele necunoscute necompletate. Soldul se calculează numai din alocarea pentru care ai o dovadă.')+'</p><div class="evidence-form">'+Object.entries(notice?noticeLabels:paymentLabels).map(([k,t])=>input(k,t,d[k]||'',
  k==='owner'?'maxlength="100" required':['communicated','deadline'].includes(k)?'type="date"':['obligation','paid','allocated'].includes(k)?'inputmode="decimal" maxlength="17"':'maxlength="100"')).join('')+'</div></fieldset>';
}
export function trackingHTML(mode,x){
 if(!x)return '';
 if(mode==='notice')return (!x.deadline?'<p class="notice warn">Termen de verificat</p>':'')+'<dl class="evidence-totals">'+Object.entries(noticeLabels).map(([k,t])=>'<div><dt>'+t+'</dt><dd>'+val(x[k])+'</dd></div>').join('')+'</dl>';
 const state=x.balance===null?'Alocare neconfirmată':x.balance>0?'Sold deschis':'Acoperit conform alocării declarate';
 return '<p class="notice">'+state+'</p><dl class="evidence-totals">'+Object.entries({...paymentLabels,balance:'Sold rămas',unallocated:'Plată nealocată'}).map(([k,t])=>'<div><dt>'+t+'</dt><dd>'+(k==='allocation_proof'?val(x[k]):esc(money(x[k])))+'</dd></div>').join('')+'</dl>';
}
function recordHTML(r){const d=r.data||{};return '<article class="evidence-row"><strong>'+esc(d.reference||'Referință nespecificată')+' · Revizia '+esc(r.revision)+'</strong><p>Dată observată: '+val(d.observed_date)+' · '+val(r.created_at)+'</p>'+(isCompare(r.mode)?'<dl class="evidence-totals"><div><dt>Sumă externă declarată</dt><dd>'+esc(money(d.external_cents))+'</dd></div><div><dt>Sumă locală declarată</dt><dd>'+esc(money(d.local_cents))+'</dd></div><div><dt>Diferență externă − locală</dt><dd>'+esc(money(d.difference_cents))+'</dd></div></dl><p>Referință externă: '+val(d.external_reference)+' · Referință locală: '+val(d.local_reference)+'</p><p class="notice">'+(d.difference_cents===0?'Egalitate aritmetică între valorile declarate, nu confirmare de sold.':d.difference_cents==null?'Date necomparabile.':'Diferență declarativă de verificat.')+'</p>':'<p>Stare: '+esc(outcomes[d.outcome]||d.outcome||'Nespecificată')+'</p><dl class="evidence-totals"><div><dt>Revenire declarată</dt><dd>'+val(d.follow_up_date)+'</dd></div><div><dt>Revizuire declarată</dt><dd>'+val(d.review_date)+'</dd></div><div><dt>Expirare declarată</dt><dd>'+val(d.expiry_date)+'</dd></div></dl>')+trackingHTML(r.mode,d.tracking)+recordSource(d)+(r.source_stale?'<p class="notice">Dovada locală este neactuală, modificată sau indisponibilă. Nu reutiliza automat referința veche.</p>':'')+(d.note?'<p>Notă: '+esc(d.note)+'</p>':'')+'</article>'}
const blank=(r)=>{const d=r?.data||{};return {...Object.fromEntries(Object.entries(d.tracking||{}).map(([k,v])=>[k,typeof v==='number'?fiscalMoneyInput(v):v])),reference:d.reference||'',observed_date:d.observed_date||'',external_reference:d.external_reference||'',local_reference:d.local_reference||'',external_amount:fiscalMoneyInput(d.external_cents),local_amount:fiscalMoneyInput(d.local_cents),follow_up_date:d.follow_up_date||'',review_date:d.review_date||'',expiry_date:d.expiry_date||'',outcome:d.outcome||'',note:d.note||''}};
export function mountFiscalAccountEvidence(root,{api,post,clients=[],notify=()=>{},mode='',firm=''}) {
 const base='/fiscal-account-evidence',preset=Object.hasOwn(modes,mode)?mode:'',choices=Object.entries(modes).filter(([k])=>mode==='comparison'?isCompare(k):mode==='authority'?!isCompare(k):true);
 let m=preset,client='',list=null,offset=0,editor=null,draft=null,sourceChoice=null,docs=null,docOffset=0,history=null,histOffset=0,histId='',error='',busy=false,disposed=false,epoch=0;
 const alive=()=>!disposed&&root.isConnected,q=(path,params)=>base+path+'?'+new URLSearchParams(params),read=f=>Object.fromEntries(new FormData(f));
 const page=(a,o,next)=>'<div class="evidence-actions">'+btn(a+':first','Prima pagină',!o)+btn(a+':next','Pagina următoare',next==null||next===false)+'</div>';
 function render(){
  if(!alive())return;
  let h=prepFlow({steps:['Alege firma și tipul','Consultă evidențele','Consemnează / revizuiește'],current:editor!==null||history?2:list?1:0,hint:editor!==null?'Completează datele, alege dovada locală și confirmă.':history?'Consultă reviziile salvate.':list?'Adaugă o evidență nouă sau verifică o înregistrare.':'Alege firma și tipul de evidență, apoi deschide registrul.',context:prepContext(clients,client)})+panel(modes[m]||(mode==='comparison'?'Fișă ROL / Trezorerie · comparație declarată':mode==='authority'?'Notificări SPV / mandate · registru privat':'Dovezi fiscale declarate'),'<p class="notice">Registru privat. Nu consultăm SPV, ANAF sau Trezoreria; nu verificăm semnături, mandate, solduri sau termene legale. Datele, sumele și stările sunt declarate de contabil, fără depunere, plată ori notificare. Nu introduce CNP, parole, tokenuri, PIN, date personale sau alte secrete.</p><form class="evidence-form" data-fae-form="filter">'+sel('client','Firmă',clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')]),client)+(preset?'':sel('mode','Tip evidență',choices,m))+'<button class="btn">Arată evidența</button></form>'+(busy?'<p role="status">Se încarcă…</p>':'')+(error?'<p role="alert" class="error">'+esc(error)+'</p>':''));
  if(list&&editor===null&&!history){
   h+=panel('Evidențe salvate · '+modes[m],btn('new','Declară evidență nouă')+(list.records||[]).map((r,i)=>recordHTML(r)+'<div class="evidence-actions">'+btn('edit:'+i,'Revizuiește declarația')+btn('history:'+i,'Istoric')+'</div>').join('')+(list.records?.length?'':'<p class="empty">Nicio evidență declarată.</p>'))+page('list',offset,list.next);
  }
  if(editor!==null){
   const d=draft||blank(editor.id?editor:null);
   h+=panel(editor.id?'Revizie nouă · evidență privată':'Evidență privată nouă','<p class="mini">Transcrie valorile din surse independente, fără interpretare fiscală. Introdu data observată explicit; nu se deduc termene sau aplicabilitate.</p><form class="evidence-form" data-fae-form="save">'+input('reference',m==='notice'?'Număr mesaj SPV':'Referință opacă proprie',d.reference,'maxlength="100" required')+input('observed_date','Dată observată',d.observed_date,'type="date" required')+(isCompare(m)?'<p class="mini evidence-wide">Lasă suma necompletată dacă este necunoscută; zero numai dacă este explicit. Cele două referințe independente trebuie să fie distincte.</p>'+input('external_reference','Referință externă independentă',d.external_reference,'maxlength="100" required')+input('external_amount','Sumă externă declarată (RON)',d.external_amount,'inputmode="decimal" maxlength="18"')+input('local_reference','Referință locală independentă',d.local_reference,'maxlength="100" required')+input('local_amount','Sumă locală declarată (RON)',d.local_amount,'inputmode="decimal" maxlength="18"'):'<p class="mini evidence-wide">Datele opționale sunt numai cele declarate; necompletat înseamnă nespecificat.</p>'+input('follow_up_date','Revenire declarată (opțional)',d.follow_up_date,'type="date"')+input('review_date','Revizuire declarată (opțional)',d.review_date,'type="date"')+input('expiry_date','Expirare declarată (opțional)',d.expiry_date,'type="date"')+sel('outcome','Stare internă',Object.entries(outcomes),d.outcome))+trackingForm(m,d)+input('note',editor.id?'Motivul reviziei, fără date sensibile':'Notă privată, fără date sensibile',d.note,'maxlength="300" '+(editor.id?'required':''))+'<div class="evidence-wide"><h3>Dovadă locală (opțională) · metadate salvate</h3>'+(sourceChoice===null?'<p class="notice">Alege explicit o referință locală curentă sau confirmă lipsa asocierii. Verificarea privește doar metadatele salvate, nu relectura originalului R2 ori validarea ANAF.</p>':sourceChoice==='none'?'<p>Fără document local asociat.</p>':'<p>'+esc(sourceChoice.name)+' · '+esc(sourceChoice.kind)+' · '+esc(sourceChoice.status)+'</p><p class="evidence-hash">SHA-256: '+esc(sourceChoice.source_hash)+'</p>')+'<div class="evidence-actions">'+btn('no-source','Fără document local')+btn('docs','Alege document local revizuit')+'</div></div>'+conf('Confirm datele și asocierea declarate; nu confirm conformitatea fiscală ori existența unui mandat valid.','Salvează evidența')+btn('cancel','Înapoi la listă')+'</form>');
   if(docs)h+=panel('Documente locale eligibile',(docs.documents||[]).map((d,i)=>'<article class="evidence-row"><strong>'+esc(d.name)+'</strong><p>'+esc(d.kind)+' · '+esc(d.status)+'</p><p class="evidence-hash">SHA-256: '+esc(d.source_hash)+'</p>'+btn('doc:'+i,'Selectează dovada')+'</article>').join('')||'<p class="empty">Niciun document eligibil.</p>')+page('docs',docOffset,docs.next);
  }
  if(history)h+=panel('Istoric de revizii private',(history.history||[]).map(r=>recordHTML({...r,mode:r.mode||m})).join('')||'<p class="empty">Nicio revizie.</p>')+page('hist',histOffset,history.next)+btn('hist-close','Închide istoricul');
  root.innerHTML='<div class="fiscal-account-evidence">'+h+'</div>';
  if(busy)root.querySelectorAll('button,input,select,textarea').forEach(e=>e.disabled=true);
 }
 async function act(fn,apply){if(busy)return;const n=++epoch;error='';busy=true;render();try{const r=await fn();if(alive()&&epoch===n)apply(r)}catch(e){if(alive()&&epoch===n)error=e.message||'Operațiunea a eșuat.'}finally{if(alive()&&epoch===n){busy=false;render()}}}
 const load=o=>api(q('',{client,mode:m,offset:o})),loadDocs=o=>api(q('/documents',{client,offset:o})),loadHistory=o=>api(q('/'+encodeURIComponent(histId)+'/history',{client,offset:o}));
 const clearEditor=()=>{editor=null;draft=null;sourceChoice=null;docs=null;docOffset=0};const clear=()=>{clearEditor();history=null;histId='';histOffset=0};
 function remember(){const f=root.querySelector('[data-fae-form="save"]');if(f&&editor!==null){draft=read(f);delete draft.confirm}}
 function submit(e){const f=e.target.closest('[data-fae-form]');if(!f)return;e.preventDefault();if(busy)return;const v=read(f);
  if(f.dataset.faeForm==='filter'){client=v.client;m=preset||v.mode;list=null;offset=0;clear();void act(()=>load(0),r=>list=r)}
  else if(editor!==null&&v.confirm){draft=v;if(sourceChoice===null){error='Alege explicit dovada locală sau lipsa asocierii.';render();return}const d={reference:v.reference,observed_date:v.observed_date,note:v.note,source_document_id:sourceChoice==='none'?null:sourceChoice.id,source_hash:sourceChoice==='none'?null:sourceChoice.source_hash};if(isCompare(m))Object.assign(d,{external_reference:v.external_reference,local_reference:v.local_reference,external_amount:v.external_amount.trim()||null,local_amount:v.local_amount.trim()||null});else Object.assign(d,{follow_up_date:v.follow_up_date||null,review_date:v.review_date||null,expiry_date:v.expiry_date||null,outcome:v.outcome});
   if(m!=='mandate'){
    const tracking=Object.fromEntries(Object.keys(m==='notice'?noticeLabels:paymentLabels).map(k=>[k,v[k]?.trim()||null]));
    if(m==='notice'||Object.values(tracking).some(Boolean))d.tracking=tracking;
   }
   const path=editor.id?'/'+encodeURIComponent(editor.id)+'/revision':'',p=editor.id?{client,revision:editor.revision,data:d,confirm:true}:{client,mode:m,data:d,confirm:true};void act(async()=>{await post(base+path,p);return load(0)},r=>{list=r;offset=0;clear();notify('Evidență privată salvată.')})}
 }
 function click(e){const b=e.target.closest('[data-fae]');if(!b||busy)return;const [a,i]=b.dataset.fae.split(':'),n=Number(i);
  if(a==='new'){clearEditor();editor={};draft=blank(null);render();return}
  if(a==='edit'){const r=list?.records[n];if(r){clearEditor();void act(()=>api(q('/'+encodeURIComponent(r.id),{client})),x=>{editor=x.record;draft=blank(editor);draft.note=''})}return}
  if(a==='cancel'){clearEditor();render();return}
  if(a==='no-source'){remember();sourceChoice='none';docs=null;render();return}
  if(a==='docs'){remember();docOffset=0;void act(()=>loadDocs(0),r=>docs=r);return}
  if(a==='doc'){remember();const d=docs?.documents[n];if(d){sourceChoice=d;docs=null;render()}return}
  if(a==='history'){remember();const r=list?.records[n];if(r){histId=r.id;histOffset=0;void act(()=>loadHistory(0),x=>history=x)}return}
  if(a==='hist-close'){remember();history=null;render();return}
  if(i!=='first'&&i!=='next')return;remember();
  const map={list:[list,load,r=>list=r,x=>offset=x],docs:[docs,loadDocs,r=>docs=r,x=>docOffset=x],hist:[history,loadHistory,r=>history=r,x=>histOffset=x]};const z=map[a],o=i==='first'?0:z?.[0]?.next;if(!z||o==null||o===false)return;void act(()=>z[1](o),r=>{z[2](r);z[3](o)})
 }
 root.addEventListener('submit',submit);root.addEventListener('click',click);render();
 // Opened from "Astăzi": go straight to the notices of that firm.
 if(clients.some(c=>c.id===firm)){client=firm;m='notice';void act(()=>load(0),r=>list=r)}
 return()=>{disposed=true;epoch++;root.removeEventListener('submit',submit);root.removeEventListener('click',click)};
}
