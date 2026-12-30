import {validDueDate} from './workflow.js';
// Cross-check amounts entered by the owner. Never infer tax rates or loss eligibility.
const specialVat=(event,proof)=>[
 ['date','Data evenimentului','date'],['event',event,'ref'],['status','Statut TVA la data evenimentului și referința verificării','ref'],
 ['proof',proof,'ref'],['reason','Motivarea contabilului și instrucțiunea aplicabilă','ref'],
 ['value','TVA din documentele analizate'],['reported','TVA din fișa programului']];
const withholding=[
 ['rows','Cod intern beneficiar | stat rezidență | tip venit | impozit reținut | plătit | referință rezidență','rows'],
 ['reason','Justificarea diferențelor sau confirmarea verificării','ref']];
export const comparisonFields={
 D394:[['sales','Livrări comparabile din rezumatul D394'],['reportedSales','Livrări comparabile D300'],
 ['purchases','Achiziții comparabile din rezumatul D394'],['reportedPurchases','Achiziții comparabile D300'],
 ['scope','Referință rezumat revizuit, serii, anulări și bonuri verificate','ref'],
 ['reason','Explică diferențele față de D300 sau confirmă egalitatea','ref']],
 D300:[['rows','Rând | jurnal | document | data | cotă | TVA achiziții | TVA deductibilă | ajustare | rotunjire | TVA e-TVA comparabilă','rows'],
  ['reason','Versiunea formularului, tratamentul TVA și explicația diferențelor','ref']],
 D205:withholding,D207:withholding,
 D212:[['rows','Cod intern sursă | categorie venit | sistem de impunere | venit analizat | venit în formular | referință document','rows'],
  ['cas','CAS din evidență'],['reportedCas','CAS din formular'],['cass','CASS din evidență'],['reportedCass','CASS din formular'],
  ['reason','Versiunea formularului anual și justificarea verificării titularului','ref']],
 D390:[['rows','Cod intern partener | stat | tip operațiune | bază D390 | bază comparată D300 | referință VIES','rows'],
  ['reason','Explicația comparației cu D300 și referința versiunii schemei','ref']],
 D301:specialVat('Operațiune analizată pentru decontul special','Referința documentului și motivul analizării decontului special'),
 D307:specialVat('Evenimentul care determină analiza ajustării','Referință calcul de ajustare și perioada inițială'),
 D311:specialVat('Operațiune analizată în raport cu anularea înregistrării','Referință decizie, interval analizat și documentul operațiunii'),
 D101:[
 ['result','Rezultat contabil (+ profit, − pierdere)'],['add','Ajustări în plus'],['subtract','Ajustări în minus'],
 ['loss','Pierdere fiscală efectiv utilizată, deja verificată'],['sourceResult','Rezultat după ajustări și pierderi din program'],
 ['tax','Impozit din calculul fiscal, înainte de plăți'],['paid','Plăți anterioare alocate'],['sourceBalance','Sold din program (+ datorat, − de recuperat)'],
 ['reason','Referințe și justificări pentru ajustări, pierderi și plăți','ref']],
 D112:[
 ['people','Persoane din centralizator','count'],['reportedPeople','Persoane din raportul salarial','count'],
 ['base','Total baze din centralizator'],['reportedBase','Total baze din raportul salarial'],
 ['contributions','Total contribuții din centralizator'],['reportedContributions','Total contribuții din raport'],
 ['times','Referință pontaje','ref'],['contracts','Modificări contractuale sau motivul neaplicării','ref'],
 ['leave','Absențe și concedii sau motivul neaplicării','ref'],['payroll','Referință stat și centralizator','ref']]
};
function bani(value){
 if(typeof value!=='string'||! /^-?\d{1,13}([.,]\d{1,2})?$/.test(value))throw Error('Introdu sume în lei cu cel mult două zecimale, fără separatori de mii.');
 const [whole,fraction='']=value.replace('-','').split(/[.,]/);
 return (value.startsWith('-')?-1n:1n)*BigInt(whole+fraction.padEnd(2,'0'));
}
const lei=n=>(n<0n?'−':'')+((n<0n?-n:n)/100n)+','+String((n<0n?-n:n)%100n).padStart(2,'0')+' lei';
function grouped(code,raw){
 if(typeof raw!=='string'||!raw.trim()||raw.length>2000||/[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e]/.test(raw))
  throw Error('Completează tabelul cu maximum 2.000 de caractere.');
 const buckets=new Map(),rows=raw.trim().split(/\r?\n/);
 if(rows.length>40)throw Error('Compară cel mult 40 de linii în această fișă.');
 for(const [i,line] of rows.entries()){
  const cells=line.split(/[|\t]/).map(x=>x.trim());
  if(code==='D300'){
   const [row,journal,doc,date,rate,input,deductible,adjustment,rounding,reported]=cells;
   if(cells.length!==10||cells.some(x=>!x||x.length>80||/\d{13}/.test(x))||!validDueDate(date)||
     !/^\d{1,3}([.,]\d{1,2})?%?$/.test(rate)||bani(rate.replace('%',''))>10000n)
    throw Error('Linia '+(i+1)+' necesită zece coloane, data AAAA-LL-ZZ și o cotă numerică.');
   const key=[row,journal,doc,date,rate].join(' · ');
   if(buckets.has(key))throw Error('Linie repetată pentru același document, rând și cotă. Identifică separat pozițiile.');
   const total=bani(input),eligible=bani(deductible);
   if((total>=0n&&(eligible<0n||eligible>total))||(total<0n&&(eligible>0n||eligible<total)))
    throw Error('Linia '+(i+1)+' are o valoare deductibilă incompatibilă cu TVA din achiziții. Separă ajustările.');
   buckets.set(key,{left:eligible+bani(adjustment)+bani(rounding),right:bani(reported),missing:doc==='-'||journal==='-'});
   continue;
  }
  const [alias,state,kind,amount,source,doc]=cells;
  if(cells.length!==6||cells.some(x=>!x||x.length>80||/\d{13}/.test(x))||! /^[a-z][a-z0-9_-]{0,23}$/i.test(alias)||
   (code!=='D212'&&!/^[a-z]{2}$/i.test(state)))throw Error('Linia '+(i+1)+' necesită șase coloane, cod intern începând cu o literă și referințe fără CNP. Statul se scrie cu două litere.');
  const key=[alias,state,kind].map(x=>x.toLocaleUpperCase('ro')).join(' · ');
  const item=buckets.get(key)??{left:0n,right:0n,missing:false};
  item.left+=bani(amount);item.right+=bani(source);
  item.missing ||= /^(?:-|lipsă|lipsa|nu)$/i.test(doc);
  buckets.set(key,item);
 }
 return [...buckets].map(([key,x])=>({matched:!x.missing&&x.left===x.right,
  line:key+' · '+lei(x.left)+' / '+lei(x.right)+' · diferență '+lei(x.left-x.right)+(x.missing?' · lipsește dovada':'')}));
}
export function compareDeclaration(code,period,entries){
 if(code==='D390'&&!/^20\d\d-(0[1-9]|1[0-2])$/.test(period))throw Error('Alege luna operațiunilor pentru această comparație.');
 if(!Object.hasOwn(comparisonFields,code)||!(['D101','D205','D207','D212'].includes(code)?/^20\d\d$/:/^20\d\d-(0[1-9]|1[0-2]|T[1-4])$/).test(period))throw Error('Perioadă incompatibilă cu această fișă.');
 const fields=comparisonFields[code],v={};let groups=[];
 if(!entries||Object.keys(entries).length!==fields.length)throw Error('Verifică toate câmpurile fișei.');
 for(const [key,label,type] of fields){
  const raw=entries[key];
  if(type==='rows'){groups=grouped(code,raw);continue}
  if(typeof raw!=='string'||!raw.trim()||raw.length>160||/[\x00-\x1f\u202a-\u202e]/.test(raw))throw Error('Verifică rubrica „'+label+'”.');
  if(type==='ref')continue;
  if(type==='date'){
   if(!validDueDate(raw))throw Error('Verifică data evenimentului.');
   const month=raw.slice(0,7),quarter=raw.slice(0,4)+'-T'+Math.ceil(Number(raw.slice(5,7))/3);
   if(month!==period&&quarter!==period)throw Error('Data evenimentului este în afara perioadei. Verifică separat decalajul înainte de a continua.');
   continue;
  }
  if(type==='count'&&!/^\d{1,7}$/.test(raw))throw Error('Introdu numărul întreg de persoane.');
  v[key]=type==='count'?BigInt(raw):bani(raw);
  if(v[key]<0n&&!['result','sourceResult','sourceBalance','value','reported','sales','reportedSales','purchases','reportedPurchases'].includes(key))throw Error('Valoarea trebuie să fie pozitivă sau zero pentru „'+label+'”.');
 }
 let differences,lines=[];
 if(code==='D101'){
  const adjusted=v.result+v.add-v.subtract,net=adjusted-v.loss,balance=v.tax-v.paid;
  if(v.loss>0n&&v.loss>adjusted)throw Error('Pierderea utilizată depășește rezultatul pozitiv ajustat.');
  lines=['Rezultat ajustat '+lei(adjusted),'După pierderi '+lei(net),'Sold '+lei(balance)];
  differences=[['Rezultat',net-v.sourceResult],['Sold',balance-v.sourceBalance]];
 }else if(groups.length){
  lines=groups.map(g=>g.line);
  if(code==='D300')lines.unshift('Achiziții · TVA deductibilă ajustată și rotunjită / valoarea comparabilă introdusă din e-TVA');
  differences=code==='D212'?[['CAS',v.cas-v.reportedCas],['CASS',v.cass-v.reportedCass]]:[];
 }else if(code==='D394'){
  differences=[['Livrări',v.sales-v.reportedSales],['Achiziții',v.purchases-v.reportedPurchases]];
 }else if(code!=='D112'){
  differences=[['TVA',v.value-v.reported]];
  lines=['Verifică separat aplicabilitatea formularului '+code+'.'];
 }else differences=[['Persoane',v.people-v.reportedPeople,true],['Baze',v.base-v.reportedBase],['Contribuții',v.contributions-v.reportedContributions]];
 return {period,matched:groups.every(g=>g.matched)&&differences.every(([,n])=>n===0n),lines:[...lines,...differences.map(([label,n,count])=>'Diferență · '+label+' '+(count?String(n):lei(n)))]};
}
