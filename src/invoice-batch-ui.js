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
 async function show(client,period,page=0,end=period){
  reset();const n=seq;
  box.textContent='Se verifică facturile…';
  try{
   const r=await api('/exports/preview?'+new URLSearchParams({client,period,page,end}));
   if(!live(n))return;
   scope={client_id:client,period,...(period!==end?{end}: {})};
   box.textContent='Pagina '+(page+1)+' · '+period+(end===period?'':' – '+end)+' · '+r.items.length+' facturi aprobate'+(r.more?' · mai sunt facturi pe pagina următoare':'');
   const range=document.createElement('details'),title=document.createElement('summary'),until=document.createElement('input'),caption=document.createElement('label'),apply=document.createElement('button');
   title.textContent='Include mai multe luni de facturi';
   caption.textContent='Ultima lună inclusă, începând cu '+period+' ';
   until.type='month';until.min=period;until.value=end;
   apply.type='button';apply.className='btn secondary small';apply.textContent='Actualizează previzualizarea';
   apply.onclick=()=>{if(until.value&&until.reportValidity())show(client,period,0,until.value)};
   until.oninput=()=>{confirm.checked=false;submit.disabled=true;scope=null;apply.disabled=!until.value||until.value<period};
   caption.append(until);range.append(title,caption,apply);box.append(range);
   const multi=end!==period,rangeCheck=document.createElement('input');
   rangeCheck.type='checkbox';
   if(multi){
    button('Revino la '+period,()=>show(client,period));
    const warning=document.createElement('label');
    warning.append(rangeCheck,' Confirm intervalul '+period+' – '+end+' numai pentru facturi. Bonurile rămân în luna dosarului.');
    box.append(warning);
   }
   const list=document.createElement('div'),summary=document.createElement('p'),checks=[];
   list.className='invoice-preview';summary.setAttribute('role','status');
   function update(){
    confirm.checked=false;
    chosen=checks.filter(x=>x.check.checked).map(x=>x.row);
    submit.disabled=!scope||!chosen.length||busy||(multi&&!rangeCheck.checked);
    const sum=(rows,key)=>amount(rows.reduce((s,r)=>s+Math.round(r[key]*100),0)/100);
    summary.replaceChildren();
    for(const periodKey of [...new Set(r.items.map(row=>row.period))].sort()){
     const rows=chosen.filter(row=>row.period===periodKey),line=document.createElement('span');
     line.style.display='block';line.textContent=periodKey+' · '+rows.length+' selectate · Bază '+sum(rows,'net')+' · TVA '+sum(rows,'vat')+' · Total '+sum(rows,'total')+' RON';
     summary.append(line);
    }
    if(!r.items.length)summary.textContent='Nu există facturi aprobate în perioada aleasă.';
   }
   rangeCheck.onchange=update;
   for(const row of r.items){
    const label=document.createElement('label'),check=document.createElement('input'),text=document.createElement('span');
    check.type='checkbox';check.disabled=!!row.issue;check.checked=!row.issue;check.onchange=()=>{rangeCheck.checked=false;update()};
    text.textContent=[row.period,row.number,row.date,row.partner,'Bază '+amount(row.net),'TVA '+amount(row.vat),'Total '+amount(row.total)+' '+(row.currency||''),row.issue,row.action].filter(Boolean).join(' · ');
    label.append(check,text);list.append(label);checks.push({row,check});
   }
   if(page)button('Înapoi',()=>show(client,period,page-1,end));
   if(r.more)button('Următoarele facturi',()=>show(client,period,page+1,end));
   if(checks.length)button('Selectează / deselectează pagina',()=>{
    rangeCheck.checked=false;const all=checks.some(x=>!x.check.disabled&&!x.check.checked);
    for(const {check} of checks)if(!check.disabled)check.checked=all;update();
   });
   box.append(list,summary);update();
  }catch(e){if(live(n)){box.textContent=e.message;button('Reîncearcă',()=>show(client,period,page,end))}}
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();e.stopImmediatePropagation();
  if(busy||submit.disabled||!scope||!chosen.length||!confirm.checked||firm.value!==scope.client_id||month.value!==scope.period)return;
  const n=seq;busy=true;submit.disabled=true;box.inert=true;
  try{
   const r=await post('/exports',{...scope,...(scope.end?{confirmRange:true}:{}),confirm:true,items:chosen.map(({id,version})=>({id,version}))});
   if(!live(n))return;
   reset();notify(r.count+' facturi exportate.');location.href='/api/exports/'+r.id;
   await onInvoiceExport();
  }catch(e){if(live(n)){const {client_id,period,end}=scope;reset();box.textContent=e.message;button('Reîncarcă lotul',()=>show(client_id,period,0,end))}}
  finally{busy=false;box.inert=false;if(live(n))submit.disabled=!scope||!chosen.length}
 });
 reset();return {show,reset};
}
