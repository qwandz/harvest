import {presentCommerceWorkflow} from './commerce-workflow-ui.js';
import {replenishmentQty as qty,replenishmentCSV} from './stock-replenishment.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const e=esc;
const btn=(action,label,disabled=false)=>'<button type="button" class="btn secondary" data-replenish="'+action+'" '+(disabled?'disabled':'')+'>'+e(label)+'</button>';
export function stockReplenishmentHTML(clients,client,data,busy,error){
 const d=data?.draft,stale=data?.draft_stale,saved=new Map((!stale&&d?.lines||[]).map(x=>[x.product_id,x]));
 const select='<div class="field"><label for="replenish-client">Firmă</label><select id="replenish-client" '+(busy?'disabled':'')+'><option value="">Alege firma</option>'+clients.map(c=>'<option value="'+e(c.id)+'" '+(c.id===client?'selected':'')+'>'+e(c.name+' · '+(c.cui||''))+'</option>').join('')+'</select></div>';
 const head='<section class="panel"><header class="panelhead"><div><h2>Aprovizionare · plan intern</h2><p class="muted">Deficit exact = maxim(0, minim − stoc actual), cumulat pe gestiuni pentru fiecare produs. La egalitate nu există deficit.</p></div></header><div class="section">'+select+'<p class="notice">Ciornă privată de verificare. Nu emite comenzi, nu trimite mesaje, nu modifică stocul și nu estimează prețuri sau necesarul fiscal. Furnizorul este doar text declarat manual.</p>'+btn('refresh','Actualizează',!client||busy)+(busy?'<p role="status">Se actualizează…</p>':'')+(error?'<p class="error" role="alert">'+e(error)+'</p>':'')+'</div></section>';
 if(!data)return head;
 const old=d?'<p class="mini">Ultimul plan salvat: '+e(d.state==='reviewed'?'Verificat intern':'Ciornă')+' · '+e(d.updated_at)+' · '+d.lines.length+' articole.</p>':'<p class="mini">Nu este salvat încă niciun plan.</p>';
 const historic=stale?'<div class="notice">Stocul s-a modificat după salvare. Selecția anterioară nu se preia automat. Revizuiește și selectează din nou. Plan anterior (orientativ): '+d.lines.map(x=>e(x.sku+' · '+qty(x.planned)+' '+x.unit)).join('; ')+'</div>':'';
 const items=data.items.map((r,i)=>{
  const row=saved.get(r.product_id);
  return '<div class="task-row" data-replenish-row="'+i+'"><div class="task-main"><label><input type="checkbox" data-select '+(row?'checked':'')+'> '+e(r.sku+' · '+r.name)+'</label><p class="mini">Actual '+qty(r.actual)+' · minim '+qty(r.minimum)+' · deficit '+qty(r.shortfall)+' '+e(r.unit)+'</p></div><div class="field"><label>Cantitate planificată ('+e(r.unit)+')<input data-qty inputmode="decimal" maxlength="10" value="'+e(row?qty(row.planned):'')+'"></label>'+btn('suggest:'+i,'Preia deficitul')+'</div><div class="field"><label>Furnizor declarat (opțional)<input data-supplier maxlength="120" value="'+e(row?.supplier||'')+'"></label></div></div>';
 }).join('');
 return head+'<section class="panel"><header class="panelhead"><div><h2>Produse sub minim ('+data.items.length+')</h2><p class="muted">Selectează explicit articolele și cantitățile. Nu se adună cantități între unități diferite.</p></div></header><div class="section">'+old+historic+'<form id="replenish-form">'+(items||'<p class="empty">Nu există deficit față de minimele înregistrate.</p>')+'<div class="section"><label class="flex mini"><input type="checkbox" name="confirm" required> Confirm că salvez doar un plan intern, fără comandă.</label></div><div class="flex"><button class="btn" value="draft" '+(busy?'disabled':'')+'>Salvează ciorna</button><button class="btn secondary" value="reviewed" '+(busy||!data.items.length?'disabled':'')+'>Salvează ca verificat intern</button>'+btn('csv','Descarcă planul salvat CSV',!d||stale||busy||!d.lines.length)+'</div></form></div></section>';
}
export function mountStockReplenishment(root,{api,clients,notify}){
 let disposed=false,epoch=0,client='',data=null,busy=false,error='';
 const live=()=>!disposed&&root.isConnected;
 const draw=()=>{if(live()){root.innerHTML=stockReplenishmentHTML(clients,client,data,busy,error);presentCommerceWorkflow(root,'stock-replenishment',{phase:!data?1:data.draft?.state==='reviewed'&&!data.draft_stale?3:2,context:'#replenish-client',primary:!data?'[data-replenish=refresh]':data.draft?.state==='reviewed'&&!data.draft_stale?'[data-replenish=csv]':'#replenish-form button[value=draft]'})}};
 async function load(){
  const n=++epoch;data=null;error='';busy=!!client;draw();if(!client)return;
  try{const r=await api('/stock-replenishment?'+new URLSearchParams({client}));if(live()&&n===epoch){data=r;busy=false;draw()}}
  catch(err){if(live()&&n===epoch){busy=false;error=err.message;draw()}}
 }
 const change=ev=>{if(ev.target.id==='replenish-client'){client=ev.target.value;void load()}};
 const click=ev=>{
  const b=ev.target.closest('[data-replenish]');if(!b||!root.contains(b)||b.disabled||busy)return;
  const [action,i]=b.dataset.replenish.split(':');
  if(action==='refresh'){void load();return}
  if(action==='suggest'){
   const r=data?.items[Number(i)],row=b.closest('[data-replenish-row]');if(r&&row){row.querySelector('[data-qty]').value=qty(r.shortfall);row.querySelector('[data-select]').checked=true}return;
  }
  if(action==='csv'&&data?.draft&&!data.draft_stale){
   const url=URL.createObjectURL(new Blob([replenishmentCSV(data.draft)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='plan-intern-aprovizionare.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
 };
 async function submit(ev){
  if(ev.target.id!=='replenish-form')return;ev.preventDefault();if(!data||busy)return;
  const state=ev.submitter?.value||'draft',form=ev.target,lines=[];
  for(const row of form.querySelectorAll('[data-replenish-row]'))if(row.querySelector('[data-select]').checked){
   lines.push({product_id:data.items[Number(row.dataset.replenishRow)].product_id,quantity:row.querySelector('[data-qty]').value,supplier:row.querySelector('[data-supplier]').value});
  }
  const body={client,revision:data.draft?.revision||'',stock_revision:data.stock_revision,product_count:data.product_count,location_count:data.location_count,state,lines,confirm:new FormData(form).get('confirm')==='on'};
  const n=++epoch;busy=true;for(const el of form.elements)el.disabled=true;const selector=root.querySelector('#replenish-client');selector.disabled=true;
  try{await api('/stock-replenishment',{method:'POST',body:JSON.stringify(body)});if(live()&&n===epoch){notify?.('Plan intern salvat. Nicio comandă emisă.');await load()}}
  catch(err){if(live()&&n===epoch){busy=false;for(const el of form.elements)el.disabled=false;selector.disabled=false;notify?.(err.message);const msg=document.createElement('p');msg.className='error';msg.setAttribute('role','alert');msg.textContent=err.message;form.prepend(msg)}}
 }
 root.addEventListener('change',change);root.addEventListener('click',click);root.addEventListener('submit',submit);draw();
 return ()=>{disposed=true;epoch++;root.removeEventListener('change',change);root.removeEventListener('click',click);root.removeEventListener('submit',submit)};
}
