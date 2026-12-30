export function monthFilters(s,esc){
 const mode=s.dateMode||'work';
 return '<label class="field">Afișează<select id="document-location"><option value="active">Acte active</option><option value="archived" '+(s.archivedSearch?'selected':'')+'>Doar arhivate</option></select></label><label class="field">Perioadă<select id="date-mode">'+[['work','Luna dosarului'],['date','Data documentului'],['received','Primit la (UTC)']].map(([k,t])=>'<option value="'+k+'" '+(mode===k?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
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
 s.visibleDocuments=[];s.archivedRows=[];totals(null);panel.replaceChildren();box.replaceChildren();count.textContent='Se încarcă…';
 timer=setTimeout(async()=>{
  if(!alive())return;
  try{
   const q=new URLSearchParams({archive:s.archivedSearch?"archived":"active",client:s.client,kind:s.typeFilter,status:s.filter,period:s.monthFilter,mode:s.dateMode||'work',q:s.query,...after});
   const r=await api('/document-index?'+q);
   if(!alive())return;
   const n=r.stats[s.filter||'total']??0,docs=r.documents;
   if(!Number.isSafeInteger(r.stats.total)||!Number.isSafeInteger(n)||!Array.isArray(docs))throw Error();
   if(docs.length!==Math.min(40,Math.max(0,n-history.length*40))||Boolean(r.next)!==(n>(history.length+1)*40)||(!docs.length&&history.length)){
    count.textContent='Lista este incompletă. Reîncarcă de la prima pagină.';
    action('Reîncearcă',()=>loadIndex(options));return;
   }
   s.visibleDocuments=s.archivedSearch?[]:docs;s.archivedRows=s.archivedSearch?docs:[];totals(r.stats);count.textContent=n+' documente · pagina '+(history.length+1);
   if(s.archivedSearch&&docs.length){
    for(const row of docs){
     const article=document.createElement('article'),name=document.createElement('strong'),info=document.createElement('p');
     article.className='task-row';name.textContent=row.name;
     info.textContent=row.client_name+' · '+(row.work_period||'De încadrat')+' · '+(row.state==='archived'?'Arhivat':'Ștergere în curs');
     article.append(name,info);
     if(row.state==='archived'){
      const original=document.createElement('a'),restore=document.createElement('button');
      original.href='/api/document-lifecycle/'+encodeURIComponent(row.id)+'/file';original.className='linktext';original.textContent='Original';
      restore.type='button';restore.className='btn secondary small';restore.dataset.act='restore-index:'+row.id;restore.textContent='Restaurează';
      article.append(original,restore);
     }
     box.append(article);
    }
   }else if(docs.length)box.innerHTML=table(docs);
   else box.textContent=(s.archivedSearch||s.query||s.filter||s.typeFilter||s.client||s.monthFilter)?'Niciun rezultat. Ajustează filtrele.':'Nu ai acte în dosar.';
   if(history.length)action('Înapoi',()=>loadIndex(options,history.at(-1),history.slice(0,-1)));
   if(r.next)action('Pagina următoare',()=>loadIndex(options,r.next,[...history,after]));
   panel.closest('details').hidden=!!s.archivedSearch;
   if(!s.archivedSearch)panel.innerHTML=evidence(docs,{loadedCount:n});
   if(['approved','exported'].includes(s.filter))panel.closest('details').open=true;
  }catch{
   if(!alive())return;
   totals(null);count.textContent='Nu am putut încărca documentele.';box.replaceChildren();
   action('Reîncearcă',()=>loadIndex(options,after,history));
  }
 },delay);
}
