import {practiceFlowGuide,practiceBoundary,practiceDetail,practiceScope,practicePrimary,focusPracticePanels} from './practice-flow-ui.js';
import {FEE_CURRENCIES,feeMinor} from './practice-fees-renewals.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const input=(name,label,value='',type='text',attrs='')=>'<label class="pfr-field">'+esc(label)+'<input name="'+name+'" value="'+esc(value)+'" type="'+type+'" '+attrs+'></label>';
const select=(name,label,options,v)=>'<label class="pfr-field">'+esc(label)+'<select name="'+name+'" required><option value="">Selectează…</option>'+options.map(([k,t])=>'<option value="'+esc(k)+'" '+(k===v?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
const btn=(a,label)=>'<button class="btn secondary small" type="button" data-pfr="'+a+'">'+esc(label)+'</button>';
const panel=(title,body)=>'<section class="panel pfr-panel"><h3>'+esc(title)+'</h3>'+body+'</section>';
const conf=(label,button='Salvează')=>'<label class="pfr-confirm"><input name="confirm" type="checkbox" required> '+esc(label)+'</label><button class="btn">'+esc(button)+'</button>';
const money=(n,c)=>new Intl.NumberFormat('ro-RO',{style:'currency',currency:c,minimumFractionDigits:2}).format(n/100);
const state={open:'Declarat',partial:'Parțial încasat declarat',overdue:'Termen depășit',collected:'Încasat declarat integral',void:'Anulat privat',review:'De analizat',continue:'Continuare propusă',cancel:'Încetare propusă',stale:'Sursă modificată / arhivată',unset:'Dată de reînnoire nedeclarată',receipt:'Încasare declarată',reverse:'Inversare declarativă'};
function feeScope(d){
 const contracts=d?.contracts||[],tasks=d?.tasks||[];
 const pick=(name,title,items)=>'<label class="pfr-field">'+title+'<select name="'+name+'"><option value="">Alege</option>'+items.map(([id,label])=>'<option value="'+esc(id)+'">'+esc(label)+'</option>').join('')+'</select></label>';
 return select('basis','Încadrarea serviciului',[['manual','Onorariu independent, fără legătură'],['subscription','Abonament lunar fix'],['extra','Intervenție în afara abonamentului']],'')+
 '<div data-contract hidden>'+(contracts.length>100?'Lista depășește 100 de contracte. Verifică arhiva.':pick('contract','Contract activ în luna serviciului',contracts.map(x=>[x.id,x.title+' · '+(x.reference||x.id)])))+'</div>'+
 '<div data-extra hidden>'+(tasks.length>100?'Sunt peste 100 de sarcini finalizate. Lista necesită restrângere.':pick('task','Sarcină finalizată · timp propriu înregistrat',tasks.map(x=>[x.id,x.title+' · '+x.seconds+' s · '+x.id.slice(-6)])))+
 input('approval','Referința aprobării intervenției','','text','maxlength="160"')+
 '<label><input name="approved" type="checkbox"> Confirm aprobarea separată și faptul că intervenția nu este inclusă în abonament.</label></div>';
}
export function practiceFeesRenewalsHTML(st,clients){
 const {filters:f,data:d,editor:e,history:h}=st,renew=f.mode==='renewals',today=d?.today||'';
 const context=practiceScope(clients,f.client,renew?'':f.period);
 const guide=practiceFlowGuide({step:e?2:h?3:d?2:1,steps:renew?['Alege firma','Revizuiește contractul','Consultă decizia']:['Alege firma și luna','Declară sau încasează','Consultă istoricul'],next:e?'Completează numai fișa deschisă și confirmă salvarea.':h?'Consultă versiunile păstrate sau închide istoricul.':d?(renew?(d.rows.length?'Alege contractul pentru decizia analizată.':'Nu există contracte sursă pentru această firmă.'):(d.rows.length?'Declară o încasare sau adaugă un onorariu nou.':'Declară primul onorariu al lunii.')):'Selectează firma'+(renew?'.':' și luna serviciului.'),scope:context});
 let out=guide+'<div class="intel-header"><span class="eyebrow">CABINET · EVIDENȚĂ PRIVATĂ</span><h2>'+(renew?'Decizii de reînnoire contracte':'Onorarii ale cabinetului')+'</h2><p>'+(renew?'Fișe comerciale existente, date de reînnoire declarate separat și decizii private.':'Evidență separată a onorariilor declarate și încasărilor declarate, pe firmă și lună de serviciu.')+'</p></div><div class="pfr-controls">'+btn('mode:fees','Onorarii')+btn('mode:renewals','Reînnoiri')+'</div>'+practiceBoundary(renew?'Decizie internă, fără modificarea contractului.':'Onorarii declarate, fără facturare sau plată.',renew?'Nu se semnează, nu se anulează și nu se modifică niciun contract. Data de facturare periodică a contractului nu este data de reînnoire.':'Nu se preiau onorariile estimate din jurnalul cabinetului sau facturile firmei. Nu se generează documente contabile, nu se efectuează plăți și nu se trimit mesaje.')+panel('Selecție','<form data-pfr-form="filters" class="pfr-form">'+select('client','Firmă',clients.map(c=>[c.id,c.name]),f.client)+(renew?'':input('period','Luna serviciului',f.period,'month','min="2000-01" max="2099-12" required'))+'<button class="btn">Arată onorariile</button></form>');
 if(st.loading)return out+'<p role="status">Se încarcă…</p>';
 if(st.error)return out+'<p class="error" role="alert">'+esc(st.error)+'</p>'+btn('reload','Reîncarcă');
 if(!d)return out;
 if(!renew){
  out+=panel('Totaluri separate pe monede','<p class="mini">Onorariile anulate sunt excluse. Totalurile cuprind toate paginile acestei firme și luni de serviciu, inclusiv încasările declarate ulterior.</p>'+(d.totals.length?d.totals.map(t=>'<div class="pfr-stats"><strong>'+esc(t.currency)+'</strong><span>Declarat '+esc(money(t.charged_minor,t.currency))+'</span><span>Încasat declarat '+esc(money(t.received_minor,t.currency))+'</span><span>Diferență '+esc(money(t.remaining_minor,t.currency))+'</span></div>').join(''):'<p class="empty">Niciun onorariu activ declarat.</p>')+practicePrimary(btn('new-fee','Declară onorariu')));
  out+=panel('Onorarii declarate',d.rows.map((r,i)=>'<article class="pfr-row"><strong>'+esc(r.label)+' · '+esc(r.reference)+'</strong>'+(r.link?'<p>'+esc(r.link.contract_title+' · '+(r.link.basis==='subscription'?'Abonament lunar':r.link.task_title+' · '+r.link.seconds+' s · aprobare '+r.link.approval))+'</p>':'')+'<p>'+esc(state[r.state])+' · '+esc(r.charged_on)+' · scadență '+esc(r.due_on)+'</p><p>Declarat '+esc(money(r.amount_minor,r.currency))+' · Încasat declarat '+esc(money(r.received_minor,r.currency))+' · Diferență '+esc(money(r.remaining_minor,r.currency))+'</p><div class="pfr-controls">'+(!r.voided&&r.remaining_minor>0?btn('receipt:'+i,'Declară încasare'):'')+(!r.voided&&r.received_minor===0?btn('void:'+i,'Anulează evidența'):'')+btn('history:'+i,'Istoric și inversări')+'</div></article>').join('')||'<p class="empty">Nicio înregistrare.</p>');
 }else{
  out+=panel('Contracte sursă',d.rows.map((r,i)=>'<article class="pfr-row"><strong>'+esc(r.title)+'</strong><p>'+esc(r.counterparty)+' · '+esc(r.reference||'Fără referință')+'</p><p class="mini">Interval sursă: '+esc(r.start_date||'Nespecificat')+' – '+esc(r.end_date||'Nespecificat')+' · Data planificării comerciale: '+esc(r.next_date||'Nespecificată')+'</p><p>'+esc(state[r.status]||r.status)+' · Reînnoire explicită: '+esc(r.renewal_date||'Nespecificată')+'</p>'+(r.reason?'<p>Motiv privat: '+esc(r.reason)+'</p>':'')+(r.status==='stale'?'<p class="notice">Decizia veche este neactuală. Compară sursa curentă înainte de o nouă declarație.</p>':'')+'<div class="pfr-controls">'+(!r.archived_at?btn('renew:'+i,r.renewal_id?'Revizuiește decizia':'Declară data și decizia'):'')+(r.renewal_id?btn('history:'+i,'Istoric'):'')+'</div></article>').join('')||'<p class="empty">Nicio fișă comercială sursă. Adaugă una din Contracte comerciale.</p>');
 }
 out+='<div class="pfr-controls">'+(f.after?btn('first','Prima pagină'):'')+(d.next?btn('next','Pagina următoare'):'')+'</div>';
 if(e){
  const r=e.row||{};
  let body='';
  if(e.kind==='new-fee')body=feeScope(d)+input('label','Serviciu declarat','','text','required maxlength="160"')+input('reference','Referință distinctă proprie','','text','required maxlength="100"')+select('currency','Monedă explicită',FEE_CURRENCIES.map(c=>[c,c]),'')+input('amount','Sumă declarată (max. două zecimale)','','text','required inputmode="decimal"')+input('charged_on','Data declarării onorariului',today,'date','max="'+esc(today)+'" required')+input('due_on','Scadență explicită','','date','required')+conf('Confirm onorariul propriu declarat, fără facturare.');
  else if(e.kind==='receipt')body='<p>Diferența înaintea încasării: '+esc(money(r.remaining_minor,r.currency))+'</p>'+input('amount','Sumă declarată · '+r.currency,'','text','inputmode="decimal" required')+input('reference','Referință unică a încasării','','text','maxlength="100" required')+input('receipt_on','Data încasării declarate',today,'date','min="'+esc(r.charged_on)+'" max="'+esc(today)+'" required')+input('note','Notă privată','','text','maxlength="400" required')+conf('Confirm exclusiv înregistrarea încasării declarate, nu transfer de bani.');
  else if(e.kind==='void'||e.kind==='reverse')body='<p>Operațiunea corectează numai evidența privată și păstrează istoricul.</p>'+input('note','Motivul corecției','','text','maxlength="400" required')+conf('Confirm corecția declarativă.');
  else if(e.kind==='renew')body='<p>Sursă: '+esc(r.title)+' · '+esc(r.counterparty)+'</p>'+practiceDetail('Revizia sursei','<p class="mini">'+esc(r.revision)+'</p>')+input('renewal_date','Data explicită de reînnoire',r.status==='stale'?'':r.renewal_date||'','date','required')+select('decision','Decizie privată',[['review','De analizat'],['continue','Continuare propusă'],['cancel','Încetare propusă']],r.status==='stale'?'':r.decision||'')+input('reason','Motivul deciziei','','text','maxlength="400" required')+conf('Confirm sursa ca fișă pentru serviciu și decizia privată. Nu modifică și nu semnează contractul.');
  out+=panel('Editor privat','<form data-pfr-form="save" class="pfr-form">'+body+btn('close-editor','Renunță')+'</form>');
 }
 if(h){
  if(h.events){
   const reversed=new Set(h.events.filter(x=>x.kind==='reverse').map(x=>x.reversal_of));
   out+=panel('Istoric imuabil · '+h.fee.label,h.events.map((x,i)=>'<article class="pfr-row"><strong>'+esc(state[x.kind])+' · '+esc(x.created_at)+'</strong><p>'+esc(x.note)+'</p>'+(x.kind==='receipt'?'<p>'+esc(money(x.amount_minor,h.fee.currency))+' · '+esc(x.reference)+' · '+esc(x.receipt_on)+(reversed.has(x.id)?' · Inversată':'')+'</p>':'')+(!h.fee.voided&&x.kind==='receipt'&&!reversed.has(x.id)?btn('reverse:'+i,'Inversează declarația'):'')+'</article>').join('')+btn('close-history','Închide istoricul'));
  }else out+=panel('Istoric imuabil',h.versions.map(v=>'<article class="pfr-row"><strong>Versiunea '+v.version_no+' · '+esc(state[v.decision])+' · '+esc(v.renewal_date)+'</strong><p>'+esc(v.reason)+'</p><p class="mini">Sursă: '+esc(v.source_snapshot.title)+' · '+esc(v.source_revision)+'</p></article>').join('')+btn('close-history','Închide istoricul'));
 }
 return out;
}
export function mountPracticeFeesRenewals(el,{api,clients=[],initial={},notify=()=>{},onFilters}){
 const path='/practice-fees-renewals';let disposed=false,epoch=0,st={filters:{mode:initial.mode==='renewals'?'renewals':'fees',client:initial.client||'',period:initial.period||new Date().toISOString().slice(0,7),after:''},data:null,history:null,editor:null,error:'',loading:false};
 const live=()=>!disposed&&el.isConnected,draw=()=>{if(live()){el.classList.add('practice-fees-renewals');el.innerHTML=practiceFeesRenewalsHTML(st,clients);
 const basis=el.querySelector('select[name=basis]');
 if(basis)basis.onchange=()=>{
  el.querySelector('[data-contract]').hidden=basis.value!=='subscription'&&basis.value!=='extra';
  el.querySelector('[data-extra]').hidden=basis.value!=='extra';
  basis.form.elements.approved.checked=false;basis.form.elements.confirm.checked=false;
 };
 focusPracticePanels(el,{active:st.editor?'[data-pfr-form="save"]':st.history?'[data-pfr="close-history"]':'',secondary:['[data-pfr="new-fee"]','[data-pfr^="history:"]','[data-pfr^="renew:"]'],preferred:'[data-pfr="new-fee"]'})}};
 async function load(f=st.filters){const n=++epoch;st={...st,filters:f,data:null,history:null,editor:null,error:'',loading:true};onFilters?.(f);draw();try{
  const {mode,client,period,after}=f;
  const d=client?await api(path+'?'+new URLSearchParams({mode,client,after,...(mode==='fees'?{period,work:'1'}:{})})):null;
  if(live()&&n===epoch){st={...st,data:d,loading:false};draw()}
 }catch(e){if(live()&&n===epoch){st={...st,error:e.message,loading:false};draw()}}}
 const submit=async ev=>{
  const form=ev.target.closest('[data-pfr-form]');if(!form||!el.contains(form))return;ev.preventDefault();const v=Object.fromEntries(new FormData(form));
  if(form.dataset.pfrForm==='filters'){void load({...st.filters,client:v.client,period:v.period||st.filters.period,after:''});return}
  if(!st.editor)return;
  const n=epoch,e=st.editor,r=e.row||{},controls=[...form.elements];controls.forEach(x=>x.disabled=true);
  try{if(v.confirm!=='on')throw Error('Confirmă operațiunea.');let endpoint,payload={confirm:true};
   if(e.kind==='new-fee'){feeMinor(v.amount);endpoint='/fees';
    if(v.basis!=='manual'){
     const c=st.data.contracts.find(x=>x.id===v.contract);
     if(!c)throw Error('Alege contractul aplicabil.');
     payload.work={basis:v.basis,contract_id:c.id,revision:c.revision,title:c.title};
     if(v.basis==='extra'){
      const task=st.data.tasks.find(x=>x.id===v.task);
      if(!task||!v.approval.trim()||v.approved!=='on')throw Error('Selectează lucrarea și confirmă aprobarea separată.');
      Object.assign(payload.work,{task_id:task.id,task_title:task.title,seconds:task.seconds,approval:v.approval.trim(),approved:true});
     }
    }
    Object.assign(payload,{client:st.filters.client,period:st.filters.period,label:v.label,reference:v.reference,currency:v.currency,amount:v.amount,charged_on:v.charged_on,due_on:v.due_on})}
   else if(e.kind==='renew'){endpoint='/renewals';Object.assign(payload,{client:st.filters.client,contract_id:r.id,source_revision:r.revision,revision:r.renewal_revision??null,renewal_date:v.renewal_date,decision:v.decision,reason:v.reason})}
   else{endpoint='/fees/'+r.id+'/'+e.kind;Object.assign(payload,{revision:r.revision,note:v.note});if(e.kind==='receipt'){feeMinor(v.amount);Object.assign(payload,{amount:v.amount,reference:v.reference,receipt_on:v.receipt_on})}if(e.kind==='reverse')payload.receipt_id=e.receipt.id}
   await api(path+endpoint,{method:'POST',body:JSON.stringify(payload)});if(live()&&n===epoch){notify('Evidența privată a fost salvată.');await load()}
  }catch(e){if(live()&&n===epoch){form.querySelector('[role=alert]')?.remove();const msg=document.createElement('p');msg.className='error';msg.setAttribute('role','alert');msg.textContent=e.message||'Salvarea nu a reușit.';form.append(msg)}}finally{if(form.isConnected)controls.forEach(x=>x.disabled=false)}
 };
 const click=async ev=>{
  const b=ev.target.closest('[data-pfr]');if(!b||!el.contains(b))return;const [act,arg]=b.dataset.pfr.split(':'),i=Number(arg);
  if(act==='mode'){void load({...st.filters,mode:arg,after:''});return}
  if(act==='reload'){void load();return}
  if(act==='first'||act==='next'){void load({...st.filters,after:act==='first'?'':st.data.next});return}
  if(act==='close-history'||act==='close-editor'){st[act==='close-history'?'history':'editor']=null;draw();return}
  if(act==='history'){const r=st.data.rows[i],n=epoch,kind=st.filters.mode==='renewals'?'renewals':'fees';try{const history=await api(path+'/'+kind+'/'+(kind==='fees'?r.id:r.renewal_id)+'/history');if(live()&&n===epoch){st={...st,history,editor:null};draw()}}catch(e){if(live())notify(e.message)}return}
  if(act==='new-fee')st.editor={kind:act};
  else if(act==='reverse')st.editor={kind:act,row:st.history.fee,receipt:st.history.events[i]};
  else if(['receipt','void','renew'].includes(act))st.editor={kind:act,row:st.data.rows[i]};
  else return;draw();el.querySelector('[data-pfr-form="save"]')?.scrollIntoView({block:'nearest'});
 };
 el.addEventListener('submit',submit);el.addEventListener('click',click);void load();
 return()=>{disposed=true;epoch++;el.classList.remove('practice-fees-renewals');el.removeEventListener('submit',submit);el.removeEventListener('click',click)};
}