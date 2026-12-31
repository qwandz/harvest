import {presentCommerceWorkflow} from './commerce-workflow-ui.js';
import {privateCsvCell as cell} from './reviewed-invoice-csv.js';
// Physical stock count working sheets; never create inventory movements.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={draft:'În lucru',reviewed:'Verificată',cancelled:'Anulată'};
const quantity=n=>n===null||n===undefined?'':(n<0?'-':'')+Math.floor(Math.abs(n)/1000)+','+String(Math.abs(n)%1000).padStart(3,'0');
const option=(k,v,s)=>'<option value="'+esc(k)+'"'+(k===s?' selected':'')+'>'+esc(v)+'</option>';
const btn=(act,label)=>'<button type="button" class="btn secondary small" data-count="'+esc(act)+'">'+esc(label)+'</button>';
const panel=(title,description,body)=>'<section class="panel"><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(description)+'</p></div></header><div class="section">'+body+'</div></section>';
const confirm=label=>'<label class="mini flex"><input name="confirm" type="checkbox" required> '+esc(label)+'</label>';
const reason='<label class="field">Motiv / explicație<input required name="reason" maxlength="180"></label>';
const error='<p class="error" role="alert" data-count-error></p>';

export function stockCountCSV(item){
 const rows=[['Fișă privată de numărare; fără efect contabil sau mișcări de stoc',item.client_name,item.location_name,labels[item.state],item.created_at],['Cod','Produs','UM','Scriptic (miimi)','Faptic (miimi)','Diferență (miimi)'],...item.lines.map(l=>[l.sku,l.name,l.unit,l.expected_milli,l.actual_milli,l.difference_milli])];
 return '\uFEFF'+rows.map(r=>r.map(cell).join(';')).join('\r\n');
}
function download(item){const u=URL.createObjectURL(new Blob([stockCountCSV(item)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='Harvest-numarare-stoc.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function table(item,editable){
 return '<p class="mini">Pe ecrane înguste, derulează tabelul orizontal pentru cantitatea faptică și diferență.</p><div style="overflow-x:auto" tabindex="0" role="region" aria-label="Cantități și diferențe de inventar"><table class="table"><thead><tr><th>Cod / produs / UM</th><th>Scriptic la deschidere</th><th>Faptic</th><th>Diferență faptic − scriptic</th></tr></thead><tbody>'+item.lines.map(l=>'<tr><td>'+esc(l.sku)+' · '+esc(l.name)+' · '+esc(l.unit)+'</td><td>'+esc(quantity(l.expected_milli))+'</td><td>'+(editable?'<input aria-label="Cantitate faptică '+esc(l.sku)+'" name="quantity:'+esc(l.product_id)+'" type="text" inputmode="decimal" maxlength="13" placeholder="Necompletat" value="'+esc(quantity(l.actual_milli))+'">':esc(quantity(l.actual_milli)||'Necompletat'))+'</td><td>'+esc(quantity(l.difference_milli)||'—')+'</td></tr>').join('')+'</tbody></table></div>';
}
function render(clients,st){
 const {filters:f,listing:l,stock,detail:d,history:h,loading,err}=st;
 let html='<div class="intel-header"><span class="eyebrow">STOCURI · NUMĂRARE FIZICĂ</span><h2>Fișe de numărare a stocului</h2><p>Compară cantitatea scriptică din registrul intern cu numărătoarea fizică, pe gestiune și produse selectate.</p></div>'+panel('Firmă și stare','Fișele sunt interne, distincte de inventarierea oficială. Stocul se schimbă numai când aprobi diferențele. Nu se generează note contabile.','<form id="count-filter"><div class="work-toolbar"><label class="field">Firmă<select name="client" required>'+option('','Alege firma',f.client)+clients.map(c=>option(c.id,c.name+' · '+c.cui,f.client)).join('')+'</select></label><label class="field">Stare<select name="state">'+option('','Toate',f.state)+Object.entries(labels).map(([k,v])=>option(k,v,f.state)).join('')+'</select></label></div><button class="btn">Afișează fișele</button></form>');
 if(loading)return html+'<p class="panel section muted" role="status">Se încarcă fișele…</p>';
 if(err)return html+'<p class="panel section error" role="alert">'+esc(err)+'</p>';
 if(!l)return html;
 const list=l.sessions.map(s=>'<div class="task-row"><div class="task-main"><span class="pill">'+esc(labels[s.state])+'</span><h3>'+esc(s.location_name)+'</h3><p class="mini">'+esc(s.created_at)+' · '+s.counted+' / '+s.line_count+' produse numărate</p></div>'+btn('open:'+s.id,'Deschide')+'</div>').join('');
 html+=panel('Fișe de lucru','Alege o fișă pentru cantități, diferențe și istoric.',(stock?.items.length&&stock?.locations.length?'<div class="section">'+btn('create-open',st.createOpen?'Închide fișa nouă':'Fișă nouă de numărare')+'</div>':'')+(list||'<p class="empty">Nu există fișe pentru selecție.</p>'));
 html+='<div class="flex">'+(f.page>0?btn('prev','Pagina anterioară'):'')+(l.next!==null?btn('next','Pagina următoare'):'')+'</div>';
 if(stock?.items.length&&stock?.locations.length&&st.createOpen){
  html+=panel('Fișă nouă','Cantitățile scriptice sunt fixate de server la momentul salvării, nu se schimbă când registrul este modificat.','<form id="count-create"><label class="field">Gestiune<select name="location_id" required>'+option('','Alege gestiunea','')+stock.locations.map(v=>option(v.id,v.name,'')).join('')+'</select></label><p class="mini">Selectează produsele existente pentru această sesiune (maximum 100).</p><div class="flex">'+btn('select-all','Selectează toate')+' '+btn('clear-all','Deselectează toate')+'</div><div style="max-height:280px;overflow-y:auto">'+stock.items.map(x=>'<label class="flex mini"><input type="checkbox" name="product_id" value="'+esc(x.id)+'"> '+esc(x.sku)+' · '+esc(x.name)+' ('+esc(x.unit)+')</label>').join('')+'</div>'+confirm('Confirm crearea fișei private de lucru.')+error+'<div class="flex"><button class="btn">Creează fișa</button>'+btn('create-cancel','Renunță')+'</div></form>');
 }else if(!stock?.items.length||!stock?.locations.length)html+=panel('Fișă nouă','Adaugă mai întâi produse și gestiuni în registrul intern de stoc.','<p class="empty">Lipsesc produsele sau gestiunile.</p><button class="btn secondary" type="button" data-act="nav:stock-work">Deschide gestiunea stocurilor</button>');
 if(!d)return html;
 const warning=d.posted?'<p class="notice">Diferențele au fost înregistrate în stoc: '+d.posted+'.</p>':d.stock_changed?'<p class="notice">Registrul de mișcări s-a schimbat de la deschiderea fișei. Scripticul rămâne fotografia inițială; verifică diferențele și mișcările ulterioare separat.</p>':'';
 html+=panel('Fișă · '+d.location_name,labels[d.state]+' · '+d.created_at,warning+'<p class="mini">Cantitatea 0 este un rezultat numărat; un câmp gol înseamnă necompletat. Nu se amestecă unități diferite.</p>'+
 (d.state==='draft'?'<form id="count-edit">'+table(d,true)+reason+confirm('Confirm cantitățile declarate în această fișă.')+error+'<button class="btn">Salvează numărătoarea</button></form>':table(d,false))+
 '<div class="flex">'+btn('csv','Descarcă fișa CSV')+' '+btn('history','Istoric')+'</div>'+
 (d.state==='draft'?'<form id="count-final" class="section"><p class="notice">Salvează numărătoarea înainte de verificare. Verificarea sau anularea închide fișa; diferențele le aprobi separat.</p>'+reason+confirm('Confirm închiderea fișei fără efect asupra stocului.')+error+'<div class="flex"><button name="operation" value="review" class="btn" '+(d.lines.some(x=>x.actual_milli===null)?'disabled':'')+'>Marchează verificată</button><button name="operation" value="cancel" class="btn secondary">Anulează fișa</button></div></form>':''));
 const open=d.lines.filter(x=>x.difference_milli).length;if(d.state==='reviewed'&&open&&!d.posted&&!d.stock_changed)html+=panel('Actualizează stocul','Lipsurile și plusurile din fișă devin mișcări de stoc, toate odată.','<div class="section">'+confirm('Aprob înregistrarea celor '+open+' diferențe în stoc.').replace('<input','<input id="count-approve"')+error+btn('post','Înregistrează diferențele')+'</div>');
 if(h)html+=panel('Istoric privat','Versiuni ale numărătorii; fotografia scriptică rămâne aceeași.',h.versions.map(v=>'<details><summary>'+esc('Versiunea '+v.version_no+' · '+labels[v.state]+' · '+v.changed_at)+'</summary><p class="mini">'+esc(v.reason||'Deschidere')+'</p>'+table({...d,lines:d.lines.map(x=>{const a=Object.hasOwn(v.actual,x.product_id)?v.actual[x.product_id]:null;return {...x,actual_milli:a,difference_milli:a===null?null:a-x.expected_milli}})},false)+'</details>').join(''));
 return html;
}
export function mountStockCounts(root,{api,clients,notify}){
 let disposed=false,epoch=0,st={filters:{client:'',state:'',page:0},listing:null,stock:null,detail:null,history:null,createOpen:false,loading:false,err:''};
 const live=()=>!disposed&&root.isConnected,draw=()=>{if(live()){root.innerHTML=render(clients,st);presentCommerceWorkflow(root,'stock-counts',{phase:!st.listing?1:st.detail&&(st.detail.state!=='draft'||st.detail.lines.every(x=>x.actual_milli!==null))?3:2,context:'#count-filter',focus:st.createOpen?['#count-create']:st.detail?['[data-count=csv]']:[],fold:['#count-create','[data-count=create-open]','[data-count^=open]'],primary:!st.listing?'#count-filter button':st.detail?.state==='draft'?(st.detail.lines.every(x=>x.actual_milli!==null)?'#count-final button[value=review]':'#count-edit button.btn'):st.detail?'[data-count=csv]':st.createOpen?'#count-create button:not([type=button])':'[data-count=create-open]'})}},tell=e=>notify?.(e.message||String(e));
 async function load(filters,open=null){
  const token=++epoch;st={...st,filters,listing:null,stock:null,detail:null,history:null,createOpen:false,loading:!!filters.client,err:''};draw();if(!filters.client)return;
  try{
   const [listing,stock,detail]=await Promise.all([api('/stock-counts?'+new URLSearchParams(filters)),api('/stock-work?'+new URLSearchParams({client:filters.client})),open?api('/stock-counts/'+open):null]);
   if(live()&&token===epoch){st={...st,listing,stock,detail:detail?.session??null,loading:false};draw()}
  }catch(e){if(live()&&token===epoch){st={...st,err:e.message,loading:false};draw()}}
 }
 const submit=async e=>{
  const f=e.target;if(!['count-filter','count-create','count-edit','count-final'].includes(f.id))return;e.preventDefault();
  const data=new FormData(f);
  if(f.id==='count-filter'){void load({client:data.get('client'),state:data.get('state'),page:0});return}
  const token=epoch,controls=[...f.elements].map(x=>[x,x.disabled]),err=f.querySelector('[data-count-error]');err.textContent='';
  try{
   if(data.get('confirm')!=='on')throw Error('Confirmă operațiunea.');
   let path='/stock-counts',method='POST',body={confirm:true};
   if(f.id==='count-create'){
    const products=data.getAll('product_id');if(!products.length)throw Error('Selectează cel puțin un produs.');
    Object.assign(body,{client:st.filters.client,location_id:data.get('location_id'),product_ids:products});
   }else{
    const d=st.detail;if(!d)return;
    path+='/'+d.id;Object.assign(body,{revision:d.revision,reason:data.get('reason')});
    if(f.id==='count-edit'){method='PATCH';body.actual=d.lines.map(x=>({product_id:x.product_id,quantity:data.get('quantity:'+x.product_id)||null}))}
    else {const act=e.submitter?.value;if(!['review','cancel'].includes(act))throw Error('Alege verificarea sau anularea.');path+='/'+act;}
   }
   controls.forEach(([x])=>x.disabled=true);const r=await api(path,{method,body:JSON.stringify(body)});
   if(live()&&token===epoch){notify?.('Fișa de numărare a fost salvată.');await load(st.filters,r.session.id)}
  }catch(e){if(live()&&f.isConnected)err.textContent=e.message||'Operațiune nereușită.'}finally{if(f.isConnected)controls.forEach(([x,disabled])=>x.disabled=disabled)}
 };
 const click=async e=>{
  const b=e.target.closest('[data-count]');if(!b||!root.contains(b)||b.disabled)return;const [act,id]=b.dataset.count.split(':');
  if(act==='create-open'||act==='create-cancel'){st.createOpen=act==='create-open'&&!st.createOpen;if(st.createOpen){st.detail=null;st.history=null;}draw();if(st.createOpen)root.querySelector('#count-create select')?.focus();return}
  if(act==='select-all'||act==='clear-all'){root.querySelectorAll('#count-create input[name="product_id"]').forEach(x=>x.checked=act==='select-all');return}
  if(act==='next'||act==='prev'){void load({...st.filters,page:st.filters.page+(act==='next'?1:-1)});return}
  if(act==='csv'&&st.detail){download(st.detail);return}
  if(act==='post'){
   const box=b.closest('.section'),err=box.querySelector('[data-count-error]'),token=epoch;if(!box.querySelector('#count-approve').checked){err.textContent='Bifează aprobarea.';return}
   b.disabled=true;err.textContent='';try{const r=await api('/stock-work/adjust',{method:'POST',body:JSON.stringify({client:st.filters.client,count:st.detail.id,revision:st.detail.revision,confirm:true})});if(live()&&token===epoch){notify?.('Stoc actualizat: '+r.posted+(r.posted===1?' diferență.':' diferențe.'));await load(st.filters,st.detail.id)}}catch(e){if(live()&&err.isConnected)err.textContent=e.message}finally{if(b.isConnected)b.disabled=false}return
  }
  if(act==='open'||act==='history'){
   const token=++epoch;b.disabled=true;try{const r=await api('/stock-counts/'+(act==='open'?id:st.detail.id+'/history'));if(live()&&token===epoch){if(act==='open'){st.detail=r.session;st.history=null;st.createOpen=false}else st.history=r;draw()}}catch(e){if(live())tell(e)}finally{if(b.isConnected)b.disabled=false}
  }
 };
 root.addEventListener('submit',submit);root.addEventListener('click',click);void load(st.filters);return ()=>{disposed=true;epoch++;root.removeEventListener('submit',submit);root.removeEventListener('click',click)};
}
