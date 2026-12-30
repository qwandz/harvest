import {attributes,unknown} from './tax-vector.js';
import {accountingDay} from './workflow.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const span=x=>esc(x.starts)+' – '+esc(x.ends||'fără sfârșit declarat');
export function vectorHTML({facts,reviews,events}){
 const detail=Object.entries(facts).map(([key,x])=>'<tr><th scope="row">'+esc(attributes[key][0])+'</th><td><strong>'+esc(x.value)+'</strong>'+(x.changed?'<br>Schimbare în lună':'')+'</td><td>'+(x.source?span(x.source)+'<br>'+esc(x.source.evidence):'—')+'</td><td><button type="button" data-vector="'+key+'" class="btn secondary small">Actualizează</button></td></tr>').join('');
 return '<p class="mini">Situație la sfârșitul lunii. O valoare nouă o înlocuiește pe cea anterioară de la data de început. După expirare se cere reverificare.</p>'+
  '<div class="tablewrap"><table class="table"><thead><tr><th>Element</th><th>Valoare</th><th>Interval declarat și document</th><th></th></tr></thead><tbody>'+detail+'</tbody></table></div>'+
  '<div data-vector-edit></div><h3>De analizat · '+reviews.length+'</h3><p>Aceste indicii nu generează automat obligații sau scadențe.</p>'+
  (reviews.length?'<ul>'+reviews.map(([,text])=>'<li>'+esc(text)+'</li>').join('')+'</ul>':'<p>Nu există indicii suplimentare din valorile completate.</p>')+
  '<details><summary>Istoricul modificărilor · '+events.length+'</summary>'+events.map(e=>'<p>'+esc(attributes[e.attribute][0])+' · '+esc(e.value)+' · '+span(e)+' · '+esc(e.evidence)+' · rev. '+e.seq+'</p>').join('')+'</details>';
}
export function mountTaxVector(root,client,api){
 let epoch=0;
 root.innerHTML='<details class="wf-review-card"><summary>Vector fiscal și evenimente · '+esc(client.name)+'</summary><div class="section"><label>Luna analizată <input type="month" value="'+accountingDay().slice(0,7)+'"></label><p role="status"></p><div data-vector-content></div></div></details>';
 const month=root.querySelector('input'),box=root.querySelector('[data-vector-content]'),status=root.querySelector('[role=status]');
 const live=n=>n===epoch&&root.isConnected;
 async function load(message=''){
  const n=++epoch;box.replaceChildren();status.textContent='';
  if(!month.value)return;
  status.textContent='Se încarcă…';
  try{
   const result=await api('/tax-vector?'+new URLSearchParams({client:client.id,month:month.value}));
   if(!live(n))return;
   status.textContent=message;box.innerHTML=vectorHTML(result);
   for(const btn of box.querySelectorAll('[data-vector]'))btn.onclick=()=>{
    const key=btn.dataset.vector,fact=result.facts[key],editor=box.querySelector('[data-vector-edit]');
    editor.innerHTML='<form class="section"><h3>'+esc(attributes[key][0])+'</h3><label>Valoare<select name="value">'+[unknown,...attributes[key][1]].map(v=>'<option '+(fact.value===v?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'+
     '<div class="work-toolbar"><label>De la<input type="date" name="starts" required></label><label>Până la, inclusiv<input type="date" name="ends"></label></div>'+
     '<label>Referința documentului, fără date personale<input name="evidence" required maxlength="100"></label><label><input type="checkbox" required> Confirm firma și data efectivă. Istoricul se păstrează.</label><p role="alert"></p><button class="btn">Salvează modificarea</button><button type="button" class="btn secondary">Renunță</button></form>';
    const f=editor.querySelector('form');f.elements.starts.focus();
    f.querySelector('[type=button]').onclick=()=>editor.replaceChildren();
    f.onsubmit=async e=>{
     e.preventDefault();if(root.inert||!live(n))return;
     const v=Object.fromEntries(new FormData(f));root.inert=true;
     try{
      await api('/tax-vector',{method:'POST',body:JSON.stringify({...v,ends:v.ends||null,client:client.id,cui:client.cui,attribute:key,seq:fact.seq,confirm:true})});
      if(live(n))await load('Modificare salvată. Verifică intervalul ales.');
     }catch(e){if(live(n))f.querySelector('[role=alert]').textContent=e.message}
     finally{root.inert=false}
    };
   };
  }catch(e){if(live(n)){status.textContent=message+' '+e.message;const retry=document.createElement('button');retry.type='button';retry.textContent='Reîncearcă';retry.onclick=()=>load();box.append(retry)}}
 }
 month.oninput=()=>load();root.querySelector('details').ontoggle=e=>{if(!epoch&&e.target.open)void load()};
}
