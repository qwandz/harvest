import {BOOK_SYSTEMS} from './firm-books.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const lei=n=>(n<0?'−':'')+new Intl.NumberFormat('ro-RO',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Math.abs(n)/100)+' lei';
const name=r=>r.system==='other'?r.label:BOOK_SYSTEMS[r.system],day=v=>String(v).slice(0,10);
const WHY={currency:'În valută: se verifică separat',special:'Storno sau tip special: se verifică separat',amount:'Suma lipsește',draft_excluded:'Ciornă pentru un document neinclus',draft_elsewhere:'Ciornă pentru un document din altă lună sau neaprobat'};
/** One question per firm (who keeps the books), then the month's costs, each counted once. */
export function mountFirmBooks(root,{api,post,clients,notify=()=>{},month,initialClient=''}){
 let client=clients.some(c=>c.id===initialClient)?initialClient:'',data=null,epoch=0,gone=false;
 const box=make('section',undefined,'panel mf mf-tools'),head=make('header',undefined,'panelhead'),body=make('div',undefined,'section'),firm=make('select'),period=make('input'),out=make('div');
 const field=(l,n)=>{const x=make('label',l);x.append(n);return x};period.type='month';period.value=month;
 for(const [v,t] of [['','Alege firma'],...clients.map(c=>[c.id,c.name])]){const o=make('option',t);o.value=v;firm.append(o)}firm.value=client;
 const pick=make('div',undefined,'flex wrap');pick.append(field('Firmă',firm),field('Luna',period));head.append(make('h2','Cine ține registrele'));body.append(pick,out);box.append(head,body);root.replaceChildren(box);
 firm.onchange=()=>{client=firm.value;void load()};period.onchange=()=>void load();const live=n=>!gone&&n===epoch&&root.isConnected;
 const alert=t=>{const p=make('p',t,'error');p.setAttribute('role','alert');return p};
 async function load(){const n=++epoch;out.replaceChildren();if(!client||!period.value)return;out.append(make('p','Se încarcă…','mini'));try{const r=await api('/firm-books?client='+encodeURIComponent(client)+'&period='+period.value);if(live(n)){data=r;draw()}}catch(e){if(live(n))out.replaceChildren(alert(e.message))}}
 function form(){
  const f=make('form',undefined,'flex wrap'),system=make('select'),since=make('input'),label=make('input'),other=field('Numele programului',label),go=make('button','Salvează','btn'),err=alert('');
  for(const [v,t] of Object.entries(BOOK_SYSTEMS)){const o=make('option',t);o.value=v;system.append(o)}
  const old=data.taken&&Object.entries(BOOK_SYSTEMS).find(([,t])=>t.toLowerCase()===data.taken.source.toLowerCase());system.value=data.current?.system||old?.[0]||'saga_c';label.value=data.current?.label||'';label.maxLength=60;
  since.type='month';since.required=true;since.value=data.period;go.type='submit';const show=()=>{other.hidden=system.value!=='other';label.required=!other.hidden};system.onchange=show;show();
  f.append(field('Program',system),other,field('Începând cu',since),go,err);
  f.onsubmit=async e=>{e.preventDefault();const n=epoch;go.disabled=true;err.textContent='';try{const r=await post('/firm-books',{client,period:data.period,version:data.version,system:system.value,label:label.value,since:since.value,confirm:true});if(!live(n))return;data=r;notify('Alegerea a fost salvată.');draw()}catch(x){if(live(n)){err.textContent=x.message;go.disabled=false}}};
  return f;
 }
 function draw(){
  const c=data.current;out.replaceChildren();
  if(c){out.append(make('p','Registrul oficial: '+name(c)+', din '+c.since+'.','notice'));const d=make('details');d.append(make('summary','Schimbă programul'),form());for(const h of data.history)d.append(make('p',name(h)+' · din '+h.since+' · salvat la '+day(h.created_at),'mini'));out.append(d)}
  else out.append(make('p','Ce program ține contabilitatea oficială a firmei în această lună?'),form());
  for(const i of data.imports)out.append(make('p','Import din '+i.source+' · '+i.period_from+' – '+i.period_to+' · adus la '+day(i.created_at)+(i.state==='pending'?' · neverificat':''),'mini'));
  out.append(make('h3','Cheltuielile lunii în Harvest'));
  if(data.over_limit){out.append(make('p','Peste 500 de documente: nu afișăm un total parțial.','notice'));return}
  out.append(make('p',data.items.length?lei(data.total)+' · '+data.items.length+(data.items.length===1?' poziție':' poziții'):'Nicio cheltuială aprobată în lună.'));
  if(data.items.length)out.append(make('p','Orientativ: include și cumpărări care pot fi stocuri sau mijloace fixe. Suma oficială este cea din '+(c?name(c):'programul de contabilitate')+'.','mini'));
  const row=(i,right)=>{const x=make('div',undefined,'mf-row'),t=make('div');t.append(make('b',[i.name,i.party].filter(Boolean).join(' · ')));x.append(t,right);return [x,t]};
  const list=make('details');if(data.items.length<=8)list.open=true;list.append(make('summary','Vezi fiecare poziție'));
  for(const i of data.items){const [x,t]=row(i,make('b',lei(i.amount)));t.append(make('p',(i.source==='document'?'Document':'Ciornă Harvest, fără document')+' · '+i.date+(i.with_vat?' · cu TVA inclus':''),'mini'));
   for(const d of i.drafts)t.append(make('p','Are ciornă din '+d.date+' · aceeași cheltuială, numărată o singură dată','mini'));
   if(i.source==='document'){const b=make('button','Deschide','btn secondary small');b.type='button';b.dataset.act='review:'+i.id;x.append(b)}list.append(x)}
  if(data.items.length)out.append(list);
  if(data.excluded.length){const d=make('details');d.append(make('summary','Neincluse · '+data.excluded.length));for(const i of data.excluded)d.append(row(i,make('span',WHY[i.reason],'pill amber'))[0]);out.append(d)}
 }
 void load();return ()=>{gone=true;epoch++};
}
