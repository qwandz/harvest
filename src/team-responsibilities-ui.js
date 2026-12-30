import {assignmentBatch,applyAssignments} from './task-assignment-batch.js';
import {practiceFlowGuide,practiceScope} from './practice-flow-ui.js';
// Owner-only responsibility metadata. Safe DOM construction; no interpolated HTML.
const stateLabel={unassigned:'Neatribuit',active:'Responsabil activ',unavailable:'Indisponibil · acces retras sau cont dezactivat'};
const tasksLabel={open:'Deschisă',submitted:'Predată',done:'Finalizată',cancelled:'Anulată'};
const node=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=String(txt);if(cls)e.className=cls;return e};
const button=(txt,kind='secondary')=>{const b=node('button',txt,'btn '+kind);b.type='button';return b};
const label=(text,input)=>{const el=node('label',undefined,'responsibility-field');el.append(node('span',text),input);return el};
const option=(value,text)=>{const el=node('option',text);el.value=value;return el};
const nameFor=(row,key)=>row.candidates.find(x=>x.id===row[key])?.name||'';
function statusContent(row,key,state){
 const el=node('div',undefined,'responsibility-status '+(state==='unavailable'?'responsibility-warning':''));
 el.append(node('strong',stateLabel[state]||'Indisponibil'));
 if(state==='active'){const name=nameFor(row,key);if(name)el.append(node('span',name));else el.append(node('span','Nume indisponibil în selecție'))}
 return el;
}
function selectPerson(row,key,status,closed){
 const select=node('select');select.name=key;select.append(option('','Fără responsabil'));
 if(!closed&&!row.candidates_over_limit)for(const c of row.candidates)select.append(option(c.id,c.name));
 const current=row[key];
 if(current&&status==='active'&&!closed&&!row.candidates_over_limit)select.value=current;
 else if(current){select.append(option('__unavailable',status==='unavailable'?'Acces indisponibil · alege explicit o opțiune':'Responsabil anterior · alege o opțiune'));select.value='__unavailable'}
 return select;
}
export function mountTeamResponsibilities(el,{api,post,clients=[],mode='firms',initialClient='',notify}){
 const firms=mode==='firms';
 let disposed=false,epoch=0,busy=false,rows=[],next=null,selected=null,filterClient=initialClient||'',period='',after='',pageStack=[],error='';
 const live=()=>!disposed&&el.isConnected;
 const intro=node('section',undefined,'panel responsibility-intro'),head=node('div',undefined,'intel-header'),guide=node('div');
 head.append(node('span','CABINET · ECHIPĂ','eyebrow'),node('h2',firms?'Responsabili pe firme':'Responsabili pe sarcini'),node('p',firms?'Stabilește persoana principală și o rezervă distinctă pentru fiecare firmă.':'Atribuie explicit unei persoane o sarcină deja existentă. Nu creează sarcini noi.'));
 intro.append(head,node('p','Evidență privată a cabinetului. Sunt eligibili numai colaboratorii activi cu acces deja acordat firmei. Nu modificăm drepturi, termene sau stări și nu trimitem mesaje.','notice'));
 const filters=node('form',undefined,'responsibility-filters');filters.dataset.responsibilityFilter='';
 const clientSelect=node('select');clientSelect.name='client';clientSelect.append(option('','Toate firmele'));
 for(const c of clients)clientSelect.append(option(c.id,c.name+(c.cui?' · '+c.cui:'')));
 if(filterClient&&!clients.some(c=>c.id===filterClient))clientSelect.append(option(filterClient,'Firma selectată'));
 clientSelect.value=filterClient;
 filters.append(label('Firmă',clientSelect));
 const month=node('input');month.name='period';month.type='month';month.min='2000-01';month.max='2099-12';
 if(!firms)filters.append(label('Luna sarcinii (opțional)',month));
 const search=button('Aplică filtre','');search.type='submit';filters.append(search);intro.append(filters);
 const content=node('div',undefined,'responsibility-results'),message=node('p',undefined,'error');message.setAttribute('role','alert');
 const pager=node('div',undefined,'responsibility-pager'),prev=button('Pagina anterioară'),more=button('Pagina următoare'),count=node('span',undefined,'mini');
 pager.append(prev,count,more);el.replaceChildren(guide,intro,message,content,pager);
 function guidance(){guide.innerHTML=practiceFlowGuide({step:selected?2:rows.length?2:1,steps:['Alege contextul',firms?'Atribuie responsabil':'Atribuie sarcina','Verifică lista'],scope:practiceScope(clients,filterClient,period),next:selected?'Alege explicit persoanele eligibile și confirmă responsabilitatea.':busy?'Se caută responsabilitățile pentru selecția curentă.':rows.length?'Selectează o fișă și modifică responsabilitatea dacă este necesar.':'Alege firma'+(firms?' sau toate firmele.':' și, opțional, luna sarcinii.')});}
 function setBusy(v){busy=v;search.disabled=v;prev.disabled=v||!pageStack.length;more.disabled=v||!next;clientSelect.disabled=v;month.disabled=v;for(const b of content.querySelectorAll('button,input,select'))b.disabled=v;}
 function batchPanel(){
  const pool=rows.filter(r=>!r.assignee_user_id&&['open','submitted'].includes(r.status)&&!r.candidates_over_limit&&r.candidates.length);
  if(!pool.length)return;
  const box=node('details',undefined,'panel section'),who=node('select'),list=node('div',undefined,'section'),preview=node('div',undefined,'section');
  const people=new Map(pool.flatMap(r=>r.candidates.map(x=>[x.id,x.name])));
  who.append(option('','Alege colaboratorul'));
  for(const [id,name] of people)who.append(option(id,name));
  box.append(node('summary','Atribuie în lot · sarcini fără responsabil'),node('p','Doar sarcinile de pe această pagină accesibile persoanei alese. Nu se trimit mesaje și nu se schimbă drepturi.','mini'),label('Responsabil',who),list,preview);
  const describe=r=>r.client_name+' · '+r.period+' · '+r.title+' · '+(r.due_date||'fără termen');
  who.onchange=()=>{
   preview.replaceChildren();list.replaceChildren();if(!who.value)return;
   const eligible=pool.filter(x=>x.candidates.some(c=>c.id===who.value));
   const controls=eligible.map(r=>{
    const x=node('input');x.type='checkbox';x.onchange=()=>preview.replaceChildren();list.append(label(describe(r),x));return [r,x];
   });
   const review=button('Verifică selecția');list.append(review);
   review.onclick=()=>{
    const chosen=controls.filter(([,x])=>x.checked).map(([r])=>r);
    let pending;
    try{pending=assignmentBatch(pool,chosen.map(x=>x.id),who.value)}
    catch(e){preview.textContent=e.message;return}
    const confirm=button('Confirmă atribuirea internă',''),result=node('div');result.setAttribute('role','status');
    preview.replaceChildren(node('strong',people.get(who.value)+' · '+pending.length+' sarcini'),...chosen.map(x=>node('p',describe(x))),confirm,result);
    const total=pending.length;
    confirm.onclick=async()=>{
     if(busy||!pending.length||!box.isConnected)return;
     setBusy(true);const current=++epoch;
     const res=await applyAssignments(pending,b=>post?post('/team-responsibilities',b):api('/team-responsibilities',{method:'POST',body:JSON.stringify(b)}),()=>live()&&epoch===current&&box.isConnected);
     if(!live()||epoch!==current||!res)return;
     pending=res.failed.map(x=>x.item);
     if(!pending.length){notify?.('Toate cele '+total+' atribuiri au fost confirmate.');await load();return}
     result.replaceChildren(node('strong',(total-pending.length)+' din '+total+' salvate. Verifică rezultatele neconfirmate.'));
     for(const x of res.failed)result.append(node('p',describe(chosen.find(c=>c.id===x.item.target_id))+' · '+x.message));
     confirm.textContent='Reîncearcă doar cele '+pending.length+' neconfirmate';
     const reload=button('Reîncarcă starea actuală');reload.onclick=()=>{if(!busy)load()};result.append(reload);
     busy=false;confirm.disabled=false;box.open=true;
    };
   };
  };
  content.append(box);
 }
 function draw(){
  if(!live())return;guidance();message.textContent=error;content.replaceChildren();
  if(!firms&&!selected)batchPanel();
  const rest=selected?node('details',undefined,'practice-flow-register'):null;if(rest)rest.append(node('summary','Alte înregistrări de pe această pagină'));
  if(!rows.length)content.append(node('p','Nicio înregistrare în selecție.','empty'));
  for(const row of rows){
   const card=node('article',undefined,'panel responsibility-row');card.dataset.responsibilityRow=row.id;
   const header=node('header',undefined,'responsibility-row-head');header.append(node('h3',firms?row.client_name:row.title));
   if(!firms)header.append(node('p',row.client_name+' · '+row.period+' · '+(tasksLabel[row.status]||row.status)+(row.due_date?' · Termen: '+row.due_date:''),'mini'));
   card.append(header);
   const states=node('div',undefined,'responsibility-states');
   if(firms){for(const [key,st,title] of [['primary_user_id','primary_state','Principal'],['backup_user_id','backup_state','Rezervă']]){const sub=node('div');sub.append(node('span',title,'mini'),statusContent(row,key,row[st]));states.append(sub)}}
   else states.append(statusContent(row,'assignee_user_id',row.assignee_state));card.append(states);
   if(row.candidates_over_limit)card.append(node('p','Lista eligibilă depășește limita. Nu se poate selecta un colaborator dintr-o listă incompletă.','notice'));
   else if(!row.candidates.length)card.append(node('p','Nu există colaboratori eligibili pentru această firmă.','muted'));
   if(selected===row.id){
    const f=node('form',undefined,'responsibility-editor');f.dataset.responsibilityForm='';
    const closed=!firms&&!['open','submitted'].includes(row.status);
    if(closed)f.append(node('p','Sarcina este închisă. Poți doar elimina responsabilitatea salvată.','notice'));
    if(firms){f.append(label('Responsabil principal',selectPerson(row,'primary_user_id',row.primary_state,false)),label('Responsabil de rezervă',selectPerson(row,'backup_user_id',row.backup_state,false)))}
    else f.append(label('Persoană responsabilă',selectPerson(row,'assignee_user_id',row.assignee_state,closed)));
    const check=node('input');check.type='checkbox';check.required=true;check.name='confirm';f.append(label('Confirm salvarea responsabilității interne.',check));
    const panelError=node('p',undefined,'error');panelError.setAttribute('role','alert');f.append(panelError);
    const actions=node('div',undefined,'responsibility-pager'),save=button('Salvează',''),cancel=button('Renunță');save.type='submit';actions.append(save,cancel);f.append(actions);
    cancel.addEventListener('click',()=>{if(!busy){selected=null;draw()}});
    f.addEventListener('submit',async e=>{
     e.preventDefault();if(busy||!f.reportValidity())return;
     const raw=new FormData(f),keys=firms?['primary_user_id','backup_user_id']:['assignee_user_id'];
     if(keys.some(k=>raw.get(k)==='__unavailable')){panelError.textContent='Alege explicit un colaborator eligibil sau fără responsabil.';return}
     const input=Object.fromEntries(keys.map(k=>[k,raw.get(k)||null]));
     if(firms&&input.primary_user_id&&input.primary_user_id===input.backup_user_id){panelError.textContent='Persoana principală și de rezervă trebuie să fie distincte.';return}
     const body={mode,client_id:row.client_id,target_id:row.id,revision:row.revision,confirm:true,...input};
     const n=++epoch;setBusy(true);
     try{if(post)await post('/team-responsibilities',body);else await api('/team-responsibilities',{method:'POST',body:JSON.stringify(body)});if(!live()||n!==epoch)return;notify?.('Responsabilitatea privată a fost salvată.');selected=null;await load()}
     catch(e){if(!live()||n!==epoch)return;panelError.textContent=(e.message||'Salvare indisponibilă.')+' Reîncarcă lista pentru accesul actual.';setBusy(false)}
    });
    card.classList.add('practice-flow-current');card.append(f);
   }else{const edit=button('Modifică responsabilitatea');edit.dataset.responsibilityEdit=row.id;edit.disabled=row.candidates_over_limit;edit.addEventListener('click',()=>{if(!busy){selected=row.id;draw();content.querySelector('[data-responsibility-form] select')?.focus()}});card.append(edit)}
   if(rest&&row.id!==selected)rest.append(card);else content.append(card);
  }
  if(rest&&rest.children.length>1)content.append(rest);
  count.textContent='Pagina '+(pageStack.length+1)+' · '+rows.length+' înregistrări';setBusy(false);
  for(const card of content.querySelectorAll('[data-responsibility-row]')){const r=rows.find(x=>x.id===card.dataset.responsibilityRow);const b=card.querySelector('[data-responsibility-edit]');if(b&&r?.candidates_over_limit)b.disabled=true}
 }
 async function load(){
  const n=++epoch;selected=null;error='';rows=[];next=null;content.replaceChildren(node('p','Se încarcă…','muted'));message.textContent='';setBusy(true);guidance();
  try{const q=new URLSearchParams({mode,client:filterClient,after});if(!firms&&period)q.set('period',period);const d=await api('/team-responsibilities?'+q);if(!live()||n!==epoch)return;rows=d.rows;next=d.next;draw()}
  catch(e){if(!live()||n!==epoch)return;error=e.message||'Evidență indisponibilă.';draw()}
 }
 filters.addEventListener('submit',e=>{e.preventDefault();if(!busy){filterClient=clientSelect.value;period=month.value;after='';pageStack=[];load()}});
 prev.addEventListener('click',()=>{if(!busy&&pageStack.length){after=pageStack.pop();load()}});
 more.addEventListener('click',()=>{if(!busy&&next){pageStack.push(after);after=next;load()}});
 load();return ()=>{disposed=true;epoch++};
}
