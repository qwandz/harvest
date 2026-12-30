const labels={all:'Toate',correction:'Respinse',late:'Restante',today:'Scadente azi',waiting:'Fără recipisă',review:'De verificat',undated:'Fără termen'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const issue=x=>x.state==='rejected'?'Necesită corectură':x.state==='submitted'?(x.kind==='filing'?'Așteaptă recipisa':'Primit de verificat'):
 x.priority===1?'Termen depășit':x.priority===2?'Termen azi':!x.due?'Lipsește termenul':x.state==='prepared'?'Depunere de confirmat':'În lucru';
export function boardHTML(r){
 const pages=Math.max(1,Math.ceil(r.counts[r.filter]/r.size));
 const chips=Object.entries(labels).map(([key,title])=>'<button type="button" class="btn small '+(r.filter===key?'':'secondary')+'" aria-pressed="'+(r.filter===key)+'" data-group="'+key+'">'+title+' · '+r.counts[key]+'</button>').join('');
 const rows=r.rows.map((x,i)=>{
  const owner=x.responsible?(x.assignment==='firm'?'Firmă · ':x.assignment==='cover'?'Înlocuitor · ':'')+x.responsible:x.assignment?'Acces de reverificat':'Neatribuit';
  const action=x.kind==='filing'?(x.state==='submitted'?'Verifică recipisa':x.state==='rejected'?'Corectează':'Deschide fișa'):x.kind==='task'?'Vezi sarcina':'Vezi plata';
  return '<article class="task-row"><div class="task-main"><span class="pill '+(x.priority<3?'amber':'')+'">'+esc(issue(x))+'</span><h3>'+esc(x.name)+' · '+esc(x.title)+'</h3><p class="mini">'+esc('CUI '+x.cui+' · '+x.period+' · '+owner)+'</p></div><div class="task-controls"><strong>'+esc(x.due||'—')+'</strong><button class="btn secondary small" type="button" data-work="'+i+'">'+action+'</button></div></article>';
 }).join('');
 return '<div class="flex">'+chips+'</div><div class="task-list">'+(rows||'<p class="mini">Nicio lucrare pe această pagină.</p>')+'</div><div class="flex"><button class="btn secondary small" data-step="-1" '+(!r.page?'disabled':'')+'>Înapoi</button><span>Pagina '+(r.page+1)+' din '+pages+'</span><button class="btn secondary small" data-step="1" '+(r.page+1>=pages?'disabled':'')+'>Înainte</button></div><p role="alert" class="error"></p>';
}
export function mountToday(root,api,open,resume){
 if(!root)return;root.hidden=false;
 const box=root.querySelector('[data-board]'),title=root.querySelector('summary');
 let revision=0;
 async function load(filter='all',page=0){
  const n=++revision;
  box.setAttribute('aria-busy','true');
  try{
   const r=await api('/daily-alerts?mode=board&'+new URLSearchParams({filter,page}));
   if(!root.isConnected||revision!==n)return;
   if(!r.rows.length&&page>0)return load(filter,Math.max(0,Math.ceil(r.counts[filter]/r.size)-1));
   title.textContent='Astăzi · '+r.today+' · '+r.counts.correction+' respinse · '+r.counts.late+' restante · '+r.counts.today+' scadente azi';
   box.innerHTML=boardHTML(r);
   if(resume){
    const last=resume;resume=null;root.open=true;
    const i=r.rows.findIndex(x=>x.id===last.id&&x.kind===last.kind);
    const target=i<0?title:box.querySelector('[data-work="'+i+'"]');
    requestAnimationFrame(()=>{
     if(!target?.isConnected)return;
     target.focus({preventScroll:true});
     window.scrollBy(0,target.getBoundingClientRect().top-last.top);
    });
   }
   for(const b of box.querySelectorAll('[data-group]'))b.onclick=()=>load(b.dataset.group);
   for(const b of box.querySelectorAll('[data-step]'))b.onclick=()=>{root.scrollIntoView({block:'start'});load(filter,page+Number(b.dataset.step))};
   for(const b of box.querySelectorAll('[data-work]'))b.onclick=async()=>{
    if(n!==revision)return;
    b.disabled=true;
    const item=r.rows[Number(b.dataset.work)];
    try{await open(item,{filter,page,id:item.id,kind:item.kind,top:b.getBoundingClientRect().top})}
    catch(e){if(n===revision&&root.isConnected)box.querySelector('[role=alert]').textContent=e.message}
    finally{b.disabled=false}
   };
  }catch(e){
   if(!root.isConnected||revision!==n)return;
   title.textContent='Astăzi · lista nu s-a încărcat';
   const retry=document.createElement('button');retry.className='btn secondary';retry.textContent='Reîncearcă';retry.onclick=()=>load(filter,page);box.replaceChildren(retry);
  }finally{if(n===revision)box.removeAttribute('aria-busy')}
 }
 void load(resume?.filter,resume?.page);
}
