import {presentCommerceWorkflow} from './commerce-workflow-ui.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const retailTenderMoney=n=>Number.isSafeInteger(n)?(n<0?'-':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0'):'';
const money=n=>Number.isSafeInteger(n)?retailTenderMoney(n)+' RON':'Nespecificat';
const states={pending:'De verificat',reviewed:'Revizuit intern',cancelled:'Anulat privat'};
const panel=(title,body)=>'<section class="panel rtr-panel"><div class="panelhead"><h2>'+esc(title)+'</h2></div><div class="section">'+body+'</div></section>';
const btn=(a,label,disabled=false)=>'<button type="button" class="btn secondary small" data-rtr="'+esc(a)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const input=(name,label,v='',attrs='')=>'<label>'+esc(label)+'<input name="'+name+'" value="'+esc(v)+'" '+attrs+'></label>';
const sel=(n,label,items,v='')=>'<label>'+esc(label)+'<select name="'+n+'" required><option value="">Alege…</option>'+items.map(([k,t])=>'<option value="'+esc(k)+'" '+(k===v?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
const confirm=(label,text)=>'<label class="rtr-confirm"><input type="checkbox" name="confirm" required> '+esc(label)+'</label><button class="btn">'+esc(text)+'</button>';
const fields={cash:'Numerar',card:'Card',other:'Alte mijloace',total:'Total'};
function sourceHTML(s){if(!s)return '<p class="notice">Sursa nu mai este disponibilă.</p>';return '<p><strong>'+esc(s.name)+'</strong> · Nr. Z '+esc(s.number||'Nespecificat')+' · Aparat '+esc(s.device||'Nespecificat')+' · '+esc(s.day||'')+'</p><dl class="rtr-totals">'+Object.keys(fields).map(k=>'<div><dt>'+esc(fields[k])+'</dt><dd>'+esc(money(s[k+'_cents']))+'</dd></div>').join('')+'</dl><p class="mini">'+(s.breakdown_complete?'Defalcare locală disponibilă.':'Defalcare incompletă; valorile lipsă nu sunt zero.')+'</p>'}
function snapshotHTML(s){if(!s)return '<p>Fotografie indisponibilă.</p>';const c=s.comparison||{},o=s.observed||{};return '<h3>Raport Z · fotografie salvată</h3>'+sourceHTML(s.source)+'<h3>Valori declarate independent</h3><p>Referință: '+esc(o.reference||'Nespecificată')+'</p><div class="rtr-scroll" tabindex="0" aria-label="Comparație mijloace de încasare"><table><thead><tr><th scope="col">Mijloc</th><th scope="col">Z</th><th scope="col">Declarat</th><th scope="col">Diferență</th></tr></thead><tbody>'+Object.keys(fields).map(k=>'<tr><th scope="row">'+fields[k]+'</th><td>'+esc(money(s.source?.[k+'_cents']))+'</td><td>'+esc(money(o[k+'_cents']))+'</td><td>'+esc(money(c[k+'_difference_cents']))+'</td></tr>').join('')+'</tbody></table></div><p class="notice">'+(c.state==='complete'?'Comparație aritmetică completă pe aceste date; nu confirmă încasarea ori contabilitatea.':'Comparație incompletă; nu se presupun valori lipsă.')+'</p>'+(s.settlement?'<h3>Decont card declarat independent</h3><p>Referință: '+esc(s.settlement.reference)+'</p><p>Decont '+esc(money(s.settlement.settlement_cents))+' · Comision '+esc(money(s.settlement.fee_cents))+' · Diferență '+esc(money(s.settlement.difference_cents))+'</p>':'<p class="mini">Niciun decont card declarat.</p>')}
function rowHTML(r){return '<article class="rtr-row"><strong>'+esc(r.snapshot?.source?.name||r.document_id)+' · '+esc(states[r.state]||r.state)+'</strong><p>Versiunea '+esc(r.version)+' · '+esc(r.day)+'</p>'+(r.stale?'<p class="notice">Sursa s-a modificat sau nu mai este disponibilă. Revizuire neactuală.</p>':'')+(r.reason?'<p>Motiv: '+esc(r.reason)+'</p>':'')+'<p class="rtr-hash">Amprentă sursă: '+esc(r.source_hash||'Nespecificată')+'</p>'+snapshotHTML(r.snapshot)+'</article>'}
export function mountRetailTenderReview(root,{api,post,clients=[],notify=()=>{}}){
 const base='/retail-tender-review';let client='',day='',data=null,page=0,selected=null,detail=null,history=null,error='',busy=false,disposed=false,epoch=0,editor=false,formDraft=null;
 const alive=()=>!disposed&&root.isConnected,q=(path,params)=>base+path+'?'+new URLSearchParams(params);
 const read=f=>Object.fromEntries(new FormData(f));
 const defaultDraft=(r)=>{const o=r?.snapshot?.observed,s=r?.snapshot?.settlement;return {observed_reference:o?.reference||'',cash:retailTenderMoney(o?.cash_cents),card:retailTenderMoney(o?.card_cents),other:retailTenderMoney(o?.other_cents),settlement:retailTenderMoney(s?.settlement_cents),fee:retailTenderMoney(s?.fee_cents),settlement_reference:s?.reference||''}};
 const initialDay=()=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Bucharest'}).formatToParts(new Date()).filter(x=>['year','month','day'].includes(x.type)).reduce((a,x)=>({...a,[x.type]:x.value}),{});
 const date=initialDay();day=date.year+'-'+date.month+'-'+date.day;
 function render(){
  if(!alive())return;
  let h=panel('Control raport Z · mijloace de încasare','<p class="notice">Comparație privată între un singur raport Z local și valori declarate din dovezi independente. Fără postare, reconciliere bancară, confirmare fiscală sau transmitere. Nu completa valori lipsă cu zero.</p><form class="rtr-form" data-rtr-form="filter">'+sel('client','Firmă',clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')]),client)+input('day','Ziua raportului',day,'type="date" required min="2000-01-01" max="2099-12-31"')+'<button class="btn">Deschide ziua</button></form>'+(busy?'<p role="status">Se încarcă…</p>':'')+(error?'<p role="alert" class="error">'+esc(error)+'</p>':''));
  if(data){
   h+=panel('Rapoarte Z disponibile','<p class="mini">Selectează explicit un raport pentru comparație. Limita surselor: '+esc(data.source_limit??'')+'.</p>'+(data.sources||[]).map((s,i)=>'<article class="rtr-row">'+sourceHTML(s)+btn('source:'+i,'Deschide sursa')+'</article>').join('')+(data.sources?.length?'':'<p class="empty">Niciun raport eligibil.</p>'));
   h+=panel('Controale private salvate',(data.rows||[]).map((r,i)=>rowHTML(r)+btn('row:'+i,'Deschide controlul')+' '+btn('history:'+i,'Istoric')).join('')||'<p class="empty">Niciun control salvat.</p>')+'<div class="rtr-actions">'+btn('first','Prima pagină',!page)+btn('next','Pagina următoare',data.next==null||data.next===false)+'</div>';
  }
  if(detail){
   const r=detail.control;
   h+=panel('Sursa aleasă · stare curentă',sourceHTML(detail.source)+'<p class="rtr-hash">SHA-256: '+esc(detail.source_hash||'Nespecificată')+'</p>'+(detail.stale?'<p class="notice">Controlul existent nu mai este actual față de sursă.</p>':'')+(detail.source_valid?'<p class="mini">Sursă disponibilă pentru comparație locală.</p>':'<p class="notice">Sursa nu poate fi folosită pentru o nouă comparație.</p>')+btn('close','Închide sursa')+(detail.source_valid&&r?.state!=='cancelled'?btn('edit',r?'Corectează declarația':'Declară valori independente'):''));
   if(r){h+=panel('Ultima versiune păstrată',rowHTML(r)+'<div class="rtr-actions">'+btn('current-history','Istoric')+'</div>'+(r.state!=='cancelled'?'<form class="rtr-form" data-rtr-form="review">'+sel('state','Decizie internă',Object.entries(states),r.state)+input('reason','Motiv privat','','required maxlength="400"')+confirm('Confirm decizia numai pentru evidența privată, fără efecte fiscale.','Salvează decizia')+'</form>':''));}
   if(editor&&detail.source_valid){
    const d=formDraft||defaultDraft(r),attrs='inputmode="decimal" maxlength="18" placeholder="Ex. 123,45"';
    h+=panel(r?'Corectură · versiune nouă':'Comparație privată nouă','<p class="mini">Transcrie dintr-o sursă independentă, nu din raportul Z. Lasă necompletat dacă valoarea nu este disponibilă; scrie 0 numai dacă este zero explicit. Pentru decont card, toate cele trei câmpuri se completează împreună sau se lasă libere.</p><form class="rtr-form" data-rtr-form="save">'+input('observed_reference','Referință dovadă independentă',d.observed_reference,'required maxlength="180"')+input('cash','Numerar · RON',d.cash,attrs)+input('card','Card · RON',d.card,attrs)+input('other','Alte mijloace · RON',d.other,attrs)+input('settlement','Decont card · RON (opțional)',d.settlement,attrs)+input('fee','Comision card · RON (opțional)',d.fee,attrs)+input('settlement_reference','Referință decont card (opțional)',d.settlement_reference,'maxlength="180"')+confirm('Confirm valorile și sursele declarate. Nu sunt plăți, încasări sau validări fiscale.','Salvează comparația')+btn('cancel-edit','Renunță')+'</form>');
   }
  }
  if(history)h+=panel('Istoric de versiuni · control privat',(history.versions||[]).map(rowHTML).join('')||'<p class="empty">Nicio versiune.</p>')+btn('history-close','Închide istoricul');
  root.innerHTML='<div class="retail-tender-review">'+h+'</div>';presentCommerceWorkflow(root,'retail-tender-review',{phase:!data?1:detail?.control&&!editor||history?3:2,context:'[data-rtr-form=filter]',focus:editor?['[data-rtr=close]','[data-rtr-form=save]']:detail?['[data-rtr=close]','[data-rtr-form=review]']:history?['[data-rtr=history-close]']:[],fold:['[data-rtr^="source:"]','[data-rtr^="row:"]'],primary:editor?'[data-rtr-form=save] button.btn:not([data-rtr])':detail?.control?'[data-rtr-form=review] button.btn:not([data-rtr])':detail?'[data-rtr=edit]':data?'[data-rtr^="source:"]':'[data-rtr-form=filter] button'});
  if(busy)root.querySelectorAll('button,input,textarea,select').forEach(e=>e.disabled=true)
 }
 async function act(fn,apply){if(busy)return;const n=++epoch;busy=true;error='';render();try{const r=await fn();if(alive()&&epoch===n)apply(r)}catch(e){if(alive()&&epoch===n)error=e.message||'Operațiunea a eșuat.'}finally{if(alive()&&epoch===n){busy=false;render()}}}
 const load=(p=0)=>api(q('',{client,day,page:p}));const loadSource=id=>api(q('/source',{client,day,document:id}));
 const clear=()=>{selected=null;detail=null;history=null;editor=false;formDraft=null};
 function selectSource(id){clear();selected=id;void act(()=>loadSource(id),r=>detail=r)}
 async function saveAndReload(path,payload){await post(base+path,payload);return {data:await load(page),detail:await loadSource(selected)}}
 function submitted(e){const f=e.target.closest('[data-rtr-form]');if(!f)return;e.preventDefault();if(busy)return;const v=read(f),a=f.dataset.rtrForm;
  if(a==='filter'){client=v.client;day=v.day;data=null;page=0;clear();void act(()=>load(),r=>data=r)}
  if(a==='save'&&detail?.source_valid&&v.confirm){formDraft=v;const p={client,document_id:selected,day,source_hash:detail.source_hash,observed_reference:v.observed_reference,cash:v.cash.trim()||null,card:v.card.trim()||null,other:v.other.trim()||null,settlement:v.settlement.trim()||null,fee:v.fee.trim()||null,settlement_reference:v.settlement_reference.trim()||null,confirm:true};if(detail.control){p.id=detail.control.id;p.version=detail.control.version}void act(()=>saveAndReload('',p),r=>{data=r.data;detail=r.detail;history=null;editor=false;formDraft=null;notify('Comparație privată salvată.')})}
  if(a==='review'&&detail?.control&&v.confirm){const r=detail.control;void act(()=>saveAndReload('/'+encodeURIComponent(r.id)+'/review',{client,version:r.version,state:v.state,reason:v.reason,confirm:true}),r=>{data=r.data;detail=r.detail;history=null;editor=false;formDraft=null;notify('Decizie privată salvată.')})}
 }
 function clicked(e){const b=e.target.closest('[data-rtr]');if(!b||busy)return;const [a,i]=b.dataset.rtr.split(':'),n=Number(i);
  if(a==='source'&&data.sources[n])selectSource(data.sources[n].id);
  else if(a==='row'&&data.rows[n])selectSource(data.rows[n].document_id);
  else if(a==='history'||a==='current-history'){const r=a==='history'?data.rows[n]:detail.control;if(r)void act(()=>api(q('/'+encodeURIComponent(r.id)+'/history',{client})),x=>history=x)}
  else if(a==='history-close'){history=null;render()}
  else if(a==='close'){clear();render()}
  else if(a==='edit'){editor=true;formDraft=defaultDraft(detail.control);render()}
  else if(a==='cancel-edit'){editor=false;formDraft=null;render()}
  else if(a==='first'||a==='next'){const p=a==='first'?0:(data.next===true?page+1:data.next);if(p!=null&&p!==false){clear();void act(()=>load(p),r=>{data=r;page=p})}}
 }
 root.addEventListener('submit',submitted);root.addEventListener('click',clicked);render();return()=>{disposed=true;epoch++;root.removeEventListener('submit',submitted);root.removeEventListener('click',clicked)};
}
