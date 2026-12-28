import {FINANCE_CURRENCIES,normalizeForecast,normalizeInstallments} from './finance-plans.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number.isSafeInteger(n)?(n<0?'-':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0'):'—';
const btn=(a,t)=>'<button type="button" class="btn secondary small" data-fp="'+esc(a)+'">'+esc(t)+'</button>';
const input=(n,t,v='',type='text',attrs='')=>'<div class="field"><label>'+esc(t)+'<input name="'+esc(n)+'" value="'+esc(v)+'" type="'+type+'" '+attrs+'></label></div>';
const select=(n,t,opts,v='')=>'<div class="field"><label>'+esc(t)+'<select name="'+esc(n)+'">'+opts.map(([k,l])=>'<option value="'+esc(k)+'" '+(String(k)===String(v)?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label></div>';
const panel=(title,inside)=>'<section class="panel finance-plan-panel"><div class="panelhead"><h2>'+esc(title)+'</h2></div><div class="section">'+inside+'</div></section>';
const blank=(install,today)=>install?{date:today,amount:''}:{date:today,amount:'',direction:'inflow',description:''};
const invoiceLabel=i=>[i.number||i.name,i.direction==='incoming'?'De încasat':'De plătit',fmt(i.amount_cents)+' '+i.currency].join(' · ');
const draft=(install,r,today)=>!r?(install?{document_id:'',tracking_revision:null,lines:[blank(true,today),blank(true,today)]}:{title:'',currency:'RON',opening_date:today,end_date:today,opening_balance:'0',assumptions:'',lines:[]}):install?{document_id:r.document_id,tracking_revision:r.tracking_revision,lines:r.lines.map(l=>({date:l.date,amount:fmt(l.amount)}))}:{title:r.title,currency:r.currency,opening_date:r.opening_date,end_date:r.end_date,opening_balance:fmt(r.opening_balance),assumptions:r.assumptions,lines:[...r.lines].sort((a,b)=>a.ordinal-b.ordinal).map(l=>({date:l.date,amount:fmt(l.amount),direction:l.direction,description:l.description}))};
function describe(install,d,r=null){
 const money=n=>esc(fmt(n)+' '+d.currency);
 if(install){
  const stale=r?.source_stale,cur=r?.current;
  return '<h3>'+esc(d.number||d.name)+' · '+(d.direction==='incoming'?'De încasat':'De plătit')+'</h3><p>Valoare urmărită integrală: <b>'+money(d.amount_cents)+'</b> · '+(d.basis==='total'?'total factură':'sumă de plată')+' · Revizie sursă '+esc(d.tracking_revision)+'</p>'+(r?'<p class="notice mini">'+(stale?'Sursa sau urmărirea s-a modificat; tranșele rămân istorice. Revizuiește explicit planul.':'Sursa corespunde reviziei salvate la această încărcare.')+'</p><p class="mini">Plăți manuale nete din registrul de urmărire (toate tranșele): '+(cur?.manual_paid!=null?esc(fmt(cur.manual_paid)+' '+cur.currency):'indisponibile')+'. Nu includ potriviri bancare și nu sunt alocate tranșelor.</p>':'')+d.lines.map(l=>'<div class="task-row"><div class="task-main"><b>'+esc(l.date)+'</b> · '+money(l.amount)+'</div></div>').join('');
 }
 return '<h3>'+esc(d.title)+' · '+esc(d.currency)+'</h3><p>'+esc(d.opening_date)+' – '+esc(d.end_date)+'</p><p class="mini">Ipoteze: '+esc(d.assumptions)+'</p><div class="monthly-stats"><div><b>'+money(d.opening_balance)+'</b><span>Sold inițial declarat</span></div><div><b>'+money(d.closing_balance)+'</b><span>Sold final proiectat</span></div></div>'+(!d.lines.length?'<p class="mini">Fără fluxuri planificate în scenariu.</p>':d.lines.map(l=>'<div class="task-row"><div class="task-main"><h3>'+esc(l.date)+' · '+esc(l.description)+'</h3><p>'+ (l.direction==='inflow'?'Intrare planificată +':'Ieșire planificată −')+money(l.amount)+' · Proiecție după linie <b>'+money(l.projected_balance)+'</b></p></div></div>').join(''));
}
export function mountFinancePlans(root,{api,clients,notify,mode}){
 const install=mode==='installments',title=install?'Planuri de tranșe':'Scenarii de flux de numerar';
 const intro=install?'Plan declarat pentru întreaga valoare urmărită a unei facturi aprobate. Nu schimbă scadența din registru, nu repartizează plăți, nu confirmă achitarea și nu transmite nimic.':'Proiecție manuală, într-o singură monedă. Soldul inițial este o ipoteză la începutul perioadei; fluxurile sunt planificate, nu mișcări bancare reale. Fără import, TVA, conversie valutară sau înregistrări.';
 let disposed=false,epoch=0,client='',data=null,editor=null,history=null,loading=false,err='',busy=false;const endpoint='/finance-plans',alive=()=>!disposed&&root.isConnected;
 function render(){
  if(!alive())return;
  let html=panel(title,'<p class="notice">'+esc(intro)+'</p><form data-fp-filter>'+select('client','Firmă',[['','Alege firma'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])],client)+'<button class="btn" '+(loading?'disabled':'')+'>Actualizează</button></form>'+(err?'<p role="alert" class="error">'+esc(err)+'</p>':'')+(loading?'<p role="status">Se încarcă…</p>':''));
  if(data){
   html+=panel('Fișe private',btn('new',install?'Adaugă plan de tranșe':'Adaugă scenariu')+'<p class="mini">Maximum 100 fișe, inclusiv cele anulate, în firma și registrul selectate.</p>'+(!data.records.length?'<p class="muted">Nu există fișe salvate.</p>':data.records.map((r,i)=>'<div class="task-row"><div class="task-main"><span class="pill '+(r.archived_at||r.source_stale?'amber':'')+'">'+(r.archived_at?'Anulată':r.source_stale?'Sursă modificată':'Activă')+'</span>'+describe(install,r.data,r)+'</div><div class="task-controls">'+(r.archived_at?'':btn('edit:'+i,'Corectează')+btn('archive:'+i,'Anulează'))+btn('history:'+i,'Istoric')+'</div></div>').join('')));
   if(editor){
    const d=editor.draft;
    let fields='';
    if(!editor.archive){
     if(install){
      const candidates=data.invoices.filter(i=>i.eligible&&(!editor.record||i.document_id===editor.record.data.document_id)&&!data.records.some(r=>r.id!==editor.record?.id&&!r.archived_at&&r.data.document_id===i.document_id));
      const opts=[['','Alege factura urmărită curentă'],...candidates.map(i=>[i.document_id,invoiceLabel(i)])];
      const selected=candidates.find(i=>i.document_id===d.document_id);
      if(d.document_id&&!selected)opts.push([d.document_id,'Sursă indisponibilă sau modificată']);
      fields=select('document_id','Factură urmărită',opts,d.document_id)+(selected?'<p class="notice mini">Valoare integrală: '+esc(fmt(selected.amount_cents)+' '+selected.currency)+' · Revizie urmărire '+esc(selected.tracking_revision)+'. Tranșele nu sunt un sold rămas.</p>':'<p class="mini">Numai facturi aprobate cu urmărire curentă și fără un plan activ duplicat.</p>')+(data.invoices_truncated?'<p class="notice mini">Sunt încărcate cel mult 200 facturi urmărite, inclusiv sursele planurilor; lista nu este exhaustivă.</p>':'')+d.lines.map((l,i)=>'<div class="line-row">'+input('line_date','Data tranșei '+(i+1),l.date,'date','required')+input('line_amount','Sumă tranșă',l.amount,'text','inputmode="decimal" required')+btn('remove:'+i,'Elimină')+'</div>').join('')+btn('add','Adaugă tranșă')+btn('preview','Verifică suma');
     }else fields=input('title','Denumire scenariu',d.title,'text','maxlength="120" required')+select('currency','Monedă',FINANCE_CURRENCIES.map(c=>[c,c]),d.currency)+input('opening_date','Început perioadă',d.opening_date,'date','required')+input('end_date','Sfârșit perioadă (max. 180 zile inclusiv)',d.end_date,'date','required')+input('opening_balance','Sold inițial declarat (poate fi negativ)',d.opening_balance,'text','inputmode="decimal" required')+input('assumptions','Ipoteze declarate',d.assumptions,'text','maxlength="500" required')+'<p class="mini">Fluxurile din aceeași zi urmează ordinea liniilor. Max. 60 fluxuri.</p>'+d.lines.map((l,i)=>'<div class="line-row">'+input('line_date','Data fluxului',l.date,'date','required')+select('line_direction','Sens',[['inflow','Intrare'],['outflow','Ieșire']],l.direction)+input('line_amount','Sumă pozitivă',l.amount,'text','inputmode="decimal" required')+input('line_description','Descriere',l.description,'text','maxlength="180" required')+btn('remove:'+i,'Elimină')+'</div>').join('')+btn('add','Adaugă flux')+btn('preview','Calculează proiecția');
    }
    html+=panel(editor.archive?'Anulează fișa':editor.record?'Corectează fișa':'Fișă nouă','<form data-fp-editor class="section">'+fields+(editor.record?input('reason','Motiv',editor.reason||'','text','maxlength="180" required'):'')+'<label class="flex mini"><input type="checkbox" name="confirm" required> Confirm '+(editor.archive?'anularea':'salvarea')+' exclusiv a fișei private, fără plăți sau înregistrări contabile.</label><p class="error" role="alert">'+esc(editor.error||'')+'</p><div class="flex"><button class="btn" '+(busy?'disabled':'')+'>Salvează</button>'+btn('close','Renunță')+'</div></form>'+(editor.preview?describe(install,editor.preview):''));
   }
   if(history)html+=panel('Istoric fișă',btn('close-history','Închide')+history.map(v=>'<div class="task-row"><div class="task-main"><span class="pill">Versiune '+v.version_no+(v.snapshot.archived_at?' · Anulată':'')+'</span><p class="mini">'+esc(v.changed_at)+' · '+esc(v.reason)+'</p>'+describe(install,v.snapshot.data)+'</div></div>').join(''));
  }
  root.innerHTML=html;
 }
 async function load(){const key=++epoch;loading=true;err='';data=null;editor=null;history=null;render();try{if(client){const out=await api(endpoint+'?'+new URLSearchParams({client,mode}));if(alive()&&key===epoch)data=out}}catch(e){if(alive()&&key===epoch)err=e.message||'Registru indisponibil.'}finally{if(alive()&&key===epoch){loading=false;render()}}}
 function read(){const f=root.querySelector('[data-fp-editor]');if(!f||!editor)return;const values=new FormData(f);editor.reason=values.get('reason')||'';if(editor.archive)return;
  const d=editor.draft;
  for(const key of Object.keys(d))if(key!=='lines'&&key!=='tracking_revision')d[key]=values.get(key)||'';
  if(install)d.tracking_revision=data.invoices.find(i=>i.eligible&&i.document_id===d.document_id)?.tracking_revision??null;
  d.lines=values.getAll('line_date').map((date,i)=>({date,amount:values.getAll('line_amount')[i],...(!install?{direction:values.getAll('line_direction')[i],description:values.getAll('line_description')[i]}:{})}));
 }
 function open(record=null,archive=false){editor={record,archive,draft:draft(install,record?.data,data.today),reason:''};history=null;render();root.querySelector('[data-fp-editor]')?.scrollIntoView({block:'nearest'});}
 const click=async e=>{const button=e.target.closest('[data-fp]');if(!button||busy||!data)return;const [a,i]=button.dataset.fp.split(':');if(a==='new')open();else if(a==='edit'||a==='archive')open(data.records[Number(i)],a==='archive');else if(a==='close'){editor=null;render()}else if(a==='close-history'){history=null;render()}else if(a==='history'){
  const key=epoch;try{const out=await api(endpoint+'/'+data.records[Number(i)].id+'/history');if(alive()&&key===epoch){history=out.versions;render();}}catch(e){notify?.(e.message||'Istoric indisponibil.')}
 }else if(editor){read();editor.preview=null;editor.error='';if(a==='add'&&editor.draft.lines.length<(install?12:60))editor.draft.lines.push(blank(install,install?data.today:editor.draft.opening_date));if(a==='remove'&&editor.draft.lines.length>(install?2:0))editor.draft.lines.splice(Number(i),1);if(a==='preview')try{editor.preview=install?normalizeInstallments(editor.draft,data.invoices.find(i=>i.document_id===editor.draft.document_id)):normalizeForecast(editor.draft)}catch(e){editor.error=e.message}render()}};
 const change=e=>{if(install&&e.target.name==='document_id'&&editor&&!busy){read();editor.preview=null;render()}};
 const submit=async e=>{if(e.target.matches('[data-fp-filter]')){e.preventDefault();if(busy)return;client=new FormData(e.target).get('client');await load();return}
  if(!e.target.matches('[data-fp-editor]')||!editor)return;e.preventDefault();if(busy)return;read();if(!new FormData(e.target).get('confirm'))return;
  const key=epoch,r=editor.record,archive=editor.archive,body=r?{revision:r.revision,reason:editor.reason,confirm:true,...(!archive?{data:editor.draft}:{})}:{client,mode,data:editor.draft,confirm:true};busy=true;editor.error='';render();
  try{await api(endpoint+(r?'/'+r.id+(archive?'/archive':''):''),{method:r&&!archive?'PATCH':'POST',body:JSON.stringify(body)});if(alive()&&key===epoch){notify?.('Fișă privată salvată.');await load()}}catch(e){if(alive()&&key===epoch&&editor){editor.error=e.message||'Salvare indisponibilă.';render()}}finally{busy=false;if(alive()&&key===epoch)render()}
 };
 root.addEventListener('click',click);root.addEventListener('submit',submit);root.addEventListener('change',change);render();return()=>{disposed=true;epoch++;root.removeEventListener('click',click);root.removeEventListener('submit',submit);root.removeEventListener('change',change)};
}
