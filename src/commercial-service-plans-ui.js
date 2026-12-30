import {presentCommerceWorkflow} from './commerce-workflow-ui.js';
const E=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;for(const [k,v] of Object.entries(attrs))if(v!=null)n.setAttribute(k,String(v));return n};
const B=(label,type='button')=>E('button',label,{type,class:'btn'});
const F=(name,label,type,value='',attrs={})=>{const l=E('label',label),i=E('input',null,{name,type,...attrs});i.value=value??'';l.append(i);return l};
const S=(name,label,options,value,required=true)=>{const l=E('label',label),s=E('select',null,{name,required:required?'required':null});for(const [k,v] of options)s.append(E('option',v,{value:k}));s.value=value??'';l.append(s);return l};
const P=(root,title)=>{const n=E('section',null,{class:'commercial-service-panel panel'});n.append(E('h2',title));root.append(n);return n};
const fixed=(n,d)=>n==null?'':Math.floor(n/10**d)+','+String(n%10**d).padStart(d,'0');
const dispositions={reviewed:'Verificată manual',missed:'Omisă declarat',waived:'Renunțare declarată'};
const cadences={monthly:'Lunar',quarterly:'Trimestrial',yearly:'Anual',manual:'Fără periodicitate',other:'Alt interval'};
function defaultRange(){const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit'}).formatToParts(new Date()),y=p.find(i=>i.type==='year').value,m=p.find(i=>i.type==='month').value;return {from:y+'-'+m+'-01',to:y+'-'+m+'-'+new Date(Date.UTC(Number(y),Number(m),0)).getUTCDate()}}
export function mountCommercialServicePlans(root,{api,post,clients=[],notify=()=>{},mode='occurrences'}){
 const meter=mode==='meters',endpoint='/commercial-service-plans/'+(meter?'meters':'occurrences');
 let client='',contract='',dates=defaultRange(),after='',back=[],data=null,editor=null,loading=false,busy=false,error='',alive=true,seq=0;
 const live=n=>alive&&root.isConnected&&n===seq;
 function draw(){
  if(!alive||!root.isConnected)return;
  root.replaceChildren();const wrap=E('div',null,{class:'commercial-service-plans'});root.append(wrap);
  const panel=P(wrap,meter?'Fișe de consum din indecși':'Calendar și revizuire apariții recurente');
  panel.append(E('p',meter?'Calcul privat: diferența dintre două citiri reale × tarif declarat, rotunjită o singură dată la sutime de monedă. Fără TVA, factură, comunicare sau postare. Nu se estimează resetări, înlocuiri, depășiri sau consum între citiri lipsă.':'Calendar orientativ, derivat din data următoare și periodicitatea deja declarate în fișa contractului. Nu schimbă fișa, modelul sau data următoare și nu generează ori emite facturi. Aparițiile trecute nu indică automat obligații sau omisiuni.',{class:'notice'}));
  const f=E('form',null,{class:'commercial-service-fields'});panel.append(f);f.append(S('client','Firmă',[['','Alege firma'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])],client));
  if(!meter){f.append(F('from','Perioada de la','date',dates.from,{required:'required'}),F('to','Până la','date',dates.to,{required:'required'}));if(data)f.append(S('contract','Contract existent',[['','Alege contractul'],...data.contracts.map(c=>[c.id,c.title+' · '+c.counterparty+(c.archived_at?' · arhivat':'')])],contract,false))}
  f.append(B('Actualizează','submit'));f.onsubmit=e=>{e.preventDefault();if(busy)return;const v=Object.fromEntries(new FormData(f));if(client!==v.client)contract='';else if(!meter)contract=v.contract||'';client=v.client;if(!meter)dates={from:v.from,to:v.to};back=[];void load('')};
  f.elements.client.onchange=()=>{if(!busy){client=f.elements.client.value;contract='';if(!meter)dates={from:f.elements.from.value,to:f.elements.to.value};back=[];void load('')}};
  if(f.elements.contract)f.elements.contract.onchange=()=>{if(!busy){contract=f.elements.contract.value;dates={from:f.elements.from.value,to:f.elements.to.value};void load('')}};
  if(loading)panel.append(E('p','Se citesc datele private…',{role:'status'}));if(error)panel.append(E('p',error,{role:'alert',class:'error'}));if(!data){presentCommerceWorkflow(root,meter?'commercial-meter-worksheets':'commercial-occurrence-reviews',{phase:1,context:'form',primary:'form button[type=submit]'});return;}
  if(meter){
   const rows=P(wrap,'Fișe declarate'),add=B('Adaugă fișă de consum');add.dataset.cwAction='new-meter';rows.append(add,E('p','Maximum '+data.limits.worksheets+' fișe; '+data.limits.page+' pe pagină. Suprapunerile sunt blocate. Pentru date comune indecșii trebuie să fie identici; pentru goluri nu deducem consumul.',{class:'mini'}));add.onclick=()=>{if(!busy){editor={};draw()}};
   for(const r of data.rows){const card=E('article',null,{class:'commercial-service-record'});card.append(E('h3',r.meter_reference+' · '+r.unit),E('p',r.from_date+' – '+r.to_date),E('p','Indecși '+fixed(r.from_milli,3)+' → '+fixed(r.to_milli,3)+' · Consum declarat '+fixed(r.usage_milli,3)+' '+r.unit),E('p','Tarif unitar '+fixed(r.rate_minor,2)+' '+r.currency+' · Total orientativ '+fixed(r.total_minor,2)+' '+r.currency),E('p','Referințe: '+r.from_reference+' / '+r.to_reference,{class:'mini'}));const edit=B('Corectează fișa');edit.dataset.cwAction='edit-meter';card.append(edit);edit.onclick=()=>{if(!busy){editor=r;draw()}};rows.append(card)}
   if(!data.rows.length)rows.append(E('p','Nu sunt fișe declarate.'));
   const paging=E('div',null,{class:'commercial-service-actions'});
   if(back.length){const prev=B('Pagina precedentă');prev.onclick=()=>{if(!busy)void load(back.pop())};paging.append(prev)}
   if(data.next){const next=B('Pagina următoare');next.onclick=()=>{if(!busy){back.push(after);void load(data.next)}};paging.append(next)}rows.append(paging);
   if(editor){
    const r=editor,p=P(wrap,r.id?'Corectează fișa de consum':'Fișă de consum nouă'),form=E('form',null,{class:'commercial-service-fields'});p.append(form);
    form.append(F('meter_reference','Identificator contor declarat','text',r.meter_reference||'',{required:'required',maxlength:100,readonly:r.id?'readonly':null}),F('unit','Unitate de măsură declarată','text',r.unit||'',{required:'required',maxlength:24,readonly:r.id?'readonly':null}),S('currency','Monedă',[...['RON','EUR','USD','GBP','CHF'].map(x=>[x,x])],r.currency||'RON'),F('from_date','Data primei citiri','date',r.from_date||'',{required:'required',max:data.today}),F('to_date','Data celei de-a doua citiri','date',r.to_date||'',{required:'required',max:data.today}),F('from_value','Index inițial (max. 3 zecimale)','text',fixed(r.from_milli,3),{required:'required',inputmode:'decimal',maxlength:13}),F('from_reference','Referință independentă prima citire','text',r.from_reference||'',{required:'required',maxlength:180}),F('to_value','Index final (max. 3 zecimale)','text',fixed(r.to_milli,3),{required:'required',inputmode:'decimal',maxlength:13}),F('to_reference','Referință independentă a doua citire','text',r.to_reference||'',{required:'required',maxlength:180}),F('rate','Tarif declarat / unitate (max. 2 zecimale)','text',fixed(r.rate_minor,2),{required:'required',inputmode:'decimal',maxlength:11}));
    if(r.id)form.elements.currency.disabled=true;const continuity=E('label','Confirm că nu a existat resetare, înlocuire sau depășire între citiri.',{class:'commercial-service-check'});continuity.prepend(E('input',null,{name:'continuous',type:'checkbox',required:'required'}));form.append(continuity);
    bindSave(form,v=>{const payload={client,confirm:true,data:{meter_reference:v.meter_reference,unit:v.unit,currency:r.currency||v.currency,from_date:v.from_date,to_date:v.to_date,from_reference:v.from_reference,to_reference:v.to_reference,from_value:v.from_value,to_value:v.to_value,rate:v.rate,continuous:!!v.continuous}};if(r.id){payload.id=r.id;payload.version=r.version}return payload})
   }
  }else if(data.contract){
   const c=data.contract,p=P(wrap,c.title+' · '+c.counterparty);
   p.append(E('p','Ancoră declarată: '+(c.next_date||'Nedeclarată')+' · '+(cadences[c.cadence]||c.cadence)+' · Până la '+(c.end_date||'Nedeclarat')+(c.archived_at?' · Arhivat':'')),E('p','Regulă orientativă: ziua ancorei, limitată la ultima zi a lunii dacă este necesar; luna următoare revine la ziua inițială. Nu proiectăm înaintea ancorei. Modelul de estimare rămâne neschimbat.',{class:'mini'}));
   if(!data.rows.length)p.append(E('p','Nicio apariție proiectată sau observație în perioada selectată. Contractele manuale, arhivate, cu interval nespecificat sau fără ancoră nu se proiectează.'));
   for(const r of data.rows){
    const row=E('article',null,{class:'commercial-service-record'}),status=r.temporal==='past'?'Dată trecută':r.temporal==='today'?'Astăzi':'Viitoare';row.append(E('h3',r.date+' · '+status),E('p',r.projected_now?'Apariție orientativă din fișa curentă.':'Observație păstrată, nu mai este proiectată din fișa curentă.'),E('p',r.review?dispositions[r.review.disposition]+' · '+r.review.reason:'Fără dispoziție manuală.',{class:'mini'}));if(r.stale)row.append(E('p','Observație neactuală după schimbarea contractului.',{class:'notice'}));
    if(r.projected_now){const edit=B(r.review?'Corectează / reconfirmă':'Declară dispoziție');edit.dataset.cwAction='occurrence';edit.onclick=()=>{if(!busy){editor=r;draw()}};row.append(edit)}p.append(row);
   }
   if(editor){
    const r=editor,p=P(wrap,'Dispoziție manuală pentru '+r.date),form=E('form',null,{class:'commercial-service-fields'});p.append(form);
    const list=Object.entries(dispositions).filter(([k])=>k!=='missed'||r.temporal==='past');form.append(S('disposition','Dispoziție',[['','Alege dispoziția'],...list],list.some(([k])=>k===r.review?.disposition)?r.review.disposition:''),F('reason','Motiv explicit','text',r.review?.reason||'',{required:'required',maxlength:180}));
    bindSave(form,v=>{const payload={client,contract_id:c.id,contract_revision:c.revision,confirm:true,data:{occurrence_date:r.date,disposition:v.disposition,reason:v.reason}};if(r.review){payload.id=r.review.id;payload.version=r.review.version}return payload});
   }
  }else if(!meter)wrap.append(E('p','Selectează un contract din registrul existent pentru a proiecta și revizui aparițiile.'));
  presentCommerceWorkflow(root,meter?'commercial-meter-worksheets':'commercial-occurrence-reviews',{phase:!meter&&!data.contract?1:editor?2:meter&&!data.rows?.length?2:3,context:'form',focus:editor?['form [name=confirm]']:[],fold:['.commercial-service-record','[data-cw-action]'],primary:editor?'form [name=confirm] ~ .commercial-service-actions button[type=submit]':meter?'[data-cw-action=new-meter]':data.contract?'[data-cw-action=occurrence]':'form button[type=submit]'});
 }
 function bindSave(form,make){
  const label=E('label','Confirm evidența privată; nu emit facturi, nu transmit și nu modific documente comerciale.',{class:'commercial-service-check'});label.prepend(E('input',null,{type:'checkbox',name:'confirm',required:'required'}));form.append(label);const status=E('p','',{class:'error',role:'alert'}),controls=E('div',null,{class:'commercial-service-actions'}),save=B('Salvează','submit'),cancel=B('Renunță');form.append(status,controls);controls.append(save,cancel);cancel.onclick=()=>{if(!busy){editor=null;draw()}};
  form.onsubmit=async e=>{e.preventDefault();if(busy||!form.elements.confirm.checked)return;const payload=make(Object.fromEntries(new FormData(form)));const t=++seq;busy=true;save.disabled=true;cancel.disabled=true;try{await post(endpoint,payload);if(!live(t))return;notify('Evidență privată salvată.');await load(after)}catch(e){if(live(t))status.textContent=e.message}finally{busy=false;if(form.isConnected){save.disabled=false;cancel.disabled=false}}};
 }
 async function load(cursor){const t=++seq;after=cursor;data=null;editor=null;error='';loading=!!client;draw();if(!client)return;try{const q=new URLSearchParams(meter?{client,after}:{client,contract,...dates});const d=await api(endpoint+'?'+q);if(live(t))data=d}catch(e){if(live(t))error=e.message}finally{if(live(t)){loading=false;draw()}}}
 draw();return ()=>{alive=false;++seq;root.replaceChildren()};
}
