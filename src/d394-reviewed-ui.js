import {invoiceSeries} from './d394-series.js';
import {prepFlow} from './fiscal-prep-flow-ui.js';
import {privateCsvCell} from './reviewed-invoice-csv.js';
const evidenceCents=v=>{if(typeof v!=='string'||!/^\d{1,13}(?:[.,]\d{1,2})?$/.test(v))return null;const [a,b='']=v.split(/[.,]/);const n=Number(a)*100+Number(b.padEnd(2,'0'));return Number.isSafeInteger(n)?n:null};
const E=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const B=(text,fn,cls='btn secondary')=>{const e=E('button',text,cls);e.type='button';e.onclick=fn;return e};
const fmt=n=>Number.isSafeInteger(n)?(n<0?'−':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0'):'—';
const direction=d=>d==='sale'?'Livrări (L)':'Achiziții (A)';
const confirmed=(label,input)=>{const l=E('label',undefined,'fd-confirm');l.append(input,E('span',label));return l};
const checkbox=()=>{const x=E('input');x.type='checkbox';return x};
const field=(label)=>{const x=E('input');x.type='text';x.inputMode='decimal';x.maxLength=16;const l=E('label',label,'fd-field');l.append(x);return {l,x}};
export function d394CSV(data){
 if(data?.official_validation!=='not_run'||!data.review||!Array.isArray(data.review.rows))throw Error('Rezumatul nu este disponibil.');
 const headers=['Evidență internă D394 — valori în RON, nu declarație','CUI firmă','Fișă','Revizie','Perioadă','Amprentă sursă','Lot parțial','Facturi neconfirmate','Facturi excluse','Sens','Partener TVA confirmat manual (tip 1)','Cotă %','Nr facturi distincte în grup','Bază înscrisă','TVA înscrisă','Nr control independent','Bază control','TVA control','Stare comparație','ID documente'];
 const rows=data.review.rows.map(r=>['Revizuire locală',data.client?.cui,data.record,data.revision,data.report_period,data.source_hash,data.review.partial?'Da':'Nu',data.review.unconfirmed_count,data.review.excluded_count,direction(r.direction),r.party_id,r.rate,r.local?.count??'',fmt(r.local?.net_cents),fmt(r.local?.vat_cents),r.control?.count??'',fmt(r.control?.net_cents),fmt(r.control?.vat_cents),r.comparison,r.local?.source_ids.join(' ')??'']);
 return '\uFEFF'+[headers,...rows].map(r=>r.map(privateCsvCell).join(';')).join('\r\n')+'\r\n';
}
export function mountD394Reviewed(root,{client,record,post}){
 let alive=true,busy=false,preview=null,selected=[],last=null;
 const context={client,record:record.id,revision:record.revision,confirm:true};
 const title=E('h3','D394 · facturi pe partener și cotă TVA');
 const desc=E('p','Pregătește baza și TVA înscrise în facturile aprobate, pe cote și parteneri. Confirmi fiecare document înainte de agregare.','muted');
 const status=E('p','','fd-status');status.setAttribute('role','status');
 const flow=E('div'),showFlow=(n,h)=>{flow.innerHTML=prepFlow({steps:['Încarcă facturile','Confirmă selecția','Revizuiește grupurile'],current:n,hint:h,context:record.report_period})};showFlow(0,'Încarcă numai facturile aprobate ale perioadei selectate.');const body=E('div'),load=B('Încarcă facturile aprobate',loadPreview,'btn');
 root.replaceChildren(title,flow,desc,E('p','Numai facturi normale, pozitive în RON, cu parteneri înregistrați în scopuri de TVA în România (tip 1). Nu se deduce statutul TVA din CUI. Nu se generează XML oficial.','fd-note'),load,status,body);
 const valid=x=>x?.client?.id===client&&x.record===record.id&&x.revision===record.revision&&x.report_period===record.report_period&&x.official_validation==='not_run'&&/^[a-f0-9]{64}$/.test(x.source_hash||'');
 const current=()=>alive&&root.isConnected;
 async function operation(fn){if(busy||!current())return;busy=true;load.disabled=true;for(const el of body.querySelectorAll('button,input'))el.disabled=true;status.textContent='Se verifică sursele actuale…';try{await fn();if(current())status.textContent=''}catch(e){if(current()){status.textContent=(e.message||'Operațiunea nu a reușit.')+' Reîncarcă facturile înainte de o nouă confirmare.';body.replaceChildren();preview=null;last=null;selected=[]}}finally{busy=false;if(current()){load.disabled=false;for(const el of body.querySelectorAll('button,input'))el.disabled=false}}}
 function loadPreview(){return operation(async()=>{
  const x=await post('/fiscal-dossier/d394-preview',context);if(!current())return;
  if(!valid(x)||!x.preview||!Array.isArray(x.preview.candidates)||!Array.isArray(x.preview.exceptions))throw Error('Lotul nu corespunde fișei selectate.');
  preview=x;selected=[];last=null;showFlow(1,'Confirmă individual facturile aplicabile înainte de agregare.');
  const p=x.preview;body.replaceChildren(E('h4','Interval: '+x.range.from+' — '+x.range.to));
  if(p.over_limit){body.append(E('p','Lotul depășește limita de 500 de facturi sau 10.000 de linii. Nu se afișează subtotaluri parțiale.','fd-note'));return;}
  body.append(E('p',p.candidates.length+' facturi pentru clasificare · '+p.exceptions.length+' excepții','fd-note'));
  const links=E('p');const link=E('a','Anexa oficială ANAF (15.09.2025) ↗');link.href='https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/structD394_15092025.pdf';link.target='_blank';link.rel='noopener noreferrer';links.append(link);body.append(links);
  const checks=[];
  for(const r of p.candidates){
   const card=E('article',undefined,'fd-ref'),check=checkbox();
   card.append(E('h4',String(r.number||'Factură')+' · '+r.date),E('p',direction(r.direction)+' · '+r.party_id,'mini'));
   for(const rate of r.rates)card.append(E('p',rate.rate+'% · Bază '+fmt(rate.net_cents)+' lei · TVA '+fmt(rate.vat_cents)+' lei','mini'));
   card.append(confirmed('Confirm că documentul este o factură normală, fără regim special, iar partenerul era înregistrat în scopuri TVA în România și operațiunea aparține perioadei declarate.',check));checks.push([r.id,check]);body.append(card);
  }
  if(p.exceptions.length){
   const section=E('details');section.append(E('summary','Vezi '+p.exceptions.length+' facturi excluse din acest lot'));
   for(const r of p.exceptions)section.append(E('p',(r.number||r.id)+' · '+(r.date||'Dată necunoscută')+' — '+r.reasons.join(' '),'fd-note'));
   body.append(section);
  }
  if(checks.length)body.append(B('Agregă facturile confirmate',()=>{
   const ids=checks.filter(([,x])=>x.checked).map(([id])=>id);
   if(!ids.length){status.textContent='Bifează cel puțin o factură după verificare.';return}
   selected=ids;return review(null);
  },'btn'));else body.append(E('p','Nu există facturi eligibile pentru această selecție; nu rezultă că nu există obligații.','fd-note'));
 })}
 function review(control){return operation(async()=>{
  const x=await post('/fiscal-dossier/d394-review',{...context,source_hash:preview.source_hash,selected,normal_vat_confirmed:true,control});
  if(!current())return;if(!valid(x)||x.source_hash!==preview.source_hash||!x.review||!Array.isArray(x.review.rows))throw Error('Rezultatul nu corespunde selecției.');
  last=x;showFlow(2,'Verifică grupurile și, opțional, confruntă valorile cu evidența independentă.');const r=x.review;body.replaceChildren(E('h4','Rezumat verificat manual · '+record.report_period),E('p',r.confirmed_count+' facturi confirmate · '+r.unconfirmed_count+' neconfirmate · '+r.excluded_count+' excluse','fd-note'),E('p',r.partial?'Lot parțial: diferențele față de un control complet nu se calculează.':'Lot local fără excluderi în această selecție; nu certifică integralitatea raportării fiscale.','fd-note'));
  const series=E('details'),cancelled=E('textarea'),receipts=E('textarea'),out=E('div');
  out.setAttribute('aria-live','polite');
  series.append(E('summary','Serii, anulări și bonuri · verificare locală'),E('p','Numai livrările confirmate. Golurile din selecție nu dovedesc lipsa unei facturi. Notele se pierd la recalcularea grupurilor sau la ieșire. Nu se modifică totalurile.','fd-note'));
  for(const [control,title] of [[cancelled,'Numere anulate, unul pe linie'],[receipts,'Factură | identificator unic bon, o pereche pe linie']]){
   const label=E('label',title,'fd-field');control.maxLength=4000;control.rows=3;label.append(control);series.append(label);
  }
  function inspectSeries(){
   const x=invoiceSeries(preview.preview.candidates,selected,cancelled.value,receipts.value);
   out.replaceChildren(E('p','Facturi cu bon asociat · '+x.pairs+' · verifică să nu dublezi încasările din Z.'));
   for(const line of x.summary)out.append(E('p',line));
   for(const issue of x.issues)out.append(E('p',issue,'fd-note'));
  }
  series.append(out);body.append(series);series.addEventListener('input',inspectSeries);inspectSeries();
  const inputs=[];
  for(const g of r.rows){
   const card=E('article',undefined,'fd-ref');card.append(E('h4',direction(g.direction)+' · '+g.party_id+' · '+g.rate+'%'));
   if(g.local)card.append(E('p',g.local.count+' facturi distincte în grup · Bază '+fmt(g.local.net_cents)+' lei · TVA '+fmt(g.local.vat_cents)+' lei'));
   if(g.control)card.append(E('p','Control independent: '+g.control.count+' facturi · '+fmt(g.control.net_cents)+' / '+fmt(g.control.vat_cents)+' lei'));
   if(g.differences)card.append(E('p','Diferențe (local minus control): '+g.differences.count+' facturi · '+fmt(g.differences.net_cents)+' / '+fmt(g.differences.vat_cents)+' lei',g.comparison==='different'?'fd-note fd-warn':'fd-note'));
   const trace=E('details');trace.append(E('summary','Documente sursă'));for(const id of g.local?.source_ids||[])trace.append(E('p',id,'mini'));card.append(trace);
   if(!r.partial&&r.control_supplied===false&&r.rows.length<=500){const fields=[field('Nr. facturi din evidența independentă'),field('Bază independentă (lei)'),field('TVA independentă (lei)')];fields[0].x.inputMode='numeric';card.append(...fields.map(f=>f.l));inputs.push({g,fields});}
   body.append(card);
  }
  if(inputs.length){
   const extra=E('div');body.append(E('p','Transcrie valorile din registrul independent. Adaugă și grupurile care există în registru, dar lipsesc local.','fd-note'),extra,B('Adaugă grup din registrul independent',()=>{
    if(inputs.length>=500){status.textContent='Limita de 500 de grupuri a fost atinsă.';return}
    const card=E('article',undefined,'fd-ref'),sense=E('select'),party=field('CUI partener (fără RO)'),rt=field('Cotă TVA (%)');
    for(const [value,label] of [['sale','Livrări (L)'],['purchase','Achiziții (A)']]){const opt=E('option',label);opt.value=value;sense.append(opt)}
    const label=E('label','Sens','fd-field');label.append(sense);
    const fields=[field('Nr. facturi independente'),field('Bază independentă (lei)'),field('TVA independentă (lei)')];
    const input={g:()=>({direction:sense.value,party_id:'RO:'+party.x.value.trim(),rate:/^[0-9]{1,2}$/.test(rt.x.value)?Number(rt.x.value):NaN}),fields};inputs.push(input);
    card.append(label,party.l,rt.l,...fields.map(f=>f.l),B('Elimină grupul',()=>{inputs.splice(inputs.indexOf(input),1);card.remove()}));extra.append(card);
   }),B('Compară cu evidența independentă',()=>{
   try{const controls=inputs.map(({g,fields})=>{const [n,a,b]=fields.map(f=>f.x.value);if(!/^\d{1,3}$/.test(n)||evidenceCents(a)===null||evidenceCents(b)===null)throw Error('Completează toate câmpurile cu valorile exacte din registrul independent.');const key=typeof g==='function'?g():g;if(!/^RO:[1-9]\d{1,9}$/.test(key.party_id)||![5,9,11,19,20,21,24].includes(key.rate))throw Error('CUI sau cotă de control nevalidă.');return {direction:key.direction,party_id:key.party_id,rate:key.rate,count:Number(n),net_cents:evidenceCents(a),vat_cents:evidenceCents(b)}});return review(controls)}catch(e){status.textContent=e.message}
  },'btn'));}
  if(!r.partial&&r.rows.length>500)body.append(E('p','Mai mult de 500 de grupuri: descarcă evidența pentru comparație în registrul contabil.','fd-note'));
  body.append(B('Descarcă rezumatul CSV',()=>{const url=URL.createObjectURL(new Blob([d394CSV(last)],{type:'text/csv;charset=utf-8'}));const a=E('a');a.href=url;a.download='D394-evidenta-'+record.report_period+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}));
 })}
 return ()=>{alive=false;root.replaceChildren()};
}
