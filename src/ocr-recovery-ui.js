import {detectFiscalKind} from './ocr-fiscal.js';
const names={invoice:'Factură',receipt:'Bon fiscal',z:'Raport Z',other:'Alt document'};
export function ocrRecoveryAdvice(text,kind,{filled=0,matched=0,flags=[]}={}){
 const evidence=detectFiscalKind(text);
 const mismatch=!!evidence.kind&&evidence.kind!==kind;
 const weak=!filled&&!matched||flags.some(x=>/Tipul documentului pare diferit|mai multe documente|Totalul nu a fost identificat|Mai multe date detectate/i.test(x));
 return {suggested:mismatch?evidence.kind:null,mixed:evidence.mixed,show:mismatch||weak||evidence.mixed,
  title:evidence.mixed?'Fotografia poate conține mai multe acte.':mismatch?'Citirea indică: '+names[evidence.kind]+'.':'Verifică tipul și zona fotografiată.',
  detail:evidence.mixed?'Decupează un singur act, apoi citește din nou. Nu folosim valori amestecate.':mismatch?'Formularul deschis este pentru '+(names[kind]||'alt tip de act')+'. Schimbă tipul dacă originalul confirmă.':'Dacă este alt tip de act, schimbă formularul. Pentru text neclar, decupează un singur act și citește din nou.'};
}
export function mountOcrRecovery(container,{advice,currentKind,canChange,canCrop,onChange,onCrop}){
 if(!advice.show)return;
 const box=document.createElement('section');box.className='ocr-recovery-action';
 const title=document.createElement('strong'),copy=document.createElement('p'),controls=document.createElement('div'),status=document.createElement('p');
 title.textContent=advice.title;copy.textContent=advice.detail;controls.className='ocr-recovery-controls';status.setAttribute('role','status');status.className='mini';
 if(canCrop){const crop=document.createElement('button');crop.type='button';crop.className='btn '+(advice.mixed?'':'secondary');crop.textContent='Decupează și recitește';crop.onclick=onCrop;controls.append(crop);}
 if(canChange){
  const label=document.createElement('label'),select=document.createElement('select'),change=document.createElement('button');label.textContent='Tipul corect al actului';select.setAttribute('aria-label','Tipul corect al actului');
  const blank=document.createElement('option');blank.value='';blank.textContent='Alege tipul';select.append(blank);
  for(const [k,v] of Object.entries(names))if(k!==currentKind){const o=document.createElement('option');o.value=k;o.textContent=v;select.append(o);}
  select.value=advice.suggested||'';change.type='button';change.className='btn '+(advice.suggested&&!advice.mixed?'':'secondary');const draw=()=>{change.disabled=!select.value;change.textContent=select.value?'Schimbă în '+names[select.value].toLocaleLowerCase('ro-RO'):'Schimbă tipul';};select.onchange=draw;draw();
  change.onclick=async()=>{if(!select.value)return;change.disabled=select.disabled=true;status.textContent='Se verifică documentul…';try{await onChange(select.value);}catch(e){status.textContent=e.message||'Tipul nu a putut fi schimbat.';}finally{select.disabled=false;draw();}};
  label.append(select);controls.append(label,change);
 }
 box.append(title,copy,controls,status);container.prepend(box);
}
