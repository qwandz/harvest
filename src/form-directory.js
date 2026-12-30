import {ANAF_FORM_PROFILES} from './anaf-form-preflight.js';
import {ANAF_GENERATION_CATALOG} from './anaf-declaration-generation.js';
import {ANAF_VALIDATOR_CODES,ANAF_PDF_CODES,covers,periods,reviewedThrough} from './fiscal-coverage.js';
import {DECLARATION_FORMS,ANAF_CATALOG} from './declaration-forms.js';
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function formDirectory(month){
 const byCode=new Map(DECLARATION_FORMS.map(([code,name,note,url])=>[code,{code,name,note,url}]));
 const sources=new Map(ANAF_GENERATION_CATALOG.map(r=>[r.form,r]));
 const codes=new Set([...byCode.keys(),...sources.keys(),...ANAF_FORM_PROFILES.map(x=>x.form),...ANAF_VALIDATOR_CODES,...ANAF_PDF_CODES]);
 return Array.from(codes,code=>{
  const info=byCode.get(code),release=sources.get(code);
  const headers=ANAF_FORM_PROFILES.filter(x=>x.form===code&&month>=x.publishedFrom&&(!x.publishedThrough||month<=x.publishedThrough));
  return {code,name:info?.name||release?.title||'Serviciu tehnic',reference:release?.source_url||info?.url||ANAF_CATALOG,
   note:release?.note||info?.note||'Verifică formularul și instrucțiunile oficiale.',release:release?.release,
   headers:headers.map(x=>x.namespaceVersion),candidate:release?.coverage==='xml-candidate'&&covers('candidate',month),
   validator:ANAF_VALIDATOR_CODES.includes(code),pdf:ANAF_PDF_CODES.includes(code),sign:false,submit:false};
 });
}
export function coverageHTML(month){
 const range=(key,label)=>'<li><strong>'+label+'</strong> · '+periods[key].join(' – ')+' · '+(!covers(key,month)?'verificare manuală':key==='vat'&&month===reviewedThrough.slice(0,7)?'acoperire parțială':'control limitat')+'</li>';
 const rows=formDirectory(month).map(r=>{
  const modes=[r.headers.length?'Antet '+r.headers.join(', '):'',r.candidate?'XML candidat':'',r.validator?'Validator REST':'',r.pdf?'Transformare PDF':''].filter(Boolean);
  return '<details class="workflow-inner-disclosure"><summary>'+esc(r.code+' · '+r.name)+'</summary><p>'+esc(modes.join(' · ')||'Consultare și verificare manuală')+'</p><p>'+esc(r.note)+'</p><a class="linktext" target="_blank" rel="noopener noreferrer" href="'+esc(r.reference)+'">'+esc(r.release||'Consultă sursa oficială')+'</a></details>';
 }).join('');
 return '<div class="section"><p><strong>Limite pentru perioada raportată '+esc(month)+'</strong> · compară cu perioada din fișă, care poate diferi de luna de lucru.</p><ul>'+
  range('vat','TVA internă')+range('payroll','Exemplu salarial secundar')+range('candidate','XML candidat D100 și D300')+
  '</ul><p class="notice">Ultima dată fiscală verificată pentru facturi este '+reviewedThrough+'. Pentru date ulterioare verifică sursa oficială. Nu prelua automat regulile anului precedent.</p>'+
  '<p>Opțiunile indică funcțiile tehnice din Harvest. Antetul, XML-ul candidat și PDF-ul nu confirmă validarea sau depunerea. Semnarea și transmiterea sunt externe. Verifică separat data din XML, termenul legal și plata.</p>'+rows+'</div>';
}
