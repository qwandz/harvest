import {ASSET_CLASSES,TAX_METHODS,BOOK_EVENTS} from './asset-books.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const lei=n=>new Intl.NumberFormat('ro-RO',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100)+' lei',plain=n=>(n/100).toFixed(2).replace('.',',');
const STATE={future:'Neînceput',active:'În amortizare',done:'Amortizat integral',out:'Ieșit'};
/** One firm's fixed assets: accounting and tax value, sheet by sheet, and the comparison with its trial balance. */
export function mountAssetBooks(root,{api,post,clients,notify=()=>{},client:initial='',month:current}){
 let client=clients.some(c=>c.id===initial)?initial:'',month=current,data=null,epoch=0,gone=false;
 const live=()=>!gone&&root.isConnected,box=make('section',undefined,'panel mf mf-tools'),head=make('header',undefined,'panelhead'),body=make('div',undefined,'section'),pick=make('div',undefined,'flex wrap'),error=make('p',undefined,'error'),list=make('div');
 error.setAttribute('role','alert');head.append(make('h2','Mijloace fixe'));body.append(pick,error,list);box.append(head,body);root.replaceChildren(box);
 const field=(label,node)=>{const l=make('label',label);l.append(node);return l};
 const choose=(options,value)=>{const s=make('select');for(const [v,t] of options){const o=make('option',t);o.value=v;s.append(o)}s.value=value;return s};
 const input=(value,type='text')=>{const i=make('input');i.type=type;i.value=value??'';if(type==='text')i.inputMode='decimal';return i};
 const button=(text,fn,cls='btn secondary')=>{const b=make('button',text,cls);b.type='button';b.onclick=fn;return b};
 const firm=choose([['','Alege firma'],...clients.map(c=>[c.id,c.name])],client),at=input(month,'month');pick.append(field('Firmă',firm),field('Situația la',at));
 firm.onchange=()=>{client=firm.value;void load()};at.onchange=()=>{if(at.value){month=at.value;void load()}};
 async function load(){
  const n=++epoch;data=null;error.textContent='';list.replaceChildren();if(!client)return;list.append(make('p','Se încarcă…','mini'));
  try{const r=await api('/asset-books?'+new URLSearchParams({client,month}));if(live()&&n===epoch){data=r;draw()}}catch(e){if(live()&&n===epoch){list.replaceChildren();error.textContent=e.message}}
 }
 function draw(){
  list.replaceChildren();
  if(!data.assets.length){list.append(make('p','Firma nu are bunuri. Adaugă-le în „Bunuri și vehicule”.'));return}
  for(const a of data.assets.filter(a=>!a.archived||a.book)){
   const p=a.position,row=make('div',undefined,'mf-row'),text=make('div'),slot=make('div');text.append(make('b',a.code+' · '+a.name));
   text.append(make('small',p?STATE[p.state]+' · contabil '+lei(p.exit?0:p.carrying)+' · fiscal '+lei(p.exit?0:p.tax_left):'Fără fișă de amortizare'));
   if(p?.exit){const x=p.exit;text.append(make('small',BOOK_EVENTS[x.type]+' '+x.date.split('-').reverse().join('.')+' · valoare rămasă '+lei(x.carrying)+' · '+(x.result<0?'pierdere ':'câștig ')+lei(Math.abs(x.result))+(x.tax_result===null?' · rezultatul fiscal se verifică separat (autoturism cu plafon)':' · fiscal '+(x.tax_result<0?'pierdere ':'câștig ')+lei(Math.abs(x.tax_result)))))}
   row.append(text,button(a.book?'Fișa':'Completează fișa',()=>{if(slot.firstChild)slot.replaceChildren();else sheet(slot,a)},a.book?'btn secondary':'btn'));list.append(row,slot);
  }
  const d=make('details'),area=make('textarea'),out=make('div');d.append(make('summary','Compară cu balanța'));area.rows=5;area.spellcheck=false;area.placeholder='2131;12.000,00;0\n2813;0;1.500,00';
  const go=button('Compară',async()=>{go.disabled=true;out.replaceChildren();const n=epoch;try{const r=await post('/asset-books/compare',{client,month,balance:area.value});if(!live()||n!==epoch)return;
    out.append(make('p',r.exact&&!r.missing.length?'Fișele coincid cu balanța.':r.exact?'Conturile coincid, dar lipsesc fișe.':'Există diferențe.',r.exact&&!r.missing.length?'':'notice'));
    for(const l of r.lines)out.append(make('p',l.account+' · fișe '+lei(l.sheet)+' · balanță '+lei(l.balance)+(l.difference?' · diferență '+lei(l.difference):' · corect')));
    if(r.missing.length)out.append(make('p','Fără fișă: '+r.missing.join(', '),'mini'))}catch(e){if(live()&&n===epoch)out.replaceChildren(make('p',e.message,'error'))}finally{go.disabled=false}},'btn');
  d.append(make('p','Copiază din balanța lunii: cont, sold debitor, sold creditor.','mini'),field('Balanța',area),go,out);list.append(d);
 }
 function sheet(slot,a){
  const b=a.book,f=make('form'),err=make('p',undefined,'error'),grid=make('div',undefined,'mf-sheet'),events=(b?.events||[]).map(e=>({...e,value:e.value?plain(e.value):'',price:e.price!=null?plain(e.price):'',extra:e.extra||0})),ev=make('div');err.setAttribute('role','alert');
  const x={in_service:input(b?.in_service,'date'),cls:choose(Object.entries(ASSET_CLASSES),b?.cls||'other'),cost:input(b?plain(b.cost):''),residual:input(b?plain(b.residual):'0'),months:input(b?.months,'number'),asset_account:input(b?.asset_account),depreciation_account:input(b?.depreciation_account),tax_cost:input(b?plain(b.tax_cost):''),tax_months:input(b?.tax_months,'number'),method:choose(Object.entries(TAX_METHODS),b?.method||'linear')};
  const names={in_service:'Pus în funcțiune',cls:'Tip',cost:'Valoare de intrare, lei',residual:'Valoare reziduală',months:'Durata contabilă, luni',asset_account:'Cont bun',depreciation_account:'Cont amortizare',tax_cost:'Valoare fiscală, lei',tax_months:'Durata fiscală, luni',method:'Metoda fiscală'};
  for(const k of Object.keys(x)){x[k].name=k;x[k].required=k!=='residual';grid.append(field(names[k],x[k]))}x.asset_account.placeholder='2131';x.depreciation_account.placeholder='2813';
  // Most assets have the same value on both sides; the accountant only edits what differs.
  x.cost.onchange=()=>{if(!x.tax_cost.value)x.tax_cost.value=x.cost.value};x.months.onchange=()=>{if(!x.tax_months.value)x.tax_months.value=x.months.value};
  const check=(label,on)=>{const l=make('label',undefined,'flex'),i=make('input');i.type='checkbox';i.checked=on;l.append(i,document.createTextNode(label));return [l,i]};
  const [carL,car]=check('Autoturism exceptat de la limita de 1.500 lei pe lună',b?.car_full===true),[newL,fresh]=check('Echipament nou, din subgrupa 2.1',b?.new_asset===true),[exitL,exit]=check('Se amortizează și în luna ieșirii',b?.exit_month!==false);
  const hints=()=>{carL.hidden=x.cls.value!=='car';newL.hidden=x.method.value!=='super';exitL.hidden=!events.some(e=>e.type==='sell'||e.type==='scrap')};x.cls.onchange=x.method.onchange=hints;
  const drawEvents=()=>{ev.replaceChildren();events.forEach((e,i)=>{const r=make('div',undefined,'mf-sheet'),t=choose(Object.entries(BOOK_EVENTS),e.type),d=input(e.date,'date');t.onchange=()=>{e.type=t.value;drawEvents()};d.oninput=()=>{e.date=d.value};r.append(field('Eveniment',t),field('Data',d));
    if(e.type==='modernize'){const v=input(e.value),m=input(e.extra,'number');v.oninput=()=>{e.value=v.value};m.oninput=()=>{e.extra=Number(m.value)};r.append(field('Valoare, lei',v),field('Luni adăugate',m))}
    if(e.type==='sell'){const v=input(e.price);v.oninput=()=>{e.price=v.value};r.append(field('Preț fără TVA, lei',v))}
    r.append(button('Scoate',()=>{events.splice(i,1);drawEvents()}));ev.append(r)});hints()};
  const save=make('button','Salvează fișa','btn');save.type='submit';const acts=make('div',undefined,'flex wrap');acts.append(save,button('Adaugă eveniment',()=>{events.push({type:'modernize',date:'',value:'',price:'',extra:0});drawEvents()}));
  if(b&&a.position.rows.length){const d=make('details'),t=make('table',undefined,'mf-table'),h=make('tr');d.append(make('summary','Amortizarea pe luni'));for(const c of ['Luna','Contabil','Fiscal','Deductibil']){const th=make('th',c);th.scope='col';h.append(th)}t.append(h);for(const r of a.position.rows.slice(-24).reverse()){const tr=make('tr');tr.append(make('td',r.month),...[r.charge,r.tax,r.deductible].map(n=>make('td',lei(n))));t.append(tr)}d.append(make('p','Ultimele 24 de luni până la '+month+'.','mini'),t);f.append(d)}
  f.prepend(grid);f.append(carL,newL,ev,exitL,err,acts,make('p','Amortizarea începe în luna următoare punerii în funcțiune. Duratele se iau din catalogul mijloacelor fixe. Harvest calculează, dar nu înregistrează în SAGA.','mini'));slot.replaceChildren(f);drawEvents();
  f.onsubmit=async e=>{e.preventDefault();err.textContent='';save.disabled=true;const n=epoch,book={...Object.fromEntries(Object.entries(x).map(([k,i])=>[k,i.value])),months:Number(x.months.value),tax_months:Number(x.tax_months.value),car_full:car.checked,new_asset:fresh.checked,exit_month:exit.checked,events};
   try{await post('/asset-books',{client,asset:a.id,version:a.version,book,confirm:true});if(!live()||n!==epoch)return;notify('Fișa a fost salvată.');void load()}catch(e){if(live())err.textContent=e.message}finally{save.disabled=false}};
 }
 void load();return ()=>{gone=true;epoch++};
}
