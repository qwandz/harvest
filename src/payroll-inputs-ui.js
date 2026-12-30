import {prepFlow,prepContext} from './fiscal-prep-flow-ui.js';
// Two private owner workflows: pseudonymous references and manual monthly time.
const el=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;for(const [k,v] of Object.entries(attrs)){if(v!=null)n.setAttribute(k,String(v))}return n};
const field=(name,label,type,value='',attrs={})=>{const l=el('label',label);const input=el('input',null,{name,type,...attrs});input.value=value??'';l.append(input);return l};
const button=(label,type='button')=>el('button',label,{type,class:'btn'});
const makePanel=(parent,title)=>{const section=el('section',null,{class:'payroll-input-panel card'});section.append(el('h2',title));parent.append(section);return section};
const initialMonth=()=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit'}).formatToParts(new Date());return parts.find(x=>x.type==='year').value+'-'+parts.find(x=>x.type==='month').value};
export function mountPayrollInputs(root,{api,post,clients=[],notify=()=>{},mode='employees'}){
 const monthly=mode==='monthly-time',endpoint='/payroll-inputs/'+(monthly?'monthly-time':'employees');
 let client='',month=initialMonth(),after='',back=[],data=null,editor=null,error='',loading=false,busy=false,alive=true,sequence=0;
 const live=t=>alive&&root.isConnected&&t===sequence;
 function draw(){
  if(!alive||!root.isConnected)return;
  root.replaceChildren();
  const wrap=el('div',null,{class:'payroll-inputs'});root.append(wrap);
  wrap.insertAdjacentHTML('beforeend',prepFlow({steps:monthly?['Firmă și lună','Alege salariatul','Confirmă pontajul']:['Alege firma','Alege referința','Salvează fișa'],current:editor?2:data?1:0,hint:editor?(monthly?'Declară minutele și confirmă pontajul.':'Completează fișa cu datele declarate.'):data?(monthly?'Alege o referință pentru a înregistra pontajul.':'Adaugă o referință sau revizuiește una existentă.'):monthly?'Alege firma și luna, apoi deschide pontajul.':'Alege firma pentru a deschide registrul.',context:prepContext(clients,client,monthly?month:'')}));

  const filter=makePanel(wrap,monthly?'Pontaj lunar declarat':'Referințe de salariați');
  filter.append(el('p',monthly?'Înregistrează manual minutele de muncă și de absență pentru fiecare referință. Nu deducem drepturi, concedii, salarii, contribuții, declarații sau note contabile.':'Registru privat, cu cod generat automat, interval contractual și minute zilnice declarate. Nu introduce nume, CNP, adresă, informații de sănătate sau alte date de identificare.',{class:'notice'}));
  const f=el('form',null,{class:'payroll-input-fields'});filter.append(f);
  const l=el('label','Firmă'),sel=el('select',null,{name:'client',required:'required'});
  sel.append(el('option','Alege firma',{value:''}));
  for(const c of clients)sel.append(el('option',c.name+(c.cui?' · '+c.cui:''),{value:c.id}));
  sel.value=client;l.append(sel);f.append(l);
  if(monthly)f.append(field('month','Luna','month',month,{required:'required',min:'2000-01',max:'2099-12'}));
  f.append(button(monthly?'Deschide pontajul':'Deschide registrul','submit'));
  f.onsubmit=e=>{e.preventDefault();if(busy)return;client=sel.value;if(monthly)month=f.elements.month.value;back=[];void load('')};
  // Scope is committed by the explicit submit button; changing one field alone does not load a different context.
  if(loading)filter.append(el('p','Se citesc datele private…',{role:'status'}));
  if(error)filter.append(el('p',error,{role:'alert',class:'error'}));
  if(!data){if(!loading&&!error)wrap.append(el('p','Selectează contextul de lucru pentru a continua.',{class:'prep-flow-empty'}));return;}
  const panel=makePanel(wrap,monthly?'Salariați în intervalul selectat':'Registrul de referințe');
  panel.hidden=!!editor;filter.hidden=!!editor;
  panel.append(el('p',monthly?'Lipsă înregistrare nu înseamnă zero minute. Confirmă separat fiecare pontaj. O modificare a fișei cere reconfirmarea pontajului.':'Fiecare cod este local firmei. Corecțiile schimbă revizia și pot face pontajele anterioare neconfirmate pentru fișa curentă.',{class:'mini'}));
  if(!monthly){const b=button('Adaugă referință');panel.append(b);b.onclick=()=>{if(!busy){editor={};draw()}}}
  for(const r of data.rows){
   const card=el('article',null,{class:'payroll-input-record'});
   card.append(el('h3',r.employee_ref),el('p',r.contract_start+' → '+(r.contract_end||'Termen nedeclarat')+' · '+r.daily_minutes+' minute/zi declarate'),el('p','Revizie fișă: '+r.version,{class:'mini'}));
   if(monthly){
    if(r.time_id){card.append(el('p','Muncă: '+r.worked_minutes+' min · Absență: '+r.absence_minutes+' min'),el('p','Revizie pontaj: '+r.time_version+(r.employee_version!==r.version?' · Necesită reconfirmare după modificarea fișei':''),{class:r.employee_version!==r.version?'notice':'mini'}))}
    else card.append(el('p','Pontaj nedeclarat',{class:'mini'}));
   }
   const b=button(monthly?(r.time_id?'Corectează / reconfirmă':'Declară pontaj'):'Corectează fișa');if(r.time_id||!monthly)b.classList.add('secondary');card.append(b);b.onclick=()=>{if(!busy){editor=r;draw()}};panel.append(card);
  }
  if(!data.rows.length)panel.append(el('p',monthly?'Nu există referințe în interval. Adaugă mai întâi o fișă de salariat.':'Nu există referințe declarate.'));
  const paging=el('div',null,{class:'payroll-input-actions'});
  if(back.length){const prev=button('Pagina precedentă');prev.onclick=()=>{if(!busy){const cursor=back.pop();void load(cursor)}};paging.append(prev)}
  if(data.next){const next=button('Pagina următoare');next.onclick=()=>{if(!busy){back.push(after);void load(data.next)}};paging.append(next)}
  paging.append(el('span','Maximum '+data.limits.page+' referințe pe pagină; limita firmei: '+data.limits.employees+'; '+data.limits.months_per_employee+' luni per referință.',{class:'mini'}));panel.append(paging);
  if(editor){
   const r=editor,box=makePanel(wrap,monthly?'Declară minutele pentru '+r.employee_ref:r.id?'Corectează '+r.employee_ref:'Referință nouă');
   const form=el('form',null,{class:'payroll-input-fields'});box.append(form);
   if(monthly){
    form.append(field('worked_minutes','Minute lucrate (întregi)','number',r.worked_minutes??'',{required:'required',min:0,max:44640,step:1}),field('absence_minutes','Minute de absență (întregi)','number',r.absence_minutes??'',{required:'required',min:0,max:44640,step:1}));
    form.append(el('p','Introdu 0 numai dacă este o valoare declarată explicit. Nu se solicită motivul absenței, document medical sau date personale.',{class:'mini'}));
   }else form.append(field('contract_start','Început contractual declarat','date',r.contract_start??'',{required:'required',min:'2000-01-01',max:'2099-12-31'}),field('contract_end','Sfârșit contractual declarat (opțional)','date',r.contract_end??'',{min:'2000-01-01',max:'2099-12-31'}),field('daily_minutes','Minute zilnice declarate, 1–1.440','number',r.daily_minutes??'',{required:'required',min:1,max:1440,step:1}));
   const confirm=el('label','Confirm datele manuale; nu reprezintă un calcul salarial sau o transmitere oficială.',{class:'payroll-input-check'});
   const checkbox=el('input',null,{type:'checkbox',required:'required',name:'confirm'});confirm.prepend(checkbox);form.append(confirm);
   const status=el('p','',{role:'alert',class:'error'});form.append(status);
   const controls=el('div',null,{class:'payroll-input-actions'}),save=button('Salvează','submit'),cancel=button('Înapoi la listă');cancel.classList.add('secondary');controls.append(save,cancel);form.append(controls);cancel.onclick=()=>{if(!busy){editor=null;draw()}};
   form.onsubmit=async e=>{e.preventDefault();if(busy||!checkbox.checked)return;
    const v=Object.fromEntries(new FormData(form)),payload={client,confirm:true,data:monthly?{month,worked_minutes:Number(v.worked_minutes),absence_minutes:Number(v.absence_minutes)}:{contract_start:v.contract_start,contract_end:v.contract_end||null,daily_minutes:Number(v.daily_minutes)}};
    if(monthly){payload.employee_id=r.id;payload.employee_version=r.version;if(r.time_id){payload.id=r.time_id;payload.version=r.time_version}}
    else if(r.id){payload.id=r.id;payload.version=r.version}
    busy=true;const t=++sequence;root.querySelectorAll('button,input,select').forEach(x=>x.disabled=true);
    try{await post(endpoint,payload);if(!live(t))return;notify('Date private salvate.');editor=null;await load(after)}
    catch(e){if(live(t))status.textContent=e.message}
    finally{busy=false;if(root.isConnected&&alive)root.querySelectorAll('button,input,select').forEach(x=>x.disabled=false)}
   };
   form.querySelector('input')?.focus();
  }
 }
 async function load(cursor){const t=++sequence;data=null;editor=null;error='';after=cursor;loading=!!client;draw();if(!client)return;
  try{const params=new URLSearchParams({client,after});if(monthly)params.set('month',month);const value=await api(endpoint+'?'+params);if(live(t))data=value}
  catch(e){if(live(t))error=e.message}
  finally{if(live(t)){loading=false;draw()}}
 }
 draw();return ()=>{alive=false;++sequence;root.replaceChildren()};
}
