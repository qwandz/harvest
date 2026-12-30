const labels={all:'Toate',correction:'Respinse',late:'Restante',today:'Scadente azi',waiting:'Fără recipisă',review:'De verificat',undated:'Fără termen'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const issue=x=>x.state==='rejected'?'Necesită corectură':x.state==='submitted'?(x.kind==='filing'?'Așteaptă recipisa':'Primit de verificat'):
 x.priority===1?'Termen depășit':x.priority===2?'Termen azi':!x.due?'Lipsește termenul':x.state==='prepared'?'Depunere de confirmat':x.state==='answered'?'Așteaptă dovada':'În lucru';
export const boardTitle=r=>['Lucrări · '+r.today.split('-').reverse().join('.'),...[['correction','respinsă','respinse'],['late','restantă','restante'],['today','scadentă azi','scadente azi']].filter(([k])=>r.counts[k]).map(([k,one,many])=>r.counts[k]+' '+(r.counts[k]===1?one:many))].join(' · ');
export function boardHTML(r){
 const pages=Math.max(1,Math.ceil(r.counts[r.filter]/r.size));
 if(!r.counts.all)return '<p>Nicio lucrare deschisă. Totul este la zi.</p><p role="alert" class="error"></p>';
 const chips=Object.entries(labels).filter(([key])=>key==='all'||key===r.filter||r.counts[key]).map(([key,title])=>'<button type="button" class="btn small '+(r.filter===key?'':'secondary')+'" aria-pressed="'+(r.filter===key)+'" data-group="'+key+'">'+title+' · '+r.counts[key]+'</button>').join('');
 const rows=r.rows.map((x,i)=>{
  const owner=x.responsible?(x.assignment==='firm'?'Firmă · ':x.assignment==='cover'?'Înlocuitor · ':'')+x.responsible:x.assignment?'Acces de reverificat':'Neatribuit';
  const action=x.kind==='filing'?(x.state==='submitted'?'Verifică recipisa':x.state==='rejected'?'Corectează':'Deschide fișa'):x.kind==='task'?'Vezi sarcina':x.kind==='notice'?'Vezi notificarea':'Vezi plata';
  return '<div role="row" class="hc-line" data-urgency="'+(x.state==='rejected'?'rejected':x.priority<3?'soon':'routine')+'">'+
   '<div role="cell"><button type="button" data-preview="'+i+'" aria-haspopup="dialog">'+esc(x.name)+'<span>'+esc(x.title)+'</span></button></div>'+
   '<div role="cell" class="hc-date">'+esc(x.due?x.due.split('-').reverse().join('.'):'Fără termen')+'</div>'+
   '<div role="cell"><span class="hc-issue">'+esc(issue(x))+'</span></div>'+
   '<div role="cell" class="hc-owner">'+esc(owner)+'</div>'+
   '<div role="cell"><button class="btn secondary small" type="button" data-work="'+i+'">'+action+'</button></div></div>';
 }).join('');
 return '<div class="flex">'+chips+'</div><div class="hc-grid" role="table" aria-label="Lucrări"><div class="hc-line hc-head" role="row"><span role="columnheader">Firmă și lucrare</span><span role="columnheader">Termen</span><span role="columnheader">Stare</span><span role="columnheader">Responsabil</span><span role="columnheader">Acțiune</span></div>'+rows+'</div>'+(rows?'':'<p class="mini">Nicio lucrare pe această pagină.</p>')+'<dialog class="hc-inspect" aria-label="Detaliile lucrării"></dialog>'+(pages<2?'':'<div class="flex"><button class="btn secondary small" data-step="-1" '+(!r.page?'disabled':'')+'>Înapoi</button><span>Pagina '+(r.page+1)+' din '+pages+'</span><button class="btn secondary small" data-step="1" '+(r.page+1>=pages?'disabled':'')+'>Înainte</button></div>')+'<p role="alert" class="error"></p>';
}
export function bindPreview(box,rows){
 const panel=box.querySelector('.hc-inspect');
 for(const trigger of box.querySelectorAll('[data-preview]'))trigger.onclick=()=>{
  const i=Number(trigger.dataset.preview),x=rows[i],line=trigger.closest('.hc-line');
  const go=line.querySelector('[data-work]');
  panel.innerHTML='<button autofocus type="button" class="btn secondary">Închide</button><h2>'+esc(x.name)+'</h2><p>CUI '+esc(x.cui)+'</p><h3>'+esc(x.title)+'</h3><dl>'+
   [['Perioadă',x.period],['Termen',line.querySelector('.hc-date').textContent],['Stare',issue(x)],['Responsabil',line.querySelector('.hc-owner').textContent]]
    .map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl><button type="button" class="btn">'+esc(go.textContent)+'</button>';
  panel.firstElementChild.onclick=()=>panel.close();
  panel.lastElementChild.onclick=()=>{panel.close();go.click()};
  panel.onclose=()=>{if(trigger.isConnected&&!panel.open)trigger.focus({preventScroll:true})};
  panel.showModal();
 };
}
export function mountToday(root,api,open,resume,initial='all'){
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
   title.textContent=boardTitle(r);
   box.innerHTML=boardHTML(r);bindPreview(box,r.rows);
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
 void load(resume?.filter??initial,resume?.page);
}
