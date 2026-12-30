const amount=n=>Number.isFinite(n)?n.toLocaleString('ro-RO',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
export function mountInvoiceBatch(root,{api,post,notify,onInvoiceExport}){
 const form=root.querySelector('#export-form'),box=form.querySelector('[data-invoices]'),confirm=form.elements.confirm,submit=form.querySelector('[type=submit]');
 const firm=root.querySelector('#saga-company'),month=root.querySelector('#saga-receipt-month');
 let seq=0,scope=null,chosen=[],busy=false;
 const live=n=>n===seq&&root.isConnected;
 function reset(){
  seq++;scope=null;chosen=[];confirm.checked=false;submit.disabled=true;box.replaceChildren();
  box.textContent='Deschide dosarul pentru a verifica facturile lunii.';
 }
 for(const field of [firm,month])field.addEventListener('input',reset);
 function button(title,fn){
  const b=document.createElement('button');b.type='button';b.className='btn secondary small';b.textContent=title;b.onclick=fn;box.append(b);
 }
 async function show(client,period,page=0){
  reset();const n=seq;
  box.textContent='Se verifică facturile…';
  try{
   const r=await api('/exports/preview?'+new URLSearchParams({client,period,page}));
   if(!live(n))return;
   scope={client_id:client,period};
   box.textContent='Pagina '+(page+1)+' · '+period+' · '+r.items.length+' facturi aprobate'+(r.more?' · mai sunt facturi pe pagina următoare':'');
   const list=document.createElement('div'),summary=document.createElement('p'),checks=[];
   list.className='invoice-preview';summary.setAttribute('role','status');
   function update(){
    confirm.checked=false;
    chosen=checks.filter(x=>x.check.checked).map(x=>x.row);
    submit.disabled=!chosen.length||busy;
    const sum=key=>amount(chosen.reduce((s,r)=>s+Math.round(r[key]*100),0)/100);
    summary.textContent=chosen.length+' selectate · Bază '+sum('net')+' · TVA '+sum('vat')+' · Total '+sum('total')+' RON';
   }
   for(const row of r.items){
    const label=document.createElement('label'),check=document.createElement('input'),text=document.createElement('span');
    check.type='checkbox';check.disabled=!!row.issue;check.checked=!row.issue;check.onchange=update;
    text.textContent=[row.number,row.date,row.partner,'Bază '+amount(row.net),'TVA '+amount(row.vat),'Total '+amount(row.total)+' '+(row.currency||''),row.issue].filter(Boolean).join(' · ');
    label.append(check,text);list.append(label);checks.push({row,check});
   }
   if(page)button('Înapoi',()=>show(client,period,page-1));
   if(r.more)button('Următoarele facturi',()=>show(client,period,page+1));
   if(checks.length)button('Selectează / deselectează pagina',()=>{
    const all=checks.some(x=>!x.check.disabled&&!x.check.checked);
    for(const {check} of checks)if(!check.disabled)check.checked=all;update();
   });
   box.append(list,summary);update();
  }catch(e){if(live(n)){box.textContent=e.message;button('Reîncearcă',()=>show(client,period,page))}}
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();e.stopImmediatePropagation();
  if(busy||!scope||!chosen.length||!confirm.checked||firm.value!==scope.client_id||month.value!==scope.period)return;
  const n=seq;busy=true;submit.disabled=true;box.inert=true;
  try{
   const r=await post('/exports',{...scope,confirm:true,items:chosen.map(({id,version})=>({id,version}))});
   if(!live(n))return;
   reset();notify(r.count+' facturi exportate.');location.href='/api/exports/'+r.id;
   await onInvoiceExport();
  }catch(e){if(live(n)){const {client_id,period}=scope;reset();box.textContent=e.message;button('Reîncarcă lotul',()=>show(client_id,period))}}
  finally{busy=false;box.inert=false;if(root.isConnected)submit.disabled=!chosen.length}
 });
 reset();return {show,reset};
}
