// Which fields read from a photo need a second look, and why. Suggestions only: nothing is changed or approved.
import {decodeOCRPasses} from './ocr-fiscal.js';
import {extractText} from './documents.js';
const NEEDED={receipt:['number','date','total'],invoice:['number','date','total','net','vat','sellerCui'],z:['number','date','total','device']};
const READ=['number','date','due','total','net','vat','cash','card','other','device'];
const flat=d=>({...Object.fromEntries(READ.map(k=>[k,d[k]])),sellerCui:d.seller?.cui});
const has=v=>v!==null&&v!==undefined&&String(v)!=='';
const cents=v=>has(v)&&Number.isFinite(Number(v))?Math.round(Number(v)*100):null;
const show=v=>typeof v==='number'?v.toLocaleString('ro-RO',{minimumFractionDigits:2,maximumFractionDigits:2}):String(v);
/** `values` are the strings now in the form; `touched` are the fields the person has already corrected or checked. */
export function uncertainFields(text,kind,values,touched=new Set()){
 const out={},add=(k,why)=>{if(!out[k])out[k]=why},wanted=NEEDED[kind];if(!wanted)return out;
 const passes=String(text||'').trim()?decodeOCRPasses(text).filter(p=>p.text.trim()).map(p=>({confidence:p.confidence,data:flat(extractText(p.text,kind,null))})):[];
 for(const k of [...READ,'sellerCui']){
  if(!Object.hasOwn(values,k)||touched.has(k))continue;
  const seen=passes.map(p=>p.data[k]).filter(has),different=[...new Set(seen.map(String))];
  if(different.length>1)add(k,'Citit diferit: '+[...new Set(seen.map(show))].slice(0,3).join(' sau ')+'.');
  else if(has(values[k])&&seen.length&&passes.length&&passes.every(p=>p.confidence!==null&&p.confidence<70))add(k,'Scris greu de citit. Compară cu poza.');
  if((k==='number'||k==='device')&&/\d[OIl]|[OIl]\d/.test(String(values[k]||'')))add(k,'Verifică dacă este cifră sau literă: 0/O, 1/I.');
 }
 for(const k of wanted)if(Object.hasOwn(values,k)&&!has(values[k]))add(k,'Necitit. Completează din poză.');
 // Sums are checked on what the form says now, so a correction clears them at once.
 const v=Object.fromEntries(['total','net','vat','cash','card','other'].map(k=>[k,cents(values[k])]));
 if(v.total!==null&&v.net!==null&&v.vat!==null&&Math.abs(v.total-v.net-v.vat)>2)for(const k of ['net','vat','total'])out[k]='Baza + TVA nu dau totalul.';
 if(kind==='receipt'&&v.total!==null&&v.vat!==null&&Math.abs(v.vat)>Math.abs(v.total)*.2+2)for(const k of ['vat','total'])out[k]='TVA este prea mare față de total.';
 const paid=['cash','card','other'].filter(k=>v[k]!==null);
 if(kind!=='invoice'&&v.total!==null&&paid.length&&Math.abs(v.total-paid.reduce((n,k)=>n+v[k],0))>2)for(const k of paid)out[k]='Plățile nu dau totalul.';
 return out;
}
const LABELS={number:'număr',date:'dată',due:'scadență',total:'total',net:'bază',vat:'TVA',cash:'numerar',card:'card',other:'alte încasări',device:'serie fiscală',sellerCui:'CUI furnizor'};
export function mountUncertain(form,{kind,text}){
 const box=document.createElement('p');box.className='ocr-uncertain';box.setAttribute('role','status');form.querySelector('.review-result-summary')?.after(box);
 const paint=()=>{
  if(!form.isConnected)return;const values={},touched=new Set();
  for(const k of Object.keys(LABELS)){const el=form.elements[k];if(!el)continue;values[k]=el.value;if(el.dataset.userTouched)touched.add(k)}
  const found=uncertainFields(text(),kind,values,touched),keys=Object.keys(LABELS).filter(k=>found[k]);
  for(const k of Object.keys(values)){
   const el=form.elements[k],id='why-'+k;let note=form.querySelector('#'+id);
   if(!found[k]){delete el.dataset.uncertain;if(note){note.remove();el.removeAttribute('aria-describedby')}continue}
   el.dataset.uncertain='1';if(!note){note=document.createElement('small');note.id=id;note.className='ocr-why';el.after(note);el.setAttribute('aria-describedby',id)}if(note.textContent!==found[k])note.textContent=found[k];
  }
  box.hidden=!keys.length;const say=keys.length?'De comparat cu poza: ':'';if(box.dataset.keys!==keys.join()){box.dataset.keys=keys.join();box.replaceChildren(say);for(const k of keys){const b=document.createElement('button');b.type='button';b.textContent=LABELS[k];b.onclick=()=>{form.elements[k].focus();form.elements[k].scrollIntoView({block:'center'})};box.append(b)}}
 };
 form.addEventListener('input',()=>queueMicrotask(paint));paint();return paint;
}
