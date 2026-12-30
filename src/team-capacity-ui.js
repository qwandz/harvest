import {practiceFlowGuide,practiceBoundary,practiceDetail,practiceScope,practicePrimary,focusPracticePanels} from './practice-flow-ui.js';
// Owner-only planning widgets. No automatic handover, payroll or worklog.
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const input=(n,label,v='',type='text',attrs='')=>'<label class="tc-field">'+esc(label)+'<input name="'+n+'" type="'+type+'" value="'+esc(v)+'" '+attrs+'></label>';
const select=(n,label,opts,v)=>'<label class="tc-field">'+esc(label)+'<select name="'+n+'" required><option value="">Selectează…</option>'+opts.map(x=>'<option value="'+esc(x.id)+'" '+(v===x.id?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></label>';
const btn=(action,label)=>'<button class="btn secondary small" data-tc="'+action+'" type="button">'+esc(label)+'</button>';
const panel=(title,body)=>'<section class="panel tc-panel"><h3>'+esc(title)+'</h3>'+body+'</section>';
const confirmed=label=>'<label class="tc-confirm"><input type="checkbox" name="confirm" required> '+esc(label)+'</label><button class="btn">Salvează</button>';
const min=n=>n==null?'Nespecificat':String(n)+' min';
const states={open:'De făcut',submitted:'Documente primite',done:'Finalizat',approved:'Aprobată',rejected:'Respinsă',pending:'În așteptare'};
export function teamCapacityHTML(st){
 const mode=st.filters.mode,header='<div class="intel-header"><span class="eyebrow">CABINET · ECHIPĂ</span><h2>'+(mode==='handover'?'Predarea activității':'Capacitatea echipei')+'</h2><p>'+(mode==='handover'?'Planifică absențe și revizuiește cereri de predare private.':'Compară disponibilitatea declarată și efortul planificat pe sarcini alocate individual.')+'</p></div>';
 const memory=mode==='handover'?'Cererea și aprobarea sunt documentare interne. Nu mută sarcini, nu schimbă responsabilități, nu acordă acces și nu trimit mesaje.':'Minutele se declară explicit, fără estimări implicite, pontaj, ore de contract, salarii sau jurnalul de timp al cabinetului. Sarcinile anulate nu intră în plan.';
 const memberName=st.members.find(x=>x.id===st.filters.member)?.name;const stageData=st.data,stageSummary=stageData?.summary;
 const guide=practiceFlowGuide({step:st.history?3:mode==='handover'?(st.firms?2:stageData?2:1):stageData?2:1,steps:mode==='handover'?['Alege colegii','Pregătește predarea','Verifică cererile']:['Alege colegul și luna','Planifică disponibilitatea','Revizuiește estimările'],scope:mode==='capacity'?[memberName,st.filters.period].filter(Boolean).join(' · '):'',next:st.history?'Consultă decizia păstrată.':mode==='handover'?(st.firms?'Selectează firmele comune și consemnează predarea.':'Alege colegul absent și colegul propus; verifică firmele comune.'):!stageData?'Alege un colaborator activ și luna.':stageSummary.available_minutes==null?'Declară disponibilitatea lunară, inclusiv zero dacă nu este disponibil.':stageSummary.estimated_count<stageSummary.task_count?'Completează estimările lipsă ale sarcinilor.':'Consultă diferența dintre disponibilitate și efortul declarat.'});
 let out=guide+header+'<div class="tc-controls">'+btn('mode:capacity','Capacitate lunară')+btn('mode:handover','Predare')+'</div>'+practiceBoundary(mode==='handover'?'Plan intern, fără mutarea sarcinilor sau accesului.':'Plan de minute declarate; fără pontaj salarial.',memory);
 if(st.loading)return out+'<p role="status">Se încarcă…</p>';
 if(st.error)return out+'<p class="error" role="alert">'+esc(st.error)+'</p>'+btn('reload','Reîncarcă');
 if(mode==='capacity'){
  out+=panel('Colaborator și lună','<form data-tc-form="filters" class="tc-form">'+select('member','Colaborator activ',st.members,st.filters.member)+input('period','Luna',st.filters.period,'month','min="2000-01" max="2099-12" required')+'<button class="btn">Deschide planul</button></form>');
  if(!st.members.length)return out+'<p class="empty">Nu există colaboratori activi.</p>';
  if(!st.data)return out;
  const d=st.data,s=d.summary;
  out+=panel('Planul lunii', '<div class="tc-stats"><div><b>'+min(s.available_minutes)+'</b><span>Disponibilitate declarată</span></div><div><b>'+min(s.planned_minutes)+'</b><span>Efort estimat cunoscut</span></div><div><b>'+s.estimated_count+' / '+s.task_count+'</b><span>Sarcini cu estimări</span></div><div><b>'+min(s.remaining_minutes)+'</b><span>Diferență disponibil − plan</span></div></div><p class="mini">'+(s.overloaded===true?'Efortul declarat depășește disponibilitatea.':s.overloaded===false?'Efortul declarat este în limita disponibilității.':'Date incomplete: diferența și verdictul nu sunt determinate.')+'</p><form data-tc-form="availability" class="tc-form">'+input('available_minutes','Disponibilitate explicită pentru lună (minute)',s.available_minutes??'','number','min="0" max="44640" step="1" required')+confirmed('Confirm planul intern. Zero înseamnă indisponibilitate declarată.')+'</form>');
  out+=panel('Sarcini alocate individual','<p class="mini">Sarcinile active și finalizate alocate în luna selectată; totalurile includ toate paginile. Pentru fiecare, introdu o estimare independentă.</p>'+ (d.rows.length?d.rows.map((r,i)=>'<article class="tc-row"><div><strong>'+esc(r.title)+'</strong><p class="mini">'+esc(r.client_name)+' · '+esc(states[r.status]||r.status)+' · '+esc(min(r.minutes))+'</p></div><form data-tc-form="estimate" data-index="'+i+'" class="tc-form">'+input('minutes','Estimare (minute)',r.minutes??'','number','min="0" max="44640" step="1" required')+confirmed('Confirm estimarea sarcinii.')+'</form></article>').join(''):'<p class="empty">Nicio sarcină alocată eligibilă.</p>')+'<div class="tc-controls">'+(st.filters.after?btn('first','Prima pagină'):'')+(d.next?btn('next','Pagina următoare'):'')+'</div>');
  return out;
 }
 const d=st.data||{rows:[]},draft=st.draft||{},member=id=>esc(st.members.find(x=>x.id===id)?.name||'Colaborator indisponibil');
 out+=panel('Cerere de predare',(st.members.length<2?'<p class="practice-flow-empty">Pentru o predare sunt necesari doi colaboratori activi diferiți. Adaugă sau activează colegii în Echipă înainte de a pregăti o cerere.</p>':'<form data-tc-form="pair" class="tc-form">'+select('source','Colaborator absent',st.members,draft.source)+select('target','Colaborator propus',st.members,draft.target)+'<button class="btn">Verifică firmele comune</button></form>')+(st.firms?'<form data-tc-form="handover" class="tc-form">'+input('absence_start','Absență de la',draft.absence_start||'','date','required')+input('absence_end','Absență până la',draft.absence_end||'','date','required')+'<fieldset><legend>Firme pentru predare (1–20, acces activ la amândoi)</legend>'+ (st.firms.length?st.firms.map(f=>'<label class="tc-confirm"><input type="checkbox" name="client_ids" value="'+esc(f.id)+'"> '+esc(f.name)+'</label>').join(''):'<p class="empty">Nu există firme eligibile comune.</p>')+'</fieldset>'+input('note','Ce trebuie predat / context privat','','text','required maxlength="500"')+confirmed('Confirm cererea internă, fără schimbări de acces.')+'</form>':''));
 out+=panel('Cererile private','<div class="tc-controls">'+(st.filters.after?btn('first','Prima pagină'):'')+(d.next?btn('next','Pagina următoare'):'')+'</div>'+(d.rows.length?d.rows.map((r,i)=>'<article class="tc-row"><div><strong>'+member(r.source_user_id)+' → '+member(r.target_user_id)+'</strong><p>'+esc(r.absence_start)+' – '+esc(r.absence_end)+' · '+r.client_ids.length+' firme · '+esc(states[r.state])+'</p><p class="mini">'+esc(r.note)+'</p>'+practiceDetail('Identificatorii firmelor selectate','<p class="mini">'+r.client_ids.map(esc).join(', ')+'</p>')+(r.review_note?'<p class="mini">Decizie: '+esc(r.review_note)+'</p>':'')+btn('history:'+i,'Istoric')+'</div>'+(r.state==='pending'?'<form data-tc-form="review" data-index="'+i+'" class="tc-form"><label class="tc-field">Decizie<select name="state" required><option value="">Selectează…</option><option value="approved">Aprobă doar planul</option><option value="rejected">Respinge</option></select></label>'+input('review_note','Motivul deciziei','','text','required maxlength="500"')+confirmed('Confirm decizia privată, fără transfer automat.')+'</form>':'')+'</article>').join(''):'<p class="empty">Nu există cereri.</p>'));
 if(st.history)out+=panel('Istoric imuabil',st.history.versions.map(v=>'<p>Versiunea '+v.version_no+' · '+esc(states[v.state])+' · '+esc(v.changed_at)+' · '+esc(v.review_note)+'</p>').join('')+btn('close-history','Închide istoricul'));
 return out;
}
const integer=v=>{if(!/^\d+$/.test(v)||Number(v)>44640)throw Error('Introdu minute întregi între 0 și 44.640.');return Number(v)};
export function mountTeamCapacity(el,{api,initial={},notify=()=>{},onFilters}){
 let st={filters:{mode:initial.mode==='handover'?'handover':'capacity',period:initial.period||new Date().toISOString().slice(0,7),member:initial.member||'',after:''},members:[],data:null,loading:false,draft:null,firms:null,history:null,error:''},disposed=false,epoch=0;
 const live=()=>!disposed&&el.isConnected,draw=()=>{if(live()){el.classList.add('team-capacity');el.innerHTML=teamCapacityHTML(st);focusPracticePanels(el,{active:st.history?'[data-tc="close-history"]':st.firms?'[data-tc-form="handover"]':'',secondary:['[data-tc^="history:"]'],rowForms:[{selector:'[data-tc-form="estimate"]',label:'Completează estimarea'}, {selector:'[data-tc-form="review"]',label:'Revizuiește cererea'},...(st.data?.summary?.available_minutes!=null?[{selector:'[data-tc-form="availability"]',label:'Modifică disponibilitatea lunară'}]:[])]})}},path='/team-capacity';
 async function load(filters=st.filters){
  const token=++epoch;st={...st,filters,loading:true,error:'',data:null,history:null,draft:null,firms:null};onFilters?.(filters);draw();
  try{const {members}=await api(path+'/members');if(!live()||token!==epoch)return;st.members=members;
   if(filters.mode==='capacity'&&!members.some(x=>x.id===filters.member))filters={...filters,member:''};
   const query=filters.mode==='capacity'?{member:filters.member,period:filters.period}:{};
   if(filters.after)query.after=filters.after;
   const data=filters.mode==='handover'?await api(path+'/handovers?'+new URLSearchParams(query)):filters.member?await api(path+'?'+new URLSearchParams(query)):null;
   if(live()&&token===epoch){st={...st,filters,data,loading:false};draw()}
  }catch(e){if(live()&&token===epoch){st={...st,loading:false,error:e.message};draw()}}
 }
 const submit=async ev=>{
  const f=ev.target.closest('[data-tc-form]');if(!f||!el.contains(f))return;ev.preventDefault();
  const form=new FormData(f),v=Object.fromEntries(form),kind=f.dataset.tcForm,i=Number(f.dataset.index),token=epoch;
  if(kind==='filters'){void load({...st.filters,member:v.member,period:v.period,after:''});return}
  const controls=[...f.elements];controls.forEach(c=>c.disabled=true);
  try{
   if(kind==='pair'){if(v.source===v.target)throw Error('Alege doi colaboratori diferiți.');const result=await api(path+'/firms?'+new URLSearchParams({source:v.source,target:v.target}));if(live()&&token===epoch){st={...st,draft:{source:v.source,target:v.target},firms:result.firms};draw()}return}
   if(v.confirm!=='on')throw Error('Confirmă salvarea.');
   let endpoint,payload;
   if(kind==='availability'){endpoint='/availability';payload={member:st.filters.member,period:st.filters.period,available_minutes:integer(v.available_minutes),revision:st.data.capacity_revision}}
   else if(kind==='estimate'){const r=st.data.rows[i];if(!r)return;endpoint='/estimates';payload={task_id:r.id,member:st.filters.member,period:st.filters.period,minutes:integer(v.minutes),assignment_revision:r.assignment_revision,revision:r.estimate_revision}}
   else if(kind==='handover'){endpoint='/handovers';payload={source_user_id:st.draft.source,target_user_id:st.draft.target,absence_start:v.absence_start,absence_end:v.absence_end,client_ids:form.getAll('client_ids'),note:v.note};if(!payload.client_ids.length||payload.client_ids.length>20)throw Error('Selectează 1–20 firme comune.')}
   else if(kind==='review'){const r=st.data.rows[i];if(!r)return;endpoint='/handovers/'+r.id+'/review';payload={revision:r.revision,state:v.state,review_note:v.review_note}}
   else return;
   await api(path+endpoint,{method:'POST',body:JSON.stringify({...payload,confirm:true})});
   if(live()&&token===epoch){notify('Planul privat a fost salvat.');await load()}
  }catch(e){if(live()&&token===epoch){const old=f.querySelector('[role=alert]');old?.remove();const p=document.createElement('p');p.className='error';p.setAttribute('role','alert');p.textContent=e.message||'Salvarea nu a reușit.';f.append(p)}}finally{if(f.isConnected)controls.forEach(c=>c.disabled=false)}
 };
 const click=async ev=>{
  const b=ev.target.closest('[data-tc]');if(!b||!el.contains(b))return;const [act,arg]=b.dataset.tc.split(':');
  if(act==='mode'){void load({...st.filters,mode:arg,after:''});return}
  if(act==='reload'){void load();return}
  if(act==='first'||act==='next'){void load({...st.filters,after:act==='first'?'':st.data.next});return}
  if(act==='close-history'){st.history=null;draw();return}
  if(act==='history'){const token=epoch,r=st.data.rows[Number(arg)];try{const history=await api(path+'/handovers/'+r.id+'/history');if(live()&&token===epoch){st.history=history;draw()}}catch(e){if(live())notify(e.message)}}
 };
 el.addEventListener('submit',submit);el.addEventListener('click',click);void load();return()=>{disposed=true;epoch++;el.classList.remove('team-capacity');el.removeEventListener('submit',submit);el.removeEventListener('click',click)};
}
