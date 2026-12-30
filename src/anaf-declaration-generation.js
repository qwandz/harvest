import {releaseFor} from './anaf-releases.js';
// Schema-constrained XML CANDIDATES. No tax assessment, signature, filing,
// certificate/authority access, or official ANAF validation. All amounts
// are accountant-reviewed whole lei, not derived from invoices.
import {D300_SCHEMA_FIELDS,D300_SCHEMA_TYPES} from './anaf-d300-generation-schema.js';
const BASE='https://static.anaf.ro/static/10/Anaf/Declaratii_R/';
const APP=BASE+'AplicatiiDec/';
import {covers} from './fiscal-coverage.js';
const CHECKED='2026-12-29';
const STALE='Sursele ANAF trebuie reverificate pentru perioada exactă; compatibilitatea completă și acceptarea DUK/ANAF nu sunt confirmate.';
const c=(form,title,page,release,coverage,note)=>Object.freeze({form,title,source_url:page.startsWith('https://')?page:BASE+page,release,coverage,note,checked_on:CHECKED});
export const ANAF_GENERATION_CATALOG=Object.freeze([
 c('D100','Obligații bugetare','100.html','OPANAF 57/19.01.2026, anexă 14.09.2026; XSD 24.02.2022 v2','xml-candidate','2026; doar modelul simplu pentru 121 (fără deduceri/reduceri), 150, 604, 605. Conflict anexă/XSD, validare DUK necesară.'),
 c('D101','Impozit pe profit','101.html','OPANAF 206/11.02.2025, formular actualizat 09.10.2026','reference','Exercițiu sfârșit ≥2024 în pagina ANAF; XSD 14.02.2025 nu se compilează (eroare sintaxă linia 115). Calcul și XML neimplementate.'),
 c('D112','Contribuții și salarii','112.html','Ordine comune distincte de la 01/2026 și 07/2026','reference','Salarizare și reguli nominale neimplementate. Fără CNP în pilot.'),
 c('D212','Declarația unică','https://www.anaf.ro/declaratii/duf','Formular web oficial; verifică perioadă și versiune','reference','Nu inferăm impozit, CAS sau CASS.'),
 c('D300','Decont TVA','300.html','OPANAF 174/2026, XSD v12 11.02.2026','xml-candidate','2026; câmpuri introduse explicit conform XSD; controale aritmetice limitate, nu calcul TVA. Anexa include atribute absente din XSD.'),
 c('D390','Operațiuni intracomunitare','390.html','OPANAF 705/2020; anexă 07.05.2024, XSD 12.02.2021 v3','reference','Conflict între XSD (cos obligatoriu, fără den_m1) și anexă (cos opțional, den_m1 obligatoriu). Fără generare.'),
 c('D394','Operațiuni naționale','394.html','Formular publicat 15.09.2025 pentru 08/2025 și ulterior','reference','XSD 17.09.2025 descărcat direct, root declaratie394, namespace v5; se compilează, fără generare.'),
 c('D406','SAF-T','406.html','OPANAF 1783/2021, XSD 08.07.2025','reference','Fără generare SAF-T oficial; necesită registru contabil complet.'),
 c('D700','Vector fiscal','700.html','OPANAF 15/09.01.2026, anexă 11.03.2026','reference','Eveniment declarat; fără generare sau depunere.'),
 c('D710','Rectificativă','710.html','Catalog ANAF și anexă D100/D710 14.09.2026','reference','Fără generare rectificative.'),
 c('A4202','AMEF taximetrie','4202.html','OPANAF 146/2018, aplicație 14.01.2019','reference','Se validează XML original din aparatul fiscal, nu se fabrică din bonuri sau OCR.'),
 c('F4109','AMEF neutilizate','4109.html','Catalog ANAF','reference','Lipsa documentelor nu dovedește neutilizarea aparatului.'),
 ...['S1002','S1003','S1004','S1005'].map(form=>c(form,'Situații financiare','1002_5_2025.html','OMF 2036/23.12.2025, exercițiu calendaristic 2025','reference','Pagina afirmă doar S1002, S1003 și S1005 se pot depune momentan. PDF cu XML și ZIP; fără generare.'))
]);
export const D100_CANDIDATE_CODES=Object.freeze([
 Object.freeze({code:'121',title:'Impozit pe veniturile microîntreprinderilor',months:Object.freeze(['03','06','09','12'])}),
 Object.freeze({code:'150',title:'Impozit pe dividende distribuite PJ'}),
 Object.freeze({code:'604',title:'Impozit pe dividende distribuite PF'}),
 Object.freeze({code:'605',title:'Impozit pe veniturile din dobânzi'})
]);
const D100_NS='mfp:anaf:dgti:d100:declaratie:v2',D300_NS='mfp:anaf:dgti:d300:declaratie:v12';
const D100_SOURCE=APP+'d100_24022022.xsd', D300_SOURCE=APP+'d300_v12_11022026.xml';
export const ANAF_GENERATION_SOURCES=Object.freeze({
 D100:Object.freeze({schema:D100_SOURCE,schema_sha256:'5dbd86cff78f90e5bfc1dcf737d89d97417648d7fa3de1d5dff56ccea2acd7a8',annex:APP+'structura_D100-D710_0126_140926.pdf'}),
 D300:Object.freeze({schema:D300_SOURCE,schema_sha256:'92d5f4bcfcc85563518957d5b23d86f79cbafb94c1a8545586128186f412aeb6',annex:APP+'structura_D300_v12.0.0_10022026.pdf'})
});
const reject=message=>{throw new Error(message)};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
function exact(x,keys,name){if(!object(x)||Object.keys(x).some(k=>!keys.includes(k)))reject('Câmpuri nepermise: '+name+'.')}
function string(v,max,label,{optional=false}={}){
 if(v===undefined&&optional)return undefined;
 if(typeof v!=='string'||!v.trim()||v!==v.trim()||[...v].length>max||/[\u0000-\u001f\u007f-\u009f\uD800-\uDFFF\uFFFE\uFFFF\u202a-\u202e\u2066-\u2069]/u.test(v)) reject('Completați corect câmpul '+label+'.');
 return v;
}
const integer=(v,min,max,label)=>{
 if(typeof v!=='string'||!/^(-?[1-9]\d*|0)$/.test(v)||v.length>24)reject('Număr întreg (șir de cifre) necesar: '+label+'.');
 const n=BigInt(v);if(n<BigInt(min)||n>BigInt(max))reject('Valoare în afara limitei: '+label+'.');return n;
};
const xmlEsc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const attributes=o=>Object.entries(o).filter(([,v])=>v!==undefined).map(([k,v])=>' '+k+'="'+xmlEsc(v)+'"').join('');
const head='<?xml version="1.0" encoding="UTF-8"?>\n';
const pad=n=>String(n).padStart(2,'0');
const checksum=s=>pad([...s].reduce((a,n)=>a+Number(n),0)%100);
function dateParts(y,m,d){
 const year=Number(y),month=Number(m),day=Number(d);
 if(year<2026||year>2027||month<1||month>12||day<1||day>31)reject('Data de evidență nu este în intervalul documentat.');
 const dt=new Date(Date.UTC(year,month-1,day));if(dt.getUTCFullYear()!==year||dt.getUTCMonth()!==month-1||dt.getUTCDate()!==day)reject('Dată de scadență invalidă.');
 return {year,month,day};
}
const evidence=(code,year,month,due)=>{const stem='10'+code+'01'+pad(month)+String(year).slice(-2)+pad(due.day)+pad(due.month)+String(due.year).slice(-2)+'0000';return stem+checksum(stem)};
function identity(input){
 if(input.reviewed!==true)reject('Confirmați explicit valorile și perioada documentului de către contabil.');
 if(!covers('candidate',input.period)||!releaseFor(input.form,input.period))reject('Generatorul acoperă numai perioadele 2026; selectați sursa exactă pentru altă perioadă.');
 const {company,declarant}=input;exact(company,['cui','name','address'],'firma');exact(declarant,['surname','givenName','role'],'declarant');
 const cui=company.cui;if(typeof cui!=='string'||!/^[1-9]\d{1,9}$/.test(cui))reject('CUI-ul firmei trebuie să conțină 2–10 cifre, fără RO.');
 const [y,m]=input.period.split('-');
 return {luna:String(Number(m)),an:y,nume_declar:string(declarant.surname,75,'nume declarant'),prenume_declar:string(declarant.givenName,75,'prenume declarant'),functie_declar:string(declarant.role,50,'funcție declarant'),cui,den:string(company.name,200,'denumire firmă'),adresa:string(company.address,1000,'adresă')};
}
function candidate(input,root,namespace,attrs,body,warnings){
 return Object.freeze({form:input.form,period:input.period,namespace,filename:input.form+'_'+input.period+'_CANDIDAT.xml',xml:head+'<'+root+attributes({xmlns:namespace,...attrs})+(body?'>'+body+'</'+root+'>':'/>')+'\n',
  source_url:ANAF_GENERATION_SOURCES[input.form].schema,validation_status:'schema-candidate-needs-official-validation',
  warnings:Object.freeze([...warnings,STALE,'Fișierul necesită validare oficială, autorizare și verificare contabilă înainte de semnare sau depunere.'])});
}
function generate100(input){
 exact(input,['form','period','reviewed','company','declarant','obligations'],'D100');
 const a=identity(input);if(!Array.isArray(input.obligations)||!input.obligations.length||input.obligations.length>D100_CANDIDATE_CODES.length)reject('Alegeți 1–4 obligații acceptate.');
 const rows=[],seen=new Set();let total=0n;
 for(const r of input.obligations){
  exact(r,['code','amount'],'obligație');
  const p=D100_CANDIDATE_CODES.find(x=>x.code===r.code);
  if(!p||seen.has(r.code))reject('Cod obligație neacceptat sau duplicat.');
  if(p.months&&!p.months.includes(input.period.slice(-2)))reject('Pentru codul 121, acceptăm doar sfârșitul trimestrului calendaristic în 2026.');
  seen.add(r.code);
  const amount=integer(r.amount,0,'999999999999999','suma datorată (lei întregi)');
  const m=Number(a.luna),y=Number(a.an);
  const due=dateParts(m===12?y+1:y,m===12?1:m+1,25);
  // ANAF annex: 25LU model (nominal date; no holiday/calendar promise);
  // model 1# 150,604,605; 121 model 9# constrained to zero deduction/reduction.
  rows.push({cod_oblig:r.code,cod_bugetar:'5503XXXXXX',scadenta:'25.'+pad(due.month)+'.'+due.year,
   nr_evid:evidence(r.code,y,m,due),suma_dat:amount.toString(),suma_ded:'0',suma_plata:amount.toString(),suma_rest:'0',
   ...(r.code==='121'?{cota:'1',suma_redu:'0'}:{})});
  total+=amount*2n;
 }
 if(total>999999999999999n)reject('Suma de control depășește limita oficială.');
 return candidate(input,'declaratie100',D100_NS,{...a,d_anulare:'0',d_dizolv:'0',d_succ:'0',totalPlata_A:total.toString()},
  rows.map(r=>'\n  <obligatie'+attributes(r)+'/>').join('')+'\n',
  ['Candidat bazat pe XSD v2 din 2022, legat de lista 2026; anexa actuală conține și câmpuri absente din XSD (de ex. bifa_impozit_minim). Nu este verificat în validatorul actual.',
   'Doar obligații inițiale simple, trimestru calendaristic pentru 121, fără deduceri, reduceri, succesiune sau dizolvare. Contabilul confirmă regimul și sumele; scadența nominală 25LU nu este calendar legal.']);
}
const LOCAL_D300_REQUIRED=new Set(['R17_2','R28_2','R29_2','R30_2','R31_2','R32_2','R33_2','R34_2','R35_2','R36_2','R37_2','R38_2','R39_2','R40_2','R41_2','R42_2']);
const IDENTITY_FIELDS=new Set(['luna','an','nume_declar','prenume_declar','functie_declar','cui','den','adresa']);
export const D300_GENERATION_FIELDS=Object.freeze(D300_SCHEMA_FIELDS.filter(([name])=>!IDENTITY_FIELDS.has(name)).map(([name,type,required])=>Object.freeze({
 name,type,required,required_for_checks:LOCAL_D300_REQUIRED.has(name)
})));
function d300Value(v,type,name){
 const t=D300_SCHEMA_TYPES[type];if(!t)reject('Tip XSD necunoscut.');
 if(t.base==='integer') {
   // nr_evid is specifically N(23), canonical no zero prefix for real evidence.
   integer(v,t.minInclusive??'-999999999999999999999999',t.maxInclusive??'999999999999999999999999',name);
 } else if(t.base==='double') {
   if(typeof v!=='string'||!/^\d{1,3}(?:\.\d{1,2})?$/.test(v)||Number(v)<0||Number(v)>100)reject('Pro-rata invalidă.');
 } else {
   string(v,Number(t.maxLength??200),name);
   if(t.pattern&&!new RegExp('^(?:'+t.pattern+')$').test(v))reject('Format invalid: '+name+'.');
 }
 if(t.enum&&!t.enum.includes(v))reject('Valoare XSD neacceptată: '+name+'.');return v;
}
function validateD300Evidence(a){
 const evidenceNo=a.nr_evid,types={L:'301',T:'302',S:'303',A:'304'};
 if(!/^10\d{21}$/.test(evidenceNo)||evidenceNo.slice(2,5)!==types[a.tip_decont]||evidenceNo.slice(5,7)!=='01'||evidenceNo.slice(7,11)!==pad(Number(a.luna))+a.an.slice(-2)||evidenceNo.slice(17,21)!=='0000'||evidenceNo.slice(21)!==checksum(evidenceNo.slice(0,21)))reject('Nr. evidență D300 nu corespunde perioadei, tipului de decont sau sumei de control.');
 const yy='20'+evidenceNo.slice(15,17),mm=evidenceNo.slice(13,15),dd=evidenceNo.slice(11,13);dateParts(yy,mm,dd);
}
function validateD300Relationships(a){
 if(a.depusReprezentant!=='0'||a.temei!=='0'||a.cuiSuccesor!==undefined)reject('Generatorul nu acoperă grup fiscal, situații speciale sau succesor.');
 if(a.bifa_interne==='1'&&['R1_1','R2_1','R3_1','R3_1_1','R4_1','R5_1','R5_2','R5_1_1','R5_1_2','R6_1','R6_2','R7_1','R7_2','R7_1_1','R7_1_2','R8_1','R8_2','R18_1','R18_2','R18_1_1','R18_1_2','R19_1','R19_2','R20_1','R20_2','R20_1_1','R20_1_2','R21_1','R21_2','R26_1_1'].some(k=>a[k]!==undefined))reject('Metoda simplificată pentru operațiuni interne nu permite aceste rânduri (V_1).');
 const m=Number(a.luna),t=a.tip_decont;
 if(t==='T'&&![2,3,5,6,8,9,11,12].includes(m)||t==='S'&&![6,12].includes(m)||t==='A'&&m!==12)reject('Tipul de decont și luna nu sunt compatibile în anexa D300.');
 if(a.banca.includes(',')||a.banca.includes('#')||a.cont.includes(',')||a.cont.includes('#'))reject('Banca și contul nu pot conține virgulă sau #.');
 // These aggregate checks are a bounded subset of the published annex.
 // Do not infer an absent number. Explicit zero means accountant-entered zero.
 const n=k=>{if(a[k]===undefined)reject('Completați explicit '+k+' pentru controlul sumelor.');return BigInt(a[k]);};
 const max0=x=>x>0n?x:0n;
 const eq=(k,v)=>{if(n(k)!==v)reject('Control aritmetic D300: '+k+' nu corespunde anexei.');};
 eq('R32_2',n('R28_2')+n('R29_2')+n('R30_2')+n('R31_2'));
 eq('R33_2',max0(n('R32_2')-n('R17_2')));eq('R34_2',max0(n('R17_2')-n('R32_2')));
 if(n('R35_2')>0n&&n('R38_2')>0n)reject('Soldurile anterioare R35_2 și R38_2 nu pot fi simultan pozitive.');
 eq('R37_2',n('R34_2')+n('R35_2')+n('R36_2'));
 eq('R40_2',n('R33_2')+n('R38_2')+n('R39_2'));
 eq('R41_2',max0(n('R37_2')-n('R40_2')));eq('R42_2',max0(n('R40_2')-n('R37_2')));
 if(a.solicit_ramb==='D'&&n('R42_2')<5000n)reject('Solicitarea de rambursare nu este compatibilă cu controlul D300 (sold sub 5000).');
}
function generate300(input){
 exact(input,['form','period','reviewed','company','declarant','fields'],'D300');
 const a=identity(input),allowed=D300_GENERATION_FIELDS.map(f=>f.name);
 exact(input.fields,allowed,'câmpuri D300');
 for(const f of D300_GENERATION_FIELDS){
  const v=input.fields[f.name];
  if(v===undefined){if(f.required)reject('Câmp XSD obligatoriu: '+f.name+'.');continue;}
  a[f.name]=d300Value(v,f.type,f.name);
 }
 validateD300Evidence(a);validateD300Relationships(a);
 return candidate(input,'declaratie300',D300_NS,a,null,
 ['Toate câmpurile sunt introduse de contabil; controlul de sumă totalPlata_A și calculul TVA nu sunt inferate din datele Harvest.',
  'XSD v12 publicat 11.02.2026 și anexa actuală nu coincid pentru unele câmpuri (de ex. R69_1, R69_2). Dacă informațiile necesare nu sunt în XSD, utilizați formularul și validatorul ANAF; nu omiteți rânduri necesare.',
  'Controalele locale sunt numai de tip XSD, nr. evidență și totaluri selectate; nu toate condițiile, regimurile fiscale sau sumele au fost validate. Fără grup fiscal, succesor sau temei special.']);
}
export function generateAnafDeclaration(input){
 if(!object(input))reject('Alegeți o declarație și completați datele.');
 if(input.form==='D100')return generate100(input);
 if(input.form==='D300')return generate300(input);
 reject('Generarea acestei declarații nu este implementată; consultați formularul ANAF.');
}
