import {presentCommerceWorkflow} from './commerce-workflow-ui.js';
// Owner-only private worksheets. No stock, tax or valuation write.
import {EVIDENCE_CURRENCIES,allocateLandedCost,normalizeStockEvidence} from './stock-evidence-work.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=3)=>Number.isSafeInteger(n)?Math.floor(n/10**d)+','+String(n%10**d).padStart(d,'0'):'—';
const btn=(a,t)=>'<button type="button" class="btn secondary small" data-se="'+esc(a)+'">'+esc(t)+'</button>';
const input=(n,t,v='',type='text',attrs='')=>'<div class="field"><label>'+esc(t)+'<input name="'+esc(n)+'" value="'+esc(v)+'" type="'+type+'" '+attrs+'></label></div>';
const select=(n,t,opts,v='')=>'<div class="field"><label>'+esc(t)+'<select name="'+esc(n)+'">'+opts.map(([k,l])=>'<option value="'+esc(k)+'" '+(k===v?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label></div>';
const panel=(title,inside)=>'<section class="panel stock-evidence-panel"><div class="panelhead"><h2>'+esc(title)+'</h2></div><div class="section">'+inside+'</div></section>';
const blankline=()=>({product_id:'',quantity:'',declared_value:''});
const draft=(mode,r,today)=>!r?(mode==='lot'?{product_id:'',location_id:'',lot_code:'',observed_date:today,expiry_date:'',quantity:'',source_reference:'',document_id:''}:{receipt_reference:'',receipt_date:today,currency:'RON',basis:'value',extra_cost:'',document_id:'',lines:[blankline()]}):mode==='lot'?{product_id:r.product_id,location_id:r.location_id,lot_code:r.lot_code,observed_date:r.observed_date,expiry_date:r.expiry_date||'',quantity:fmt(r.quantity),source_reference:r.source_reference,document_id:r.document_id||''}:{receipt_reference:r.receipt_reference,receipt_date:r.receipt_date,currency:r.currency,basis:r.basis,extra_cost:fmt(r.extra_cost,2),document_id:r.document_id||'',lines:r.lines.map(l=>({product_id:l.product_id,quantity:fmt(l.quantity),declared_value:fmt(l.declared_value,2)}))};
function description(mode,d,data,archived=false){
 if(mode==='lot'){
  const p=data.products.find(p=>p.id===d.product_id),live=p?.levels?.find(l=>l.location_id===d.location_id)?.quantity;
  const date=d.expiry_date,expiry=!date?'Dată expirare neprecizată':date<data.today?'Dată consemnată depășită':date===data.today?'Dată consemnată astăzi':'Dată consemnată viitoare';
  return '<h3>'+esc(d.lot_code)+' · '+esc(d.product_name)+' · '+esc(d.sku)+'</h3><p>'+esc(d.location_name)+' · Observat: '+esc(fmt(d.quantity)+' '+d.unit)+' la '+esc(d.observed_date)+'</p><p class="mini">'+esc(expiry+(date?' · '+date:''))+'</p><p class="mini">Sursă declarată: '+esc(d.source_reference)+'</p>'+(archived?'':'<p class="notice mini">Stoc curent al articolului în gestiune, toate loturile: '+esc(data.stock_available&&Number.isSafeInteger(live)?fmt(live)+' '+d.unit:'indisponibil')+'. Nu reprezintă soldul acestui lot.</p>');
 }
 const currency=d.currency,tot=d.lines.reduce((n,l)=>n+l.declared_value,0);
 return '<h3>'+esc(d.receipt_reference)+' · '+esc(d.receipt_date)+'</h3><p>Cost declarat suplimentar: <b>'+esc(fmt(d.extra_cost,2)+' '+currency)+'</b> · Bază: '+(d.basis==='quantity'?'cantitate (aceeași UM)':'valoare declarată')+'</p><p class="mini">Total valori declarate: '+esc(fmt(tot,2)+' '+currency)+' · Total simulat: '+esc(fmt(tot+d.extra_cost,2)+' '+currency)+'</p><div class="stock-evidence-lines">'+d.lines.map(l=>'<div class="task-row"><div class="task-main"><b>'+esc(l.product_name)+' · '+esc(l.sku)+'</b><p class="mini">'+esc(fmt(l.quantity)+' '+l.unit)+' · Valoare declarată '+esc(fmt(l.declared_value,2)+' '+currency)+'</p><p>Cost repartizat <b>'+esc(fmt(l.allocated_cost,2)+' '+currency)+'</b> · Valoare simulată '+esc(fmt(l.simulated_value,2)+' '+currency)+'</p></div></div>').join('')+'</div>';
}
export function mountStockEvidenceWork(root,{api,clients,notify,mode}){
 const lot=mode==='lot',title=lot?'Loturi și expirare':'Transport și taxe pe marfă';
 const intro=lot?'Notezi lotul și data de expirare. Stocul nu se schimbă.':'Împarți transportul sau taxele pe produse. Este o simulare, fără TVA.';
 const endpoint='/stock-evidence-work';let disposed=false,epoch=0,client='',data=null,editor=null,history=null,loading=false,err='',busy=false;
 const alive=()=>!disposed&&root.isConnected;
 function render(){
  if(!alive())return;
  const filter=select('client','Firmă',[['','Alege firma'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])],client);
  let html=panel(title,'<p class="notice">'+esc(intro)+'</p><form data-se-filter>'+filter+'<button class="btn" '+(loading?'disabled':'')+'>Actualizează</button></form>'+ (err?'<p role="alert" class="error">'+esc(err)+'</p>':'')+(loading?'<p role="status">Se încarcă…</p>':''));
  if(data){
   html+=panel('Salvate',btn('new',lot?'Adaugă observație':'Adaugă repartizare')+'<p class="mini">Cel mult 100 pe firmă.</p>'+(!data.records.length?'<p class="muted">Nimic salvat încă.</p>':data.records.map((r,i)=>'<div class="task-row"><div class="task-main"><span class="pill '+(r.archived_at?'amber':'')+'">'+(r.archived_at?'Anulată':'Fișă activă')+'</span>'+description(mode,r.data,data,!!r.archived_at)+(r.data.document_id?'<p class="mini">Original asociat: '+esc(data.documents.find(d=>d.id===r.data.document_id)?.name||r.data.document_id)+'</p>':'')+'</div><div class="task-controls">'+(r.archived_at?'':btn('edit:'+i,'Corectează')+btn('archive:'+i,'Anulează'))+btn('history:'+i,'Istoric')+'</div></div>').join('')));
   if(editor){
    const d=editor.draft,popts=[['','Alege articol'],...data.products.map(p=>[p.id,p.name+' · '+p.sku+' · '+p.unit])],docs=[['','Fără original asociat'],...data.documents.map(x=>[x.id,x.name])];
    if(d.document_id&&!docs.some(x=>x[0]===d.document_id))docs.push([d.document_id,'Original asociat anterior · '+d.document_id]);
    let fields='';
    if(!editor.archive){
     if(lot)fields=select('product_id','Articol',popts,d.product_id)+select('location_id','Gestiune',[['','Alege gestiune'],...data.locations.map(l=>[l.id,l.name])],d.location_id)+input('lot_code','Cod lot observat',d.lot_code,'text','maxlength="80" required')+input('observed_date','Data observației',d.observed_date,'date','required max="'+data.today+'"')+input('expiry_date','Data expirării consemnată (opțional)',d.expiry_date,'date')+input('quantity','Cantitate observată (max. 3 zecimale)',d.quantity,'text','inputmode="decimal" required')+input('source_reference','Referință sursă declarată',d.source_reference,'text','maxlength="180" required');
     else fields=input('receipt_reference','Referință recepție declarată',d.receipt_reference,'text','maxlength="180" required')+input('receipt_date','Data recepției declarate',d.receipt_date,'date','required max="'+data.today+'"')+select('currency','Monedă comună',EVIDENCE_CURRENCIES.map(c=>[c,c]),d.currency)+input('extra_cost','Cost suplimentar declarat, pozitiv',d.extra_cost,'text','inputmode="decimal" required')+select('basis','Bază de repartizare',[['value','Valoare declarată'],['quantity','Cantitate (aceeași UM)']],d.basis)+'<p class="mini">Restul de bani se alocă în ordinea resturilor descrescătoare; la egalitate, ordinea liniilor.</p>'+d.lines.map((l,i)=>'<div class="line-row">'+select('line_product','Articol '+(i+1),popts,l.product_id)+input('line_quantity','Cantitate',l.quantity,'text','inputmode="decimal" required')+input('line_value','Valoare totală declarată a liniei',l.declared_value,'text','inputmode="decimal" required')+btn('remove:'+i,'Elimină linia')+'</div>').join('')+btn('add','Adaugă linie')+btn('preview','Calculează previzualizarea');
     fields+=select('document_id','Original din arhivă (opțional)',docs,d.document_id)+(data.documents_truncated?'<p class="mini">Lista arată ultimele 100 originale din firmă; nu este exhaustivă.</p>':'');
    }
    html+=panel(editor.archive?'Anulează fișa':editor.record?'Corectează fișa':'Inventar nou','<form data-se-editor class="section">'+fields+(editor.record?input('reason','Motiv',editor.reason||'','text','maxlength="180" required'):'')+'<label class="flex mini"><input type="checkbox" name="confirm" required> Confirm '+(editor.archive?'anularea':'salvarea')+' exclusiv a fișei private, fără modificări de stoc sau contabilitate.</label><p class="error" role="alert">'+esc(editor.error||'')+'</p><div class="flex"><button class="btn" '+(busy?'disabled':'')+'>Salvează</button>'+btn('close','Renunță')+'</div></form>'+(editor.preview?description(mode,editor.preview,data):''));
   }
   if(history)html+=panel('Istoric fișă',btn('close-history','Închide')+history.map(v=>'<div class="task-row"><div class="task-main"><span class="pill">Versiune '+v.version_no+(v.snapshot.archived_at?' · Anulată':'')+'</span><p class="mini">'+esc(v.changed_at)+' · '+esc(v.reason)+'</p>'+description(mode,v.snapshot.data,data,true)+'</div></div>').join(''));
  }
  root.innerHTML=html;presentCommerceWorkflow(root,lot?'stock-lots':'stock-landed-cost',{phase:!data?1:history||editor?.archive?3:2,context:'[data-se-filter]',focus:editor?['[data-se-editor]']:history?['[data-se=close-history]']:[],fold:['[data-se=new]'],primary:!data?'[data-se-filter] button':editor?'[data-se-editor] button.btn:not([data-se])':'[data-se=new]'});
 }
 async function load(){const key=++epoch;loading=true;err='';data=null;editor=null;history=null;render();try{if(client){const out=await api(endpoint+'?'+new URLSearchParams({client,mode}));if(alive()&&key===epoch)data=out}}catch(e){if(alive()&&key===epoch)err=e.message||'Registru indisponibil.'}finally{if(alive()&&key===epoch){loading=false;render()}}}
 function read(){const f=root.querySelector('[data-se-editor]');if(!f||!editor)return;const values=new FormData(f);editor.reason=values.get('reason')||'';if(editor.archive)return;
  for(const key of Object.keys(editor.draft))if(key!=='lines')editor.draft[key]=values.get(key)||'';
  if(!lot)editor.draft.lines=values.getAll('line_product').map((product_id,i)=>({product_id,quantity:values.getAll('line_quantity')[i],declared_value:values.getAll('line_value')[i]}));
 }
 function open(record=null,archive=false){editor={record,archive,draft:draft(mode,record?.data,data.today),reason:''};history=null;render();root.querySelector('[data-se-editor]')?.scrollIntoView({block:'nearest'});}
 const click=async e=>{const button=e.target.closest('[data-se]');if(!button||busy||!data)return;const [a,i]=button.dataset.se.split(':');if(a==='new')open();else if(a==='edit'||a==='archive')open(data.records[Number(i)],a==='archive');else if(a==='close'){editor=null;render()}else if(a==='close-history'){history=null;render()}else if(a==='history'){
  const key=epoch;try{const out=await api(endpoint+'/'+data.records[Number(i)].id+'/history');if(alive()&&key===epoch){history=out.versions;render();}}catch(e){notify?.(e.message||'Istoric indisponibil.')}
 }else if(editor){read();editor.preview=null;editor.error='';if(a==='add'&&editor.draft.lines?.length<20)editor.draft.lines.push(blankline());if(a==='remove'&&editor.draft.lines?.length>1)editor.draft.lines.splice(Number(i),1);if(a==='preview')try{editor.preview=normalizeStockEvidence(mode,editor.draft,data.products,data.locations,data.today)}catch(e){editor.error=e.message}render()}};
 const submit=async e=>{if(e.target.matches('[data-se-filter]')){e.preventDefault();if(busy)return;client=new FormData(e.target).get('client');await load();return}
  if(!e.target.matches('[data-se-editor]')||!editor)return;e.preventDefault();if(busy)return;read();
  if(!new FormData(e.target).get('confirm'))return;
  const key=epoch,r=editor.record,archive=editor.archive,body=r?{revision:r.revision,reason:editor.reason,confirm:true,...(!archive?{data:editor.draft}:{})}:{client,mode,data:editor.draft,confirm:true};busy=true;editor.error='';render();
  try{await api(endpoint+(r?'/'+r.id+(archive?'/archive':''):''),{method:r&&!archive?'PATCH':'POST',body:JSON.stringify(body)});if(alive()&&key===epoch){notify?.('Fișă privată salvată.');await load()}}catch(e){if(alive()&&key===epoch&&editor){editor.error=e.message||'Salvare indisponibilă.';render()}}finally{busy=false;if(alive()&&key===epoch)render()}
 };
 root.addEventListener('click',click);root.addEventListener('submit',submit);render();return()=>{disposed=true;epoch++;root.removeEventListener('click',click);root.removeEventListener('submit',submit)};
}
