export function mountSync(form,{api,post,refresh,render,notify}){
 const box=form.querySelector('[data-sync-report]'),client=form.elements.client_id,days=form.elements.days;
 let version=0,sending=false;
 function draw(r){
  box.replaceChildren();
  if(!r){box.textContent='Nicio verificare pentru această selecție.';return}
  const h=document.createElement('h3'),p=document.createElement('p'),detail=document.createElement('p');
  h.textContent=r.complete?'Lista ANAF a fost parcursă':'Import incomplet';
  p.textContent=r.total+' facturi · '+r.directions.received+' primite · '+r.directions.sent+' emise · '+r.skipped+' deja existente · '+r.imported+' importate acum · '+r.failures+' erori · '+r.remaining+' rămase';
  detail.textContent='Verificare: '+r.checked+' · ultima listă completă: '+(r.lastComplete||'—')+' · identificatori nevalizi: '+r.invalid+' · repetate în listă: '+r.duplicates;
  box.append(h,p,detail);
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
  const n=++version;box.replaceChildren();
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
  }catch(e){box.textContent=e.message}
  finally{sending=false;form.inert=false}
 }
 form.onsubmit=e=>{e.preventDefault();send()};
 client.onchange=days.onchange=load;
 load();
}
