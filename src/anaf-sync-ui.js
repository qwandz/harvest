export function mountSync(form,{api,post,refresh,checks=()=>[],notify}){
 const box=form.querySelector('[data-sync-report]'),client=form.elements.client_id,days=form.elements.days;
 let version=0,sending=false;
 const access=form.querySelector('[data-firm-access]'),status=access.querySelector('p');
 function showAccess(){
  access.hidden=!client.value;
  const last=checks().find(x=>x.provider==='anaf'&&x.client_id===client.value);
  status.textContent=last?(last.state==='verified'?'Acces verificat':'Acces neconfirmat')+' · '+last.checked_at+' UTC · '+last.message:'Acces neverificat pentru firma aleasă.';
 }
 access.querySelector('button').onclick=async()=>{
  if(!client.value||sending)return;
  const selected=client.value;sending=true;form.inert=true;status.textContent='Se verifică firma…';
  try{
   const r=await post('/anaf/check',{client_id:selected});
   if(form.isConnected&&client.value===selected)status.textContent=r.message;
   try{await refresh()}catch{notify('Reîncarcă lista de conexiuni.')}
  }catch(e){if(form.isConnected&&client.value===selected)status.textContent=e.message}
  finally{form.inert=false;sending=false}
 };
 function draw(r){
  box.replaceChildren();
  if(!r){box.textContent='Nicio verificare pentru această selecție.';return}
  const h=document.createElement('h3'),p=document.createElement('p'),detail=document.createElement('p');
  h.textContent=r.complete?'Lista ANAF a fost parcursă':'Import incomplet';
  p.textContent=r.total+' facturi · '+r.directions.received+' primite · '+r.directions.sent+' emise · '+r.skipped+' deja existente · '+r.imported+' importate acum · '+r.failures+' erori · '+r.remaining+' rămase';
  detail.textContent='Verificare: '+r.checked+' · ultima listă completă: '+(r.lastComplete||'—')+' · identificatori nevalizi: '+r.invalid+' · repetate în listă: '+r.duplicates;
  box.append(h,p,detail);
  if(r.cui){
   const firm=document.createElement('p');firm.textContent='CUI '+r.cui+' · '+r.days+' zile · e-Factura · producție';box.prepend(firm);
  }
  if(r.breakdown){
   const wrap=document.createElement('div'),table=document.createElement('table');
   wrap.className='tablewrap';table.className='table';
   const header=table.createTHead().insertRow();
   for(const title of ['Sens','În listă','Existente','Importate acum','Erori','Rămase']){
    const th=document.createElement('th');th.scope='col';th.textContent=title;header.append(th);
   }
   const body=table.createTBody();
   for(const [key,label] of [['received','Primite'],['sent','Emise']]){
    const x=r.breakdown[key],row=body.insertRow();
    for(const val of [label,x.total,x.skipped,x.imported,x.errors,x.remaining])row.insertCell().textContent=String(val);
   }
   wrap.append(table);box.append(wrap);
  }
  if(r.gap){
   const warn=document.createElement('p');warn.className='notice warn';
   warn.textContent='Interval de verificat separat · '+r.gap.from.slice(0,10)+' – '+r.gap.to.slice(0,10)+'. Verifică în SPV sau alege o perioadă mai lungă. Lista curentă nu acoperă acel interval.';box.append(warn);
  }
  form.querySelector('[type=submit]').textContent=r.remaining?'Continuă importul':'Verifică din nou';
  if(!r.errors.length)return;
  const group=document.createElement('details'),title=document.createElement('summary');
  title.textContent='Reîncearcă erorile selectate · primele '+r.errors.length;group.append(title);
  for(const id of r.errors){
   const label=document.createElement('label'),cb=document.createElement('input');cb.type='checkbox';cb.value=id;
   label.append(cb,' Factura ANAF '+id);group.append(label,document.createElement('br'));
  }
  const btn=document.createElement('button');btn.type='button';btn.className='btn secondary';btn.textContent='Reîncearcă selecția';
  btn.onclick=()=>{const ids=Array.from(group.querySelectorAll('input:checked'),e=>e.value);if(!ids.length||ids.length>20)return notify('Alege între 1 și 20 de facturi.');send(ids)};
  group.append(btn);box.append(group);
 }
 const scope=()=>({client_id:client.value,days:days.value});
 async function load(){
  const n=++version;box.replaceChildren();showAccess();
  form.querySelector('[type=submit]').textContent='Preia facturile';
  if(!client.value)return;
  try{const r=await api('/anaf/sync-report?'+new URLSearchParams(scope()));if(n===version&&form.isConnected)draw(r.report)}
  catch(e){if(n===version)box.textContent=e.message}
 }
 async function send(retry){
  if(sending||!client.value)return;
  const data=scope();sending=true;version++;form.inert=true;box.textContent='Se verifică lista ANAF…';
  try{
   const report=await post('/anaf/sync',{...data,retry});
   if(!form.isConnected)return;
   draw(report);
   try{await refresh()}catch{notify('Import salvat. Reîncarcă lista de documente.')}
  }catch(e){
   box.textContent=e.message;status.textContent='Verifică din nou accesul pentru firma selectată.';
   try{await refresh()}catch{notify('Reîncarcă starea conexiunii.')}
  }
  finally{sending=false;form.inert=false}
 }
 form.onsubmit=e=>{e.preventDefault();send()};
 client.onchange=days.onchange=load;
 load();
}
