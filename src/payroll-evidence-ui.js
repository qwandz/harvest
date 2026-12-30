import {prepFlow,prepContext,prepDisclosure} from './fiscal-prep-flow-ui.js';
import {PAYROLL_EXCEPTION_LABELS} from './payroll-evidence.js';
import {accountingDay,validPeriod} from './workflow.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const panel=(title,inside)=>'<section class="panel payroll-evidence-panel"><div class="panelhead"><h2>'+esc(title)+'</h2></div><div class="section">'+inside+'</div></section>';
const button=(action,label,disabled=false)=>'<button type="button" class="btn secondary small" data-pe="'+esc(action)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const val=x=>x==null?'—':esc(x);
const confirm=label=>'<label class="payroll-evidence-confirm"><input type="checkbox" name="confirm" required> '+esc(label)+'</label>';
const exceptions=r=>r.exceptions.length?r.exceptions.map(x=>'<span class="pill amber">'+esc(PAYROLL_EXCEPTION_LABELS[x]||x)+'</span>').join(' '):'<span class="pill">Fără diferențe consemnate</span>';
const row=r=>'<div class="payroll-evidence-row"><div><b>'+esc(r.employee_ref)+'</b><p class="mini">Minute lucrate: '+val(r.worked_minutes)+' · Absențe pontaj: '+val(r.absence_minutes)+'</p><p class="mini">Concediu declarat: '+val(r.leave_minutes)+' · Alte absențe declarate: '+val(r.other_minutes)+'</p><div class="payroll-evidence-exceptions">'+exceptions(r)+'</div></div>';
const status=r=>r.source_stale?'Istoric · surse modificate':r.signed_at?'Semnat intern':'Ciornă';
export function mountPayrollEvidence(root,{api,clients,notify,mode='absence',initial={}}){
 const absence=mode==='absence',base='/payroll-evidence',today=accountingDay().slice(0,7);
 let client=clients.some(c=>c.id===initial.client)?initial.client:'',month=validPeriod(initial.period)&&initial.period<=today?initial.period:today;
 let offset=0,historyOffset=0,data=null,detail=null,detailOffset=0,editor=null,busy=false,error='',disposed=false,epoch=0;
 const alive=()=>!disposed&&root.isConnected;
 const submitButton=label=>'<button class="btn" '+(busy?'disabled':'')+'>'+esc(label)+'</button>';
 const pagination=(off,next,previousAction,nextAction)=>'<div class="payroll-evidence-actions">'+button(previousAction,'Pagina anterioară',!off||busy)+button(nextAction,'Pagina următoare',next==null||busy)+'</div>';
 function render(){
  if(!alive())return;
  const intro=absence?'Compară minutele de concediu și alte absențe declarate manual cu pontajul lunar. Nu se calculează dreptul de concediu, soldul legal, acumularea sau plata. Nu introduce nume, CNP, diagnostic ori documente medicale.':'Captură privată a datelor de intrare, cu excepții și semnare internă. CSV generic pentru verificare umană; nu este format de import certificat SAGA/NextUp, stat de plată, declarație D112 sau transmitere fiscală.';
  let html=prepFlow({steps:['Firmă și lună',absence?'Revizuiește pontajul':'Verifică sursele',absence?'Consemnează diferențele':'Creează și semnează intern'],current:editor||detail?2:data?1:0,hint:editor?'Consemnează cele două contoare, apoi confirmă.':detail?'Verifică detaliile capturii și condițiile de semnare.':data?(absence?'Alege o referință cu pontaj curent pentru a declara absențele.':'Consultă excepțiile, apoi confirmă capturarea surselor.'): 'Alege firma și luna, apoi deschide evidența.',context:prepContext(clients,client,month)})+panel(absence?'Evidență concedii și absențe':'Predare lunară date salarizare','<p class="notice">'+esc(intro)+'</p><form data-pe-filter class="payroll-evidence-form"><label>Firmă<select name="client" required '+(busy?'disabled':'')+'><option value="">Alege firma</option>'+clients.map(c=>'<option value="'+esc(c.id)+'" '+(c.id===client?'selected':'')+'>'+esc(c.name)+'</option>').join('')+'</select></label><label>Lună<input required type="month" name="month" value="'+esc(month)+'" max="'+today+'" '+(busy?'disabled':'')+'></label>'+submitButton('Deschide evidența')+'</form>'+(busy?'<p role="status">Se procesează…</p>':'')+(error?'<p role="alert" class="error">'+esc(error)+'</p>':''));
  if(data){
   const sources=panel('Surse locale curente','<p>'+data.total+' referințe active · '+data.exception_count+' excepții în întreaga selecție.</p><p class="mini">Toate valorile sunt minute întregi declarate, nu sume salariale.</p>'+(!data.total?'<p class="muted">Nicio referință activă. Nu se confirmă o situație goală.</p>':data.records.map((r,i)=>row(r)+(absence?button('edit:'+i,'Consemnează / corectează',busy||!r.time_id||r.time_employee_version!==r.employee_version):'')+'</div>').join(''))+pagination(offset,data.next,'prev','next'));
   if(!editor&&!detail)html+=sources;
   if(absence&&editor){
    const r=editor;html+=panel('Consemnează · '+r.employee_ref,'<form data-pe-absence class="payroll-evidence-form"><p class="notice mini">Total absențe în pontaj: '+val(r.absence_minutes)+' minute. Diferențele se păstrează ca excepții.</p><label>Concediu declarat (minute)<input name="leave_minutes" type="number" required min="0" max="44640" step="1" value="'+esc(r.leave_minutes??'')+'"></label><label>Alte absențe declarate (minute)<input name="other_minutes" type="number" required min="0" max="44640" step="1" value="'+esc(r.other_minutes??'')+'"></label>'+confirm('Confirm aceste două contoare declarate, fără informații personale sensibile.')+submitButton('Salvează')+button('cancel','Înapoi la listă',busy)+'</form>');
   }
   if(!absence){
    const captures=panel('Capturi înregistrate','<form data-pe-create>'+confirm('Confirm capturarea exactă a tuturor referințelor și excepțiilor afișate pentru această firmă și lună.')+(!data.total?'<p class="notice">Nu se pot captura surse goale.</p>':submitButton('Creează captură privată'))+'</form>'+data.snapshots.map((s,i)=>'<div class="payroll-evidence-row"><div><b>'+esc(s.created_at)+' · '+esc(status(s))+'</b><p class="mini">'+s.exception_count+' excepții · '+esc(s.source_hash.slice(0,12))+'…</p></div>'+button('detail:'+i,'Detalii',busy)+button('csv:'+i,'CSV generic',busy)+'</div>').join('')+pagination(historyOffset,data.history_next,'history-prev','history-next'));
    if(!detail)html+=captures;
    if(detail)html+=panel('Captură · '+detail.month,'<p><b>'+esc(status(detail))+'</b> · '+detail.exception_count+' excepții · '+detail.total+' referințe</p><p class="mini">Amprentă: '+esc(detail.source_hash)+'</p>'+detail.records.map(r=>row(r)+'</div>').join('')+pagination(detailOffset,detail.next,'detail-prev','detail-next')+(detail.signed_at?'<p class="mini">Semnat intern: '+esc(detail.signed_at)+'</p>':!detail.source_stale&&!detail.exception_count?'<form data-pe-sign>'+confirm('Confirm exclusiv predarea internă a acestei capturi curente fără excepții, fără transmitere către terți.')+submitButton('Semnează intern')+'</form>':'<p class="notice">Semnarea este blocată: surse modificate sau excepții de rezolvat.</p>')+button('close-detail','Închide',busy));
   }
  }
  root.innerHTML=html;
 }
 async function load(){const k=++epoch;data=null;editor=null;detail=null;error='';busy=true;render();try{if(client){const out=await api(base+'?'+new URLSearchParams({client,month,offset,history_offset:historyOffset}));if(alive()&&k===epoch)data=out}}catch(e){if(alive()&&k===epoch)error=e.message}finally{if(alive()&&k===epoch){busy=false;render()}}}
 async function getDetail(id){const k=++epoch;busy=true;error='';render();try{const out=await api(base+'/handoff/'+encodeURIComponent(id)+'?offset='+detailOffset);if(alive()&&k===epoch)detail=out}catch(e){if(alive()&&k===epoch)error=e.message}finally{if(alive()&&k===epoch){busy=false;render()}}}
 async function mutate(path,body){const k=++epoch;busy=true;error='';render();try{await api(base+path,{method:'POST',body:JSON.stringify(body)});if(alive()&&k===epoch){notify?.('Operațiune privată salvată.');await load()}}catch(e){if(alive()&&k===epoch)error=e.message}finally{if(alive()&&k===epoch){busy=false;render()}}}
 async function submit(e){
  const f=e.target;if(!f.matches('form[data-pe-filter],form[data-pe-absence],form[data-pe-create],form[data-pe-sign]'))return;e.preventDefault();if(busy)return;
  const v=new FormData(f);
  if(f.matches('[data-pe-filter]')){client=v.get('client');month=v.get('month');offset=historyOffset=0;await load();return}
  if(!data||!v.get('confirm'))return;
  const common={confirm:true,source_hash:data.source_hash,client,month};
  if(f.matches('[data-pe-absence]')&&editor){await mutate('/absence',{...common,employee_id:editor.employee_id,version:editor.evidence_version??0,leave_minutes:Number(v.get('leave_minutes')),other_minutes:Number(v.get('other_minutes'))});}
  else if(f.matches('[data-pe-create]'))await mutate('/handoff',common);
  else if(f.matches('[data-pe-sign]')&&detail)await mutate('/handoff/'+detail.id+'/sign',{confirm:true,source_hash:detail.source_hash});
 }
 async function click(e){
  const b=e.target.closest('[data-pe]');if(!b||busy||!data)return;
  const [a,i]=b.dataset.pe.split(':');error='';
  if(a==='edit'){editor=data.records[Number(i)];render();root.querySelector('[data-pe-absence] input')?.focus();return}
  if(a==='cancel'){editor=null;render();return}
  if(a==='close-detail'){detail=null;render();return}
  if(a==='prev'||a==='next'){offset=a==='prev'?Math.max(0,offset-data.limits.page):data.next;await load();return}
  if(a==='history-prev'||a==='history-next'){historyOffset=a==='history-prev'?Math.max(0,historyOffset-data.limits.page):data.history_next;await load();return}
  if(a==='detail'){detailOffset=0;await getDetail(data.snapshots[Number(i)].id);return}
  if(a==='detail-prev'||a==='detail-next'){detailOffset=a==='detail-prev'?Math.max(0,detailOffset-data.limits.page):detail.next;await getDetail(detail.id);return}
  if(a==='csv'){
   const id=data.snapshots[Number(i)].id,k=++epoch;busy=true;render();
   try{const out=await api(base+'/handoff/'+encodeURIComponent(id)+'/csv');if(alive()&&k===epoch){const href=URL.createObjectURL(new Blob([out.csv],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=href;link.download=out.filename;link.click();setTimeout(()=>URL.revokeObjectURL(href),1000);notify?.('CSV generic · '+status(out))}}
   catch(e){if(alive()&&k===epoch)error=e.message}finally{if(alive()&&k===epoch){busy=false;render()}}
  }
 }
 root.addEventListener('submit',submit);root.addEventListener('click',click);if(client)void load();else render();
 return()=>{disposed=true;++epoch;root.removeEventListener('submit',submit);root.removeEventListener('click',click)};
}
