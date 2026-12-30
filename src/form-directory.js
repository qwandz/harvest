import {releaseFor} from './anaf-releases.js';
import {ANAF_FORM_PROFILES} from './anaf-form-preflight.js';
import {ANAF_GENERATION_CATALOG} from './anaf-declaration-generation.js';
import {ANAF_VALIDATOR_CODES,ANAF_PDF_CODES,covers,periods,reviewedThrough} from './fiscal-coverage.js';
import {DECLARATION_FORMS,ANAF_CATALOG} from './declaration-forms.js';
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const supplementary=[
 ['D107','Beneficiari ai sponsorizărilor și mecenatului','107'],
 ['D177','Cerere de redirecționare a impozitului','177'],
 ['D230','Destinația unei părți din impozitul anual','230'],
 ['D318','Cerere de rambursare TVA','318'],
 ['D398','Declarație specială TVA','398'],
 ['D010','Înregistrare fiscală pentru persoane juridice și alte entități'],
 ['D070','Înregistrare fiscală pentru activități independente'],
 ['S1046','Declarație de inactivitate']
];
const annualCode=code=>/^S100[2345]$/.test(code);
export function annualPackage(code,year,entity){
 if(!annualCode(code))return null;
 const manual=note=>({reference:ANAF_CATALOG,note,available:false});
 if(year!=='2025')return manual('Pachet neconfirmat pentru acest exercițiu. Introdu anul în format AAAA și verifică sursa actuală.');
 if(entity!=='calendar-reviewed')return manual('Verifică încadrarea entității la pct. 1.1 din anexa 1 la OMF 2036/2025 și exercițiul calendaristic 2025.');
 if(code==='S1004')return manual('S1004 nu figurează printre variantele disponibile în avertismentul ANAF pentru pachetul 2025.');
 return {reference:'https://static.anaf.ro/static/10/Anaf/Declaratii_R/1002_5_2025.html',available:true,
  note:code+' · referință pentru exercițiul calendaristic 2025. Verifică încă o dată varianta și canalul înainte de utilizare.'};
}
export function formDirectory(month,entity=''){
 const byCode=new Map(DECLARATION_FORMS.map(([code,name,note,url])=>[code,{code,name,note,url}]));
 for(const [code,name,file] of supplementary)byCode.set(code,{code,name,
  note:'Inventar pentru consultare. Confirmă anul, versiunea, situația entității și canalul înainte de utilizare. Nicio obligație generată.',
  url:file?'https://static.anaf.ro/static/10/Anaf/Declaratii_R/'+file+'.html':ANAF_CATALOG});
 const sources=new Map(ANAF_GENERATION_CATALOG.map(r=>[r.form,r]));
 const codes=new Set([...byCode.keys(),...sources.keys(),...ANAF_FORM_PROFILES.map(x=>x.form),...ANAF_VALIDATOR_CODES,...ANAF_PDF_CODES]);
 return Array.from(codes,code=>{
  const info=byCode.get(code),annual=annualPackage(code,month,entity),release=annual?null:sources.get(code),bundle=releaseFor(code,month);
  const headers=ANAF_FORM_PROFILES.filter(x=>x.form===code&&month>=x.publishedFrom&&(!x.publishedThrough||month<=x.publishedThrough));
  return {code,bundle,name:info?.name||release?.title||'Serviciu tehnic',reference:annual?.reference||release?.source_url||info?.url||ANAF_CATALOG,
   note:annual?.note||release?.note||info?.note||'Verifică formularul și instrucțiunile oficiale.',release:release?.release,
   headers:headers.map(x=>x.namespaceVersion),candidate:!!bundle&&release?.coverage==='xml-candidate'&&covers('candidate',month),
   validator:ANAF_VALIDATOR_CODES.includes(code),pdf:ANAF_PDF_CODES.includes(code),sign:false,submit:false,
   consult:true,track:DECLARATION_FORMS.some(f=>f[0]===code),validatorVersion:bundle?.links[1].href.split('/').at(-1)||null,channel:'extern'};
 });
}
export function coverageHTML(month){
 const range=(key,label)=>'<li><strong>'+label+'</strong> · '+periods[key].join(' – ')+' · '+(!covers(key,month)?'verificare manuală':key==='vat'&&month===reviewedThrough.slice(0,7)?'acoperire parțială':'control limitat')+'</li>';
 const rows=formDirectory(month).map(r=>{
  const modes=[r.headers.length?'Antet '+r.headers.join(', '):'',r.candidate?'XML candidat':'',r.validator?'Validator REST':'',r.pdf?'Transformare PDF':'',r.track?'Urmărire și recipisă':'','Semnare și depunere în afara Harvest'].filter(Boolean);
  const b=r.bundle;
  const artifacts=b?'<p>'+esc(b.order)+' · '+b.from+' – '+b.through+' · Publicare / actualizare software · '+b.softwareDate+'</p><div class="flex">'+b.links.map(l=>'<a class="btn secondary small" href="'+esc(l.href)+'" rel="noopener noreferrer" target="_blank">'+l.label+'</a>').join('')+'</div><p class="mini">Versiune indexată · '+esc(b.id)+' · '+esc(b.links[1].href.split('/').at(-1))+'. Verifică versiunea curentă pe pagina ANAF înainte de utilizare.</p>':'<p class="mini">Verifică manual pachetul pentru perioada raportată.</p>';
  return '<details class="workflow-inner-disclosure"><summary>'+esc(r.code+' · '+r.name)+'</summary><p>'+esc(modes.join(' · ')||'Consultare și verificare manuală')+'</p><p>'+esc(r.note)+'</p>'+artifacts+'<a class="linktext" target="_blank" rel="noopener noreferrer" href="'+esc(r.reference)+'">'+esc(b?'Pagina oficială ANAF':r.release||'Consultă sursa oficială')+'</a></details>';
 }).join('');
 return '<div class="section"><p><strong>Limite pentru perioada raportată '+esc(month)+'</strong> · compară cu perioada din fișă, care poate diferi de luna de lucru.</p><ul>'+
  range('vat','TVA internă')+range('payroll','Exemplu salarial secundar')+range('candidate','XML candidat D100 și D300')+
  '</ul><p class="notice">Ultima dată fiscală verificată pentru facturi este '+reviewedThrough+'. Pentru date ulterioare verifică sursa oficială. Nu prelua automat regulile anului precedent.</p>'+
  '<p>Opțiunile indică funcțiile tehnice din Harvest. Antetul, XML-ul candidat și PDF-ul nu confirmă validarea sau depunerea. Semnarea și transmiterea sunt externe. Verifică separat data din XML, termenul legal și plata.</p>'+rows+'</div>';
}
