import {PFA_IN,PFA_OUT} from './pfa-register.js';
import {privateCsvCell as cell} from './reviewed-invoice-csv.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const num=n=>new Intl.NumberFormat('ro-RO',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Math.abs(n)/100),lei=n=>(n<0?'−':'')+num(n)+' lei';
const REGIME={real:'Sistem real',norma:'Normă de venit'},plain=n=>(n<0?'-':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0');
const cents=v=>{const t=v.trim().replace(/\.(?=\d{3}(\D|$))/g,'').replace(',','.');return t===''?0:/^\d{1,8}(\.\d{1,2})?$/.test(t)?Math.round(Number(t)*100):NaN};
export function pfaRegisterCSV(d,firm){
 const rows=[['Registru de încasări și plăți · situație de lucru'],['Firmă',firm,'Luna',d.period,'Regim',REGIME[d.regime.regime],'Generat la',new Date().toISOString().slice(0,16).replace('T',' ')],['Data','Sursa','Explicație','Încasări','Plăți','din care TVA','Categorie','Document']];
 for(const l of d.lines)rows.push([l.date,l.source==='cash'?'Casă':'Bancă',l.text,l.direction==='in'?plain(l.amount):'',l.direction==='out'?plain(l.amount):'',plain(l.vat),l.category?(l.direction==='in'?PFA_IN:PFA_OUT)[l.category]:'NECONFIRMAT',l.evidence?'da':'nu']);
 const t=d.totals,sum=x=>plain(d.lines.filter(l=>l.direction===x).reduce((n,l)=>n+l.amount,0));rows.push(['TOTAL','','',sum('in'),sum('out')],['Venituri din activitate',plain(t.income)]);
 if(d.regime.regime==='real')rows.push(['Cheltuieli deductibile',plain(t.deductible)],['Mașină, 50%',plain(t.car_half)],['Deductibile limitat, de calculat anual',plain(t.limited)],['Fără document, neincluse',plain(t.no_document)]);
 rows.push(['Operațiuni neconfirmate',t.undecided]);return '\uFEFF'+rows.map(r=>r.map(cell).join(';')).join('\r\n');
}
/** Regime first, then one list of money in and out; the accountant confirms every category. */
export function mountPfaRegister(root,{api,post,clients,notify=()=>{},month}){
 let client='',data=null,epoch=0,gone=false,page=0;const SIZE=25;
 const box=make('section',undefined,'panel mf mf-tools'),head=make('header',undefined,'panelhead'),body=make('div',undefined,'section'),firm=make('select'),period=make('input'),out=make('div');
 const field=(l,n)=>{const x=make('label',l);x.append(n);return x},option=(s,v,t)=>{const o=make('option',t);o.value=v;s.append(o)},button=(t,fn,cls='btn secondary')=>{const b=make('button',t,cls);b.type='button';b.onclick=fn;return b};
 const alert=t=>{const p=make('p',t,'error');p.setAttribute('role','alert');return p};period.type='month';period.value=month;
 for(const [v,t] of [['','Alege firma'],...clients.map(c=>[c.id,c.name])])option(firm,v,t);
 const pick=make('div',undefined,'flex wrap');pick.append(field('Firmă',firm),field('Luna',period));head.append(make('h2','Registru PFA și II'));body.append(pick,out);box.append(head,body);root.replaceChildren(box);
 const live=n=>!gone&&n===epoch&&root.isConnected;firm.onchange=()=>{client=firm.value;page=0;void load()};period.onchange=()=>{page=0;void load()};
 async function load(){const n=++epoch;out.replaceChildren();if(!client||!period.value)return;out.append(make('p','Se încarcă…','mini'));try{const r=await api('/pfa-register?client='+encodeURIComponent(client)+'&period='+period.value);if(live(n)){data=r;draw()}}catch(e){if(live(n))out.replaceChildren(alert(e.message))}}
 async function send(path,payload,done,err,buttons){const n=epoch;for(const b of buttons)b.disabled=true;err.textContent='';try{const r=await post(path,{client,period:data.period,confirm:true,...payload});if(!live(n))return;data=r;notify(done);draw()}catch(e){if(live(n)){err.textContent=e.message;for(const b of buttons)b.disabled=false}}}
 function regimeForm(){
  const f=make('form',undefined,'flex wrap'),r=make('select'),v=make('input'),go=make('button','Confirmă regimul','btn'),err=alert('');r.required=true;option(r,'','Alege regimul');for(const [k,t] of Object.entries(REGIME))if(k==='real'||data.form!=='professional')option(r,k,t);
  if(data.regime){r.value=data.regime.regime;v.checked=!!data.regime.vat}v.type='checkbox';go.type='submit';const tva=make('label',undefined,'flex');tva.append(v,make('span','Plătitor de TVA'));
  f.append(field('Regim în '+data.year,r),tva,go,err);f.onsubmit=e=>{e.preventDefault();void send('/pfa-register/regime',{regime:r.value,vat:v.checked,version:data.regime?.version||0},'Regimul a fost salvat.',err,[go])};return f;
 }
 function draw(){
  out.replaceChildren();if(!data.eligible){out.append(make('p',data.form==='unknown'?'Alege întâi forma juridică în fișa firmei. Registrul este pentru PFA, II, IF și cabinete profesionale.':'Această firmă ține contabilitate în partidă dublă. Registrul este pentru PFA, II, IF și cabinete profesionale.','notice'));return}
  if(!data.regime){out.append(make('p','Cum se stabilește venitul în '+data.year+'?'),regimeForm());return}
  const real=data.regime.regime==='real',vat=!!data.regime.vat,t=data.totals,d=make('details');d.append(make('summary',REGIME[data.regime.regime]+(vat?' · plătitor de TVA':'')+' · '+data.year),regimeForm());out.append(d);
  if(!real)out.append(make('p','La norma de venit, legea cere numai evidența veniturilor. Cheltuielile nu schimbă venitul net.','mini'));
  const row=(title,sub,right)=>{const x=make('div',undefined,'mf-row'),a=make('div');a.append(make('b',title));if(sub)a.append(make('p',sub,'mini'));x.append(a);if(right)x.append(typeof right==='string'?make('b',right):right);return x};
  if(t.undecided)out.append(make('p',t.undecided===1?'1 operațiune așteaptă categoria.':t.undecided+' operațiuni așteaptă categoria.','notice'));
  out.append(row('Venituri din activitate',vat?'Fără TVA':'',lei(t.income)));
  if(real){out.append(row('Cheltuieli deductibile','Cu document',lei(t.deductible)));if(t.car)out.append(row('Mașină, 50%','Din '+lei(t.car),lei(t.car_half)));if(t.limited)out.append(row('Deductibile limitat','Plafonul se calculează la sfârșitul anului; nu intră în diferență',lei(t.limited)));if(t.no_document_count)out.append(row('Cheltuieli fără document','Nu sunt incluse până nu există documentul',lei(t.no_document)))}
  if(t.personal)out.append(row('Retrageri și cheltuieli personale','Nu sunt deductibile',lei(t.personal)));if(real)out.append(row('Diferența lunii','Înainte de cheltuielile limitate, amortizare și contribuții',lei(t.difference)));
  if(!data.lines.length){out.append(make('p','Nicio operațiune în casă sau bancă în această lună.'));}else list(vat);
  if(data.unpaid.length){const u=make('details');u.append(make('summary','Documente fără încasare sau plată găsită · '+data.unpaid.length));for(const x of data.unpaid)u.append(row(x.number||x.name,x.date,typeof x.total==='number'?num(Math.round(x.total*100))+' '+(x.currency||''):undefined));out.append(u)}
 }
 function list(vat){
  const pages=Math.ceil(data.lines.length/SIZE);page=Math.min(page,pages-1);const view=data.lines.slice(page*SIZE,page*SIZE+SIZE),err=alert(''),inputs=[],form=make('div');
  for(const l of view){
   const x=make('div',undefined,'mf-row mf-choice'),a=make('div'),s=make('select'),v=make('input');a.append(make('b',(l.direction==='in'?'+':'−')+lei(l.amount)),make('p',l.date+' · '+(l.source==='cash'?'Casă':'Bancă')+' · '+(l.text||'fără explicație')+(l.evidence?'':' · fără document'),'mini'));
   option(s,'','Alege categoria');for(const [k,t] of Object.entries(l.direction==='in'?PFA_IN:PFA_OUT))option(s,k,t);s.value=l.category||l.suggested||'';s.setAttribute('aria-label','Categorie pentru '+lei(l.amount)+' din '+l.date);
   if(!l.category)a.append(make('span',l.suggested?'Propunere':'De ales','pill amber'));const r=make('div',undefined,'flex wrap');r.append(s);if(vat){v.inputMode='decimal';v.value=l.vat?plain(l.vat):'';v.placeholder='TVA';v.setAttribute('aria-label','TVA pentru '+lei(l.amount)+' din '+l.date);r.append(v)}x.append(a,r);form.append(x);inputs.push([l,s,v]);
  }
  const save=button('Confirmă categoriile',()=>{const lines=[];for(const [l,s,v] of inputs){if(!s.value)continue;const c=vat?cents(v.value):0;if(!Number.isInteger(c)){err.textContent='TVA neclar la '+lei(l.amount)+' din '+l.date+'.';return}if(s.value!==l.category||c!==l.vat)lines.push({key:l.key,version:l.version,category:s.value,vat:c})}if(!lines.length){err.textContent='Nu este nimic nou de salvat.';return}void send('/pfa-register/lines',{lines},'Categoriile au fost salvate.',err,[save])},'btn');
  const acts=make('div',undefined,'flex wrap');acts.append(save);if(pages>1){const p=button('Înapoi',()=>{page--;draw()}),n=button('Înainte',()=>{page++;draw()});p.disabled=!page;n.disabled=page>=pages-1;acts.append(p,n,make('span','Pagina '+(page+1)+' din '+pages,'mini'))}
  acts.append(button('Descarcă CSV',()=>{const name=clients.find(c=>c.id===data.client)?.name||'',url=URL.createObjectURL(new Blob([pfaRegisterCSV(data,name)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='registru-pfa-'+data.period+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}));
  out.append(make('h3','Încasări și plăți'),form,err,acts);
 }
 return ()=>{gone=true;epoch++};
}
