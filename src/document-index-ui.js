export function monthFilters(s,esc){
 const mode=s.dateMode||'work';
 return '<label class="field">Perioadă<select id="date-mode">'+[['work','Luna dosarului'],['date','Data documentului'],['received','Primit la (UTC)']].map(([k,t])=>'<option value="'+k+'" '+(mode===k?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
 '<label class="field">Lună<input type="month" id="month-filter" value="'+esc(s.monthFilter==='unknown'?'':s.monthFilter)+'"></label>'+
 '<label><input type="checkbox" id="missing-period" '+(s.monthFilter==='unknown'?'checked':'')+'> De încadrat</label>';
}
let revision=0,timer;
export function loadIndex({s,api,table,evidence},after=null,history=[],delay=0){
 const box=document.querySelector('#doc-table');if(!box)return;
 const count=document.querySelector('#doc-count'),panel=document.querySelector('#approved-doc-evidence');
 const current=++revision,alive=()=>current===revision&&box.isConnected;
 clearTimeout(timer);
 const chips=Array.from(document.querySelectorAll('[data-act^="docfilter:"]'));
 function totals(stats){
  for(const b of chips){
   const key=b.dataset.act.slice(10),active=key===s.filter;
   b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
   const span=b.querySelector('span');if(span)span.textContent=stats?String(stats[key||'total']??0):'—';
  }
 }
 function action(label,fn){
  const btn=document.createElement('button');btn.type='button';btn.className='btn secondary small';btn.textContent=label;btn.onclick=fn;box.append(btn);
 }
 const options={s,api,table,evidence};
 s.visibleDocuments=[];totals(null);panel.replaceChildren();box.replaceChildren();count.textContent='Se încarcă…';
 timer=setTimeout(async()=>{
  if(!alive())return;
  try{
   const q=new URLSearchParams({client:s.client,kind:s.typeFilter,status:s.filter,period:s.monthFilter,mode:s.dateMode||'work',q:s.query,...after});
   const r=await api('/document-index?'+q);
   if(!alive())return;
   const n=r.stats[s.filter||'total']||0,docs=r.documents;
   s.visibleDocuments=docs;totals(r.stats);count.textContent=n+' documente · pagina '+(history.length+1);
   if(docs.length)box.innerHTML=table(docs);
   else box.textContent=(s.query||s.filter||s.typeFilter||s.client||s.monthFilter)?'Niciun rezultat. Ajustează filtrele.':'Nu ai acte în dosar.';
   if(history.length)action('Înapoi',()=>loadIndex(options,history.at(-1),history.slice(0,-1)));
   if(r.next)action('Pagina următoare',()=>loadIndex(options,r.next,[...history,after]));
   panel.innerHTML=evidence(docs,{loadedCount:n});
   if(['approved','exported'].includes(s.filter))panel.closest('details').open=true;
  }catch{
   if(!alive())return;
   totals(null);count.textContent='Nu am putut încărca documentele.';box.replaceChildren();
   action('Reîncearcă',()=>loadIndex(options,after,history));
  }
 },delay);
}
