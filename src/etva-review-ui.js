const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={prefill:'Decont precompletat',journal:'Jurnale TVA',d300:'D300'};
const states={equal:'Valori egale',open:'Diferență deschisă',missing:'Valori lipsă',explained:'Diferență explicată'};
const amount=n=>n==null?'':(n<0?'-':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0');
const display=n=>n==null?'—':amount(n)+' RON';
export function renderEtvaRows(items){
 return items.length?'<div class="tablewrap"><table class="table"><thead><tr><th>Rând</th><th>Precompletat − D300</th><th>Jurnale − D300</th><th>Stare</th><th>Responsabil</th><th></th></tr></thead><tbody>'+items.map((x,i)=>
  '<tr><td>'+esc(x.row)+' · '+(x.measure==='vat'?'TVA':'Bază')+'</td><td>'+display(x.prefill)+'</td><td>'+display(x.journal)+'</td><td>'+esc(states[x.state])+'</td><td>'+esc(x.owner)+'</td><td><button type="button" data-review="'+i+'" class="btn secondary small">Revizuiește</button></td></tr>').join('')+'</tbody></table></div>':'<p>Nu sunt rânduri în această pagină.</p>';
}
export function mountEtvaReview(el,{api,post,client,today}){
 let epoch=0,offset=0,disposed=false,busy=false;
 const live=n=>!disposed&&n===epoch&&el.isConnected;
 el.innerHTML='<section class="panel section"><h2>Comparație e-TVA · '+esc(client.name)+'</h2><p>Transcrie separat valorile din cele trei surse, în RON. Comparația rămâne internă. Jurnalele și D300 rămân neschimbate.</p><label>Luna analizată <input type="month" required value="'+esc(String(today||'').slice(0,7))+'"></label><div data-list></div><div data-editor></div><p role="status"></p></section>';
 const period=el.querySelector('input'),list=el.querySelector('[data-list]'),editor=el.querySelector('[data-editor]'),status=el.querySelector('[role=status]');
 function edit(x={}){
  const n=epoch;
  editor.innerHTML='<form class="section"><h3>'+(x.revision?'Revizia '+(x.revision+1):'Rând nou')+'</h3><div class="work-toolbar"><label>Rând D300<input name="row" required maxlength="7" value="'+esc(x.row)+'" '+(x.row?'readonly':'')+'></label><label>Indicator<select name="measure" '+(x.measure?'disabled':'')+'><option value="vat">TVA</option><option value="base" '+(x.measure==='base'?'selected':'')+'>Bază</option></select></label></div><p>Lasă valoarea și referința goale dacă lipsesc. Introdu zero doar când apare în sursă.</p>'+
   Object.entries(labels).map(([key,label])=>'<div class="work-toolbar"><label>'+label+'<input inputmode="decimal" name="'+key+'" value="'+amount(x.values?.[key])+'"></label><label>Referință '+label+'<input maxlength="80" name="'+key+'_ref" value="'+esc(x.refs?.[key])+'"></label></div>').join('')+
   '<label>Responsabil · cod intern<input name="owner" required maxlength="80" value="'+esc(x.owner)+'"></label><label>Explicație fără date personale<textarea name="explanation" maxlength="300">'+esc(x.explanation)+'</textarea></label><label><input name="justified" type="checkbox"> Am justificat diferența în această revizie</label><label><input type="checkbox" required> Confirm firma, luna, rândul și sursele</label><button class="btn">Salvează comparația</button><button class="btn secondary" type="button">Renunță</button></form>';
  const f=editor.querySelector('form');f.querySelector('[type=button]').onclick=()=>editor.replaceChildren();
  f.elements.row.focus();
  f.onsubmit=async e=>{
   e.preventDefault();if(busy||!live(n))return;
   const data=Object.fromEntries(new FormData(f));
   for(const k of Object.keys(labels)){data[k]=data[k].trim()||null;data[k+'_ref']=data[k+'_ref'].trim()||null}
   busy=true;el.inert=true;
   try{
    await post('/etva-reviews',{...data,client:client.id,period:period.value,measure:x.measure||data.measure,revision:x.revision||0,confirm:true,justified:f.elements.justified.checked});
    if(live(n))await load(offset,'Revizie salvată.');
   }catch(error){if(live(n))status.textContent=error.message}
   finally{busy=false;el.inert=false}
  };
 }
 async function load(start=0,message=''){
  const n=++epoch;offset=start;editor.replaceChildren();list.replaceChildren();status.textContent='';
  if(!period.value)return;
  status.textContent='Se încarcă…';
  try{
   const r=await api('/etva-reviews?'+new URLSearchParams({client:client.id,period:period.value,offset}));
   if(!live(n))return;
   status.textContent=message;
   list.innerHTML=renderEtvaRows(r.items)+'<button type="button" class="btn secondary" data-add>Adaugă rând</button>';
   list.querySelector('[data-add]').onclick=()=>edit();
   for(const b of list.querySelectorAll('[data-review]'))b.onclick=()=>edit(r.items[Number(b.dataset.review)]);
   if(offset)action('Înapoi',offset-50);
   if(r.next!=null)action('Continuă',r.next);
  }catch(error){if(live(n)){status.textContent=message+' '+error.message;action('Reîncearcă',offset)}}
 }
 function action(label,page){const b=document.createElement('button');b.type='button';b.className='btn secondary';b.textContent=label;b.onclick=()=>load(page);list.append(b)}
 period.oninput=()=>load();void load();return ()=>{disposed=true;el.replaceChildren()};
}
