
import {accountingDay} from './workflow.js';
const labels={changed:'Date diferite',new:'Nouă',existing:'Deja creată',review:'Verifică profilul'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mountPlan(root,api){
 let epoch=0;
 const live=n=>root.isConnected&&n===epoch;
 root.innerHTML='<details class="wf-review-card"><summary>Planifică o declarație pentru mai multe firme</summary><form class="section"><p>Se compară profilurile active pentru același formular. Verifică perioada raportată și scadența pentru fiecare firmă. Fișele existente rămân neschimbate.</p><div class="work-toolbar"><label>Cod formular<input name="code" required maxlength="20" placeholder="D300"></label><label>Perioada raportată<input name="report_period" required maxlength="7" placeholder="2026-T4"></label><label>Luna de lucru<input name="work_month" required type="month" value="'+accountingDay().slice(0,7)+'"></label><label>Depunere verificată<input name="due_date" type="date" required></label></div><label>Temei sau explicație<input name="note" required maxlength="240"></label><button class="btn secondary">Previzualizează firmele</button></form><p role="status"></p><div data-proposals></div></details>';
 const f=root.querySelector('form'),box=root.querySelector('[data-proposals]'),msg=root.querySelector('[role=status]');
 f.oninput=()=>{epoch++;box.replaceChildren();msg.textContent=''};
 f.onsubmit=e=>{e.preventDefault();void show(0)};
 async function show(offset){
  const n=++epoch,{code,...draft}=Object.fromEntries(new FormData(f));
  const scope={code:code.trim().toUpperCase(),report_period:draft.report_period,work_month:draft.work_month,due_date:draft.due_date,offset};
  msg.textContent='Se compară profilurile…';box.replaceChildren();
  try{
   const page=await api('/declaration-profiles/portfolio?'+new URLSearchParams(scope));
   if(!live(n))return;
   msg.textContent=scope.code+' · raportare '+scope.report_period+' · lucru '+scope.work_month+' · depunere '+scope.due_date+' · pagina '+(offset/50+1);
   box.innerHTML=page.items.length?'<div class="tablewrap"><table class="table"><thead><tr><th>Firmă</th><th>Variantă</th><th>Rezultat</th><th>Termen salvat</th></tr></thead><tbody>'+page.items.map((r,i)=>
    '<tr><td><label>'+(r.plan==='new'?'<input type="checkbox" data-pick="'+i+'"> ':'')+esc(r.name)+' · '+esc(r.cui)+'</label></td><td>'+esc(r.variant)+'</td><td data-result="'+i+'">'+labels[r.plan]+'</td><td>'+esc(r.due_date||'—')+'</td></tr>').join('')+'</tbody></table></div>':'<p>Niciun profil pentru această selecție.</p>';
   const button=(text,fn)=>{const b=document.createElement('button');b.type='button';b.className='btn secondary small';b.textContent=text;b.onclick=fn;box.append(b)};
   if(offset)button('Înapoi',()=>show(offset-50));
   if(page.next!=null)button('Continuă',()=>show(page.next));
   if(page.items.some(r=>r.plan==='new'))button('Creează numai fișele bifate',async()=>{
    if(root.inert||!live(n))return;
    const picks=[...box.querySelectorAll('[data-pick]:checked')],rows=picks.map(x=>page.items[Number(x.dataset.pick)]);
    if(!rows.length){msg.textContent='Alege cel puțin o firmă.';return}
    if(!window.confirm('Confirm '+rows.length+' fișe '+scope.code+' pentru '+scope.report_period+', cu termen '+scope.due_date+'. Am verificat fiecare firmă.'))return;
    root.inert=true;msg.textContent='Se creează fișele…';
    try{
     const items=rows.map(({profile,revision,cui,client_id})=>({profile,revision,cui,client:client_id}));
     const {created}=await api('/declaration-profiles/portfolio',{method:'POST',body:JSON.stringify({...draft,code:scope.code,items,confirm:true})});
     if(!live(n))return;
     picks.forEach((pick,i)=>{
      const done=created.includes(rows[i].profile);
      box.querySelector('[data-result="'+pick.dataset.pick+'"]').textContent=done?'Creată':'Necreată · repetă previzualizarea';
      pick.checked=false;pick.disabled=true;
     });
     msg.textContent=created.length+' din '+rows.length+' fișe create. Fișele existente și profilurile modificate sunt excluse.';
    }catch(e){if(live(n))msg.textContent=e.message+' Repetă previzualizarea înainte de a relua.';
    }finally{root.inert=false}
   });
  }catch(e){if(live(n))msg.textContent=e.message}
 }
}
