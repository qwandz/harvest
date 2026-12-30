import {reportPanel,mountReport} from './driver-report.js';
import {amefPanel,mountAmef} from './amef-check.js';
import {DECLARATION_FORMS} from './declaration-forms.js';
import {deviceCalendar} from './z-devices.js';
import {accountingDay} from './workflow.js';
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const labels={verified:'Verificat',inactive:'Fără activitate confirmată',review:'De întrebat',unclear:'Neclar',conflict:'Act primit după confirmarea pauzei',future:'Zi viitoare'};
const save='<label><input required type="checkbox" name="confirm"> Am verificat datele și sursa.</label><button class="btn">Salvează</button><p role="alert"></p>';
export async function mountZDevices(el,data,{api,post}){
 if(!el||!data||data.over_limit)return;
 const scope={client:data.client.id,period:data.period};
 let epoch=0;
 async function load(selected=''){
  const n=++epoch;
  try{
   const {devices,notes}=await api('/z-devices?'+new URLSearchParams(scope));if(!el.isConnected||n!==epoch)return;
   const today=accountingDay();
   const unmatched=data.sources.filter(r=>r.calendar_date&&!devices.some(d=>d.serial===String(r.device||'').replace(/\s/g,'').toUpperCase()&&r.calendar_date>=d.first_day&&(!d.last_day||r.calendar_date<=d.last_day)));
   const missing=unmatched.length?'<p class="notice warn">'+unmatched.length+' rapoarte fără aparat activ la data înscrisă. Verifică seria și intervalul.</p>':'';
   const amef='<details class="z-device"><summary>Verifică formularele AMEF</summary>'+DECLARATION_FORMS.filter(([code])=>['A4202','A4200','F4105','F4109','F4110'].includes(code)).map(([code,title,note,url])=>'<p><a class="linktext" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(code+' · '+title)+'</a> '+esc(note)+'</p>').join('')+'</details>';
   const cards=devices.map(device=>{
    const days=deviceCalendar(device,data.days,data.sources,notes,today);
    const options=days.filter(x=>x.date<=today).map(x=>'<option>'+x.date+'</option>').join('');
    return '<details class="z-device" '+(selected===device.id?'open':'')+'><summary>'+esc(device.serial)+' · '+esc(device.driver)+' · '+days.filter(x=>['review','unclear','conflict'].includes(x.state)).length+' zile de verificat</summary>'+
    '<p>Activ din '+esc(device.first_day)+' până la '+esc(device.last_day||'o dată nespecificată')+'</p><div class="z-device-days">'+days.map(x=>'<article class="zd-'+x.state+'"><strong>'+x.date.slice(-2)+'</strong> '+labels[x.state]+
    (x.reports?'<small>'+x.reports+' rapoarte'+(x.cents===null?'':' · '+(x.cents/100).toLocaleString('ro-RO',{minimumFractionDigits:2})+' lei brut')+'</small>':'')+
    (x.reason?'<small>'+esc(x.reason)+'</small>':'')+'</article>').join('')+'</div>'+
    '<div data-amef-device="'+esc(device.id)+'">'+amefPanel+reportPanel+'</div>'+
    (options?'<form class="section" data-device="'+esc(device.id)+'"><label class="field">Ziua<select name="day">'+options+'</select></label><label class="field">Decizie<select name="action"><option value="review">De întrebat</option><option value="inactive">Fără activitate confirmată</option>'+(!device.last_day?'<option value="end">Ultima zi activă a aparatului</option>':'')+'</select></label><label class="field">Motiv pentru zi (opțional la închiderea aparatului)<input maxlength="200" name="reason"></label>'+save+'</form>':'')+'</details>';
   }).join('');
   el.innerHTML='<h2>Aparate și șoferi</h2><p>O zi fără raport nu înseamnă venit zero. Confirmările nu generează F4109. Pentru A4202 folosește XML-ul original al aparatului.</p>'+
    amef+missing+(cards||'<p>Niciun aparat înregistrat pentru această lună.</p>')+
    '<details class="z-device"><summary>Adaugă aparat sau schimbă șoferul</summary><p>Închide mai întâi intervalul anterior dacă se schimbă șoferul aceleiași serii.</p><form class="section"><input type="hidden" name="action" value="add"><label class="field">Serie fiscală<input name="serial" required maxlength="32"></label><label class="field">Șofer sau indicativ<input name="driver" required maxlength="60"></label><label class="field">Prima zi activă<input type="date" name="start" required></label><label class="field">Ultima zi activă, dacă este cunoscută<input type="date" name="end"></label>'+save+'</form></details>';
   for(const holder of el.querySelectorAll('[data-amef-device]')){
    const device=devices.find(d=>d.id===holder.dataset.amefDevice);
    if(device)mountReport(holder,{device,client:data.client,period:data.period,today,days:deviceCalendar(device,data.days,data.sources,notes,today)});
    if(device)mountAmef(holder.querySelector('form'),{serial:device.serial,cui:data.client.cui,period:data.period});
   }
   for(const form of el.querySelectorAll('form:not([data-amef])'))form.onsubmit=async e=>{
    e.preventDefault();const v=Object.fromEntries(new FormData(form)),device=devices.find(x=>x.id===form.dataset.device);
    const button=form.querySelector('button');if(button.disabled)return;
    button.disabled=true;
    try{
     await post('/z-devices',{...scope,...v,id:device?.id,revision:device?.revision,previous:notes.find(x=>x.device_id===device?.id&&x.day===v.day)?.id||0,confirm:v.confirm==='on'});
     if(el.isConnected)await load(device?.id);
    }catch(error){form.querySelector('[role=alert]').textContent=error.message;button.disabled=false}
   };
  }catch(error){if(el.isConnected&&n===epoch)el.textContent=error.message}
 }
 await load();
}
