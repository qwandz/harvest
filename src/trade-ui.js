import {ACTIVITIES,fits} from './trade-pages.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const lei=n=>(n<0?'−':'')+new Intl.NumberFormat('ro-RO',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Math.abs(n)/100)+' lei';
const amount=v=>{const t=v.trim().replace(/\.(?=\d{3}(\D|$))/g,'').replace(',','.');return /^\d{1,10}(\.\d{1,2})?$/.test(t)?Math.round(Number(t)*100):null};
const WHY={party:'Firma nu apare pe factură',currency:'În valută',special:'Storno sau tip special',net:'Lipsește valoarea fără TVA',account:'Pozițiile nu au cont ales'};
const field=(l,n)=>{const x=make('label',l);x.append(n);return x},option=(s,v,t)=>{const o=make('option',t);o.value=v;s.append(o)};
const problem=t=>{const p=make('p',t,'error');p.setAttribute('role','alert');return p};
/** Which firms this tool lists, and where to change that. */
export function mountFirmActivities(root,{post,clients,activities,kind,notify=()=>{},onChange}){
 let gone=false;const hidden=clients.filter(c=>!fits(activities,c.id,kind)).length,box=make('details',undefined,'mf mf-tools'),f=make('form',undefined,'flex wrap'),firm=make('select'),checks={},go=make('button','Salvează','btn'),err=problem('');
 box.className='trade-activities';box.append(make('summary',hidden?(hidden===1?'1 firmă nu apare aici':hidden+' firme nu apar aici')+' · schimbă activitatea':'Ce activitate are fiecare firmă'));option(firm,'','Alege firma');for(const c of clients)option(firm,c.id,c.name);firm.required=true;go.type='submit';f.append(field('Activitatea firmei',firm));
 for(const [k,t] of Object.entries(ACTIVITIES)){const i=make('input'),l=make('label',undefined,'flex');i.type='checkbox';checks[k]=i;l.append(i,make('span',t));f.append(l)}f.append(go,err);
 firm.onchange=()=>{for(const k in checks)checks[k].checked=!!activities?.[firm.value]?.[k]};
 f.onsubmit=async e=>{e.preventDefault();go.disabled=true;err.textContent='';try{const r=await post('/firm-activities',{client:firm.value,version:activities?.[firm.value]?.version||0,...Object.fromEntries(Object.entries(checks).map(([k,i])=>[k,i.checked])),confirm:true});if(gone)return;notify('Activitatea a fost salvată.');onChange(r.activities)}catch(x){if(!gone){err.textContent=x.message;go.disabled=false}}};
 box.append(f);root.replaceChildren(box);return ()=>{gone=true};
}
/** The month's margin, down to every document, with platform payouts as a check beside it. */
export function mountTradeMonth(root,{api,clients,month}){
 let epoch=0,gone=false;const box=make('section',undefined,'panel mf mf-tools'),head=make('header',undefined,'panelhead'),body=make('div',undefined,'section'),pick=make('div',undefined,'flex wrap'),firm=make('select'),at=make('input'),out=make('div');
 option(firm,'','Alege firma');for(const c of clients)option(firm,c.id,c.name);at.type='month';at.value=month;pick.append(field('Firmă',firm),field('Luna',at));head.append(make('h2','Marja lunii'));body.append(pick,out);box.append(head,body);root.replaceChildren(box);
 const row=(title,sub,right,doc)=>{const x=make('div',undefined,'mf-row'),a=make('div'),r=make('div',undefined,'flex wrap');a.append(make('b',title));if(sub)a.append(make('p',sub,'mini'));if(right)r.append(typeof right==='string'?make('b',right):right);if(doc){const b=make('button','Deschide','btn secondary small');b.type='button';b.dataset.act='review:'+doc;r.append(b)}x.append(a,r);return x};
 const pill=(n,ok)=>n===0?make('span',ok,'pill green'):make('span',(n>0?'+':'−')+lei(Math.abs(n)),'pill amber');
 async function load(){const n=++epoch;out.replaceChildren();if(!firm.value||!at.value)return;out.append(make('p','Se încarcă…','mini'));try{const r=await api('/trade-month?'+new URLSearchParams({client:firm.value,period:at.value}));if(!gone&&n===epoch&&root.isConnected)draw(r)}catch(e){if(!gone&&n===epoch)out.replaceChildren(problem(e.message))}}
 firm.onchange=at.onchange=()=>void load();
 function draw(r){
  const t=r.totals;out.replaceChildren();if(!r.sales.length&&!r.goods.length&&!r.left.length&&!r.platforms.length){out.append(make('p','Nu există documente aprobate sau deconturi în această lună.'));return}
  const result=make('div'),a=make('input'),z=make('input'),stock=make('div',undefined,'flex wrap');
  const calc=()=>{const x=amount(a.value),y=amount(z.value),full=x!==null&&y!==null,cost=full?x+t.goods-y:t.goods,m=t.sales-cost;
   result.replaceChildren(row(full?'Marjă brută':'Vânzări minus marfă cumpărată',full?'Costul mărfii vândute: '+lei(cost):'Completează stocurile pentru marja reală',lei(m)+(full&&t.sales>0?' · '+new Intl.NumberFormat('ro-RO',{maximumFractionDigits:1}).format(m/t.sales*100)+'%':'')))};
  for(const i of [a,z]){i.inputMode='decimal';i.placeholder='0,00';i.oninput=calc}stock.append(field('Stoc la început de lună',a),field('Stoc la sfârșit de lună',z));
  out.append(row('Vânzări fără TVA',r.sales.length+(r.sales.length===1?' document':' documente'),lei(t.sales)),row('Marfă și materiale cumpărate',r.goods.length+(r.goods.length===1?' document':' documente'),lei(t.goods)),stock,result);calc();
  if(t.z_and_invoices)out.append(make('p','Există și rapoarte Z, și facturi. Dacă o factură a fost încasată prin casa de marcat, vânzarea apare în ambele: verifică.','notice'));
  if(r.left.length)out.append(make('p',(r.left.length===1?'1 document nu este inclus':r.left.length+' documente nu sunt incluse')+' în calcul.','notice'));
  const fold=(title,items)=>{if(!items.length)return;const d=make('details');d.append(make('summary',title+' · '+items.length),...items);out.append(d)};
  fold('Vânzări',r.sales.map(x=>row(x.name,(x.kind==='z'?'Raport Z':'Factură')+' · '+x.date,lei(x.amount),x.id)));fold('Marfă și materiale',r.goods.map(x=>row(x.name,[x.party,x.date].filter(Boolean).join(' · '),lei(x.amount),x.id)));
  fold('Neincluse',r.left.map(x=>row(x.name,WHY[x.reason]+(x.date?' · '+x.date:''),'',x.id)));
  if(r.platforms.length){out.append(make('h3','Platforme'));for(const p of r.platforms)out.append(row(p.channel+' · '+p.reference,'Brut '+lei(p.gross)+' · retururi '+lei(p.refunds)+' · comisioane '+lei(p.fees)+' · de virat '+lei(p.net),p.bank===null?make('span','Leagă banca','pill amber'):pill(p.difference,'Banca coincide')));
   const open=r.orders.filter(o=>!o.document),diff=r.orders.filter(o=>o.document&&o.difference);out.append(make('p','Comenzi cu factură: '+(r.orders.length-open.length)+' din '+r.orders.length+'. Platformele verifică vânzările și nu se adună la ele. Pentru comisioane trebuie factura platformei.','mini'));
   fold('Comenzi fără factură găsită',open.map(o=>row(o.order,o.channel+' · '+o.date,lei(o.gross))));fold('Comenzi cu altă valoare decât factura',diff.map(o=>row(o.order,o.channel+' · '+o.date,pill(o.difference,''),o.document)))}
 }
 return ()=>{gone=true;epoch++};
}
