import {financeFlow,financeScope,financeEmpty,financeFold} from './finance-flow-ui.js';
import {privateCsvCell as csvCell} from './reviewed-invoice-csv.js';
import {DEFERRED_CURRENCIES,DEFERRED_LIMITS,deferredMonthlyRows} from './deferred-schedules.js';
import {accountingDay} from './workflow.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DIR={expense:'Cheltuieli în avans',revenue:'Venituri în avans'};
const title=p=>DIR[p.direction]||'Plan de lucru';
const time=v=>String(v??'');
const money=(v,c)=>new Intl.NumberFormat('ro-RO',{style:'currency',currency:c,minimumFractionDigits:2,maximumFractionDigits:2}).format(v/100);
const decimal=v=>v==null?'':Math.floor(v/100)+','+String(v%100).padStart(2,'0');
export function deferredMinor(value){
 const m=String(value??'').trim().match(/^(\d{1,8})(?:[.,](\d{1,2}))?$/);
 if(!m)throw Error('Introdu o valoare pozitivă cu maximum 2 zecimale.');
 const n=Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n<1||n>9999999999)throw Error('Valoarea este în afara limitei.');
 return n;
}
const btn=(act,label,disabled=false)=>'<button type="button" class="btn secondary small" data-deferred="'+esc(act)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const input=(name,label,value='',type='text',attrs='')=>'<div class="field"><label for="deferred-'+name+'">'+esc(label)+'</label><input id="deferred-'+name+'" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></div>';
const select=(name,label,values,value='',required=false)=>'<div class="field"><label for="deferred-'+name+'">'+esc(label)+'</label><select id="deferred-'+name+'" name="'+name+'" '+(required?'required':'')+'>'+values.map(([k,v])=>'<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></div>';
const panel=(t,s,html,id='')=>'<section class="panel"'+(id?' id="'+esc(id)+'"':'')+'><header class="panelhead"><div><h2>'+esc(t)+'</h2><p class="muted">'+esc(s)+'</p></div></header>'+html+'</section>';
const confirmForm=(message)=>'<label class="flex mini"><input type="checkbox" name="confirm" required> '+esc(message)+'</label><p class="error" role="alert" data-deferred-error></p><div class="flex"><button class="btn">Salvează</button> '+btn('cancel','Renunță')+'</div>';
const planForm=(p,period)=>'<form id="deferred-editor-form" class="section">'+select('direction','Tipul planului',[['','Alege tipul'],...Object.entries(DIR)],p.direction||'',true)+input('title','Denumirea planului',p.title||'','text','required maxlength="120"')+input('reference','Referință manuală distinctă',p.reference||'','text','required maxlength="100"')+'<p class="mini">Numărul documentului sau un cod intern distinct pentru fiecare segment. Nu se verifică automat documentul, momentul recunoașterii sau datoria.</p><div class="two">'+input('start_period','Prima lună completă',p.start_period||period,'month','min="2000-01" max="2099-12" required')+input('months','Număr de luni',p.months??'','number','min="1" max="120" step="1" required')+'</div><div class="two">'+input('amount','Valoare totală de repartizat',decimal(p.amount_minor),'text','required inputmode="decimal" maxlength="12" placeholder="Ex. 1200,50"')+select('currency','Monedă',DEFERRED_CURRENCIES.map(c=>[c,c]),p.currency||'RON',true)+'</div><p class="mini">Valoarea introdusă este explicită, pozitivă, în moneda selectată. Pentru un plan deja început, declară doar valoarea rămasă și prima lună rămasă; nu reconstruim lunile deja contabilizate. Repartizarea este lunară egală, fără zile parțiale.</p>'+(p.id?input('reason','Motivul modificării','','text','required minlength="3" maxlength="180"'):'')+confirmForm('Confirm că acesta este un plan privat estimativ, fără note automate, TVA sau recunoaștere contabilă.')+'</form>';
const archiveForm=p=>'<form id="deferred-editor-form" class="section"><p class="notice">Arhivarea scoate planul din totalurile active și păstrează versiunile. Nu anulează și nu modifică nicio operațiune contabilă externă.</p>'+input('reason','Motivul arhivării','','text','required minlength="3" maxlength="180"')+confirmForm('Confirm arhivarea planului '+p.title+'.')+'</form>';
function planRow(p,i){return '<div class="task-row"><div class="task-main"><span class="pill '+(p.archived_at?'amber':'')+'">'+(p.archived_at?'Arhivat · exclus din total':esc(title(p)))+'</span><h3>'+esc(p.title)+'</h3><p class="mini">'+esc(p.reference)+' · '+esc(p.start_period)+' – '+esc(p.end_period)+' · '+p.months+' luni</p><p class="mini">Valoare planificată '+esc(money(p.amount_minor,p.currency))+' · Luna aleasă '+esc(money(p.current_minor,p.currency))+'</p><p class="mini">Plan cumulat până la lună '+esc(money(p.planned_to_minor,p.currency))+' · Rămas după lună '+esc(money(p.remaining_minor,p.currency))+'</p></div><div class="task-controls">'+btn('detail:'+i,'Grafic lunar')+(!p.archived_at?btn('edit:'+i,'Corectează')+btn('archive:'+i,'Arhivează'):'')+btn('history:'+i,'Istoric')+'</div></div>'}
function detailPanel(p,period){if(!p)return '';return panel('Grafic lunar · '+p.title,'Repartizare planificată, nu sumă efectiv înregistrată. Diferențele de rotunjire sunt distribuite câte un ban în primele luni.','<div class="section">'+btn('detail-csv','Descarcă graficul CSV')+' '+btn('close-detail','Închide graficul')+'</div><div class="task-list">'+deferredMonthlyRows(p).map(r=>'<div class="task-row"><div class="task-main"><h3>'+esc(r.period)+(r.period===period?' · luna aleasă':'')+'</h3><p class="mini">Plan '+esc(money(r.current_minor,p.currency))+' · Cumulat '+esc(money(r.planned_to_minor,p.currency))+' · Rămas '+esc(money(r.remaining_minor,p.currency))+'</p></div></div>').join('')+'</div>','deferred-detail')}
function historyPanel(h){if(!h)return '';return panel('Istoric privat','Versiuni imuabile · maximum 50; ultima poziție este rezervată arhivării. Nu reprezintă jurnal contabil.','<div class="task-list">'+h.versions.map(v=>{const p=v.snapshot;return '<div class="task-row"><div class="task-main"><h3>Versiunea '+v.version_no+' · '+esc(v.changed_at)+'</h3><p class="mini">'+esc(p.title)+' · '+esc(title(p))+' · '+esc(p.reference)+'</p><p class="mini">'+esc(p.start_period)+' · '+p.months+' luni · '+esc(money(p.amount_minor,p.currency))+(p.archived_at?' · Arhivat':'')+'</p>'+(v.reason?'<p class="mini">Motiv: '+esc(v.reason)+'</p>':'')+'</div></div>'}).join('')+'</div><div class="section">'+btn('close-history','Închide istoricul')+'</div>','deferred-history')}
export function deferredHTML(clients,st){
 const {filters:f,data:d,editor:e,detail,hist,loading,error}=st;
 const stage=detail||hist?2:d?1:0,flow=financeFlow({steps:['Firma și luna','Plan lunar','Grafic și istoric'],stage,heading:stage===0?'Alege luna pe care o pregătești':stage===1?'Construiește sau corectează un plan':'Consultă repartizarea estimată',copy:stage===0?'Selectează firma și luna de referință.':stage===1?'Introdu valoarea rămasă și durata în luni complete.':hist?'Versiunile păstrează schimbările declarate.':'Verifică planul pe fiecare lună și descarcă graficul.'});
 const intro='<div class="intel-header"><span class="eyebrow">CABINET · PLANURI PERIODICE</span><h2>Cheltuieli și venituri în avans</h2><p>Planificare lunară internă pentru valori declarate, cu repartizare exactă pe perioade și monede.</p></div>'+flow+panel('1 · Firmă și lună','Consultă planurile declarate pentru o firmă.','<form id="deferred-filter-form" class="section"><div class="work-toolbar">'+select('client','Firmă',[['','Alege firma'],...clients.map(c=>[c.id,c.name+' · '+c.cui])],f.client,true)+input('period','Luna de referință',f.period,'month','min="2000-01" max="2099-12" required')+'</div>'+financeScope('Ce reprezintă estimarea','Evidență privată de repartizare estimativă în luni complete. Nu este registru contabil, nu generează note contabile, nu stabilește tratamentul fiscal/TVA, nu înregistrează venituri sau cheltuieli și nu mută bani.')+'<button class="btn" '+(loading||!clients.length?'disabled':'')+'>Deschide luna</button></form>');
 if(loading)return intro+'<p class="panel section muted" role="status">Se încarcă planurile…</p>';
 if(error)return intro+'<p class="panel section error" role="alert">'+esc(error)+'</p>';
 if(!d)return intro+(!clients.length?'<p class="panel section muted">Adaugă o firmă pentru a crea un plan.</p>':'');
 if(d.over_limit)return intro+panel('Limită depășită','Nu prezentăm totaluri parțiale.','<p class="notice section">Această firmă depășește limita de '+d.limits.schedules+' planuri. Verifică datele existente.</p>');
 const summary='<div class="section"><p class="mini">Totaluri active, separate pe direcție și monedă. Nu se însumează veniturile cu cheltuielile și nu se convertesc monedele.</p><div class="tracker-totals">'+(d.totals.length?d.totals.map(t=>'<div class="tracker-total"><span class="eyebrow">'+esc(DIR[t.direction])+' · '+esc(t.currency)+'</span><h3>'+esc(money(t.current_minor,t.currency))+'</h3><p class="mini">Plan luna aleasă · '+t.count+' planuri</p><p class="mini">Total planificat: '+esc(money(t.amount_minor,t.currency))+'</p><p class="mini">Cumulat planificat: '+esc(money(t.planned_to_minor,t.currency))+'</p><p class="mini">Rămas planificat: '+esc(money(t.remaining_minor,t.currency))+'</p></div>').join(''):'<p class="empty">Niciun plan activ.</p>')+'</div><div class="flex">'+btn('new','Adaugă plan',d.plans.length>=DEFERRED_LIMITS.schedules)+' '+btn('summary-csv','Descarcă sinteza CSV')+'</div><p class="mini">'+d.plans.length+' / '+DEFERRED_LIMITS.schedules+' planuri, inclusiv arhivate.</p></div>';
 const list=panel(d.client.name+' · '+d.period,'Planuri private. Arhivatele rămân consultabile, fără totaluri active.',summary+'<div class="task-list">'+(d.plans.length?d.plans.map(planRow).join(''):'<p class="empty">Niciun plan pentru această firmă.</p>')+'</div>');
 const editor=e?panel(e.kind==='archive'?'Arhivează planul':e.item.id?'Corectează planul':'Adaugă plan privat',d.client.name,e.kind==='archive'?archiveForm(e.item):planForm(e.item,d.period),'deferred-editor'):'';
 return intro+(editor||detail||hist?financeFold('Planuri existente · '+d.plans.length,list):list)+editor+detailPanel(detail,d.period)+historyPanel(hist);
}

const csv=rows=>'\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n');
export const deferredSummaryCSV=d=>csv([['Planificare privată estimativă, nu registru contabil',d.client.name,d.period],['Tip','Denumire','Referință manuală','Monedă','Prima lună','Ultima lună','Luni','Total planificat (unități minore)','Luna aleasă (unități minore)','Cumulat planificat (unități minore)','Rămas planificat (unități minore)','Stare'],...d.plans.map(p=>[title(p),p.title,p.reference,p.currency,p.start_period,p.end_period,p.months,p.amount_minor,p.current_minor,p.planned_to_minor,p.remaining_minor,p.archived_at?'Arhivat; exclus din total':'Activ'])]);
export const deferredDetailCSV=(d,p)=>csv([['Grafic lunar privat estimativ, nu registru contabil',d.client.name,p.title,p.reference,p.currency,p.archived_at?'Arhivat':'Activ'],['Luna','Suma planificată (unități minore)','Cumulat planificat (unități minore)','Rămas planificat (unități minore)'],...deferredMonthlyRows(p).map(r=>[r.period,r.current_minor,r.planned_to_minor,r.remaining_minor])]);
const download=(text,name)=>{const u=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
export function mountDeferredSchedules(el,{api,clients=[],notify=()=>{}}){
 let disposed=false,epoch=0,s={filters:{client:'',period:accountingDay().slice(0,7)},data:null,editor:null,detail:null,hist:null,loading:false,error:''};
 const live=()=>!disposed&&el.isConnected,draw=()=>{if(live())el.innerHTML=deferredHTML(clients,s)},scroll=id=>el.querySelector('#'+id)?.scrollIntoView({block:'start'});
 async function load(f){
  const n=++epoch;s={...s,filters:f,data:null,editor:null,detail:null,hist:null,loading:!!f.client,error:''};draw();if(!f.client)return;
  try{const data=await api('/deferred-schedules?'+new URLSearchParams(f));if(!live()||n!==epoch)return;s={...s,data,loading:false};draw()}
  catch(e){if(!live()||n!==epoch)return;s={...s,loading:false,error:e.message||'Planurile nu au putut fi încărcate.'};draw()}
 }
 const submit=async e=>{
  const f=e.target;if(f.id==='deferred-filter-form'){e.preventDefault();void load(Object.fromEntries(new FormData(f)));return}
  if(f.id!=='deferred-editor-form'||!s.editor||!s.data)return;e.preventDefault();const token=epoch,ed=s.editor,d=s.data,v=Object.fromEntries(new FormData(f)),err=f.querySelector('[data-deferred-error]'),controls=[...f.elements];err.textContent='';
  try{
   if(v.confirm!=='on')throw Error('Confirmă salvarea.');let path='/deferred-schedules',method='POST',body;
   if(ed.kind==='archive'){path+='/'+ed.item.id+'/archive';body={revision:ed.item.revision,reason:v.reason,confirm:true}}
   else{
    if(!/^\d+$/.test(v.months)||Number(v.months)<1||Number(v.months)>120)throw Error('Alege un număr întreg de 1–120 luni.');
    body={direction:v.direction,title:v.title,reference:v.reference,start_period:v.start_period,months:Number(v.months),amount_minor:deferredMinor(v.amount),currency:v.currency,confirm:true};
    if(ed.item.id){method='PATCH';path+='/'+ed.item.id;body.revision=ed.item.revision;body.reason=v.reason}else body.client=d.client.id;
   }
   controls.forEach(x=>x.disabled=true);await api(path,{method,body:JSON.stringify(body)});if(live()&&token===epoch){notify('Planul a fost salvat.');await load(s.filters)}
  }catch(e){if(live()&&f.isConnected)err.textContent=e.message||'Operațiunea nu a reușit.'}finally{if(f.isConnected)controls.forEach(x=>x.disabled=false)}
 };
 const click=async e=>{
  const b=e.target.closest('[data-deferred]');if(!b||!el.contains(b)||b.disabled||!live()||!s.data)return;const [act,id]=b.dataset.deferred.split(':'),d=s.data,p=d.plans[Number(id)];
  if(act==='summary-csv'){if(!d.over_limit)download(deferredSummaryCSV(d),'Harvest-Planuri-in-avans.csv');return}
  if(act==='detail-csv'){if(!d.over_limit&&s.detail)download(deferredDetailCSV(d,s.detail),'Harvest-Grafic-in-avans.csv');return}
  if(act==='cancel'){s.editor=null;draw();return}if(act==='close-detail'){s.detail=null;draw();return}if(act==='close-history'){s.hist=null;draw();return}
  if(act==='detail'&&p){s.editor=null;s.hist=null;s.detail=p;draw();scroll('deferred-detail');return}
  if(act==='history'&&p){const token=epoch;b.disabled=true;try{const result=await api('/deferred-schedules/'+p.id+'/history');if(live()&&epoch===token){s.detail=null;s.editor=null;s.hist=result;draw();scroll('deferred-history')}}catch(e){if(live())notify(e.message)}finally{if(b.isConnected)b.disabled=false}return}
  if(act==='new'){s.editor={kind:'plan',item:{}}}
  else if((act==='edit'||act==='archive')&&p&&!p.archived_at)s.editor={kind:act==='archive'?'archive':'plan',item:p};
  else return;
  s.detail=null;s.hist=null;draw();scroll('deferred-editor');
 };
 el.addEventListener('submit',submit);el.addEventListener('click',click);void load(s.filters);return ()=>{disposed=true;epoch++;el.removeEventListener('submit',submit);el.removeEventListener('click',click)};
}
