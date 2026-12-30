import {validDueDate} from './workflow.js';
export const procedureSource='https://static.anaf.ro/static/10/Anaf/legislatie/Cod_Procedura_Fiscala_2023.htm';
const dateOnly=d=>d.toISOString().slice(0,10);

// Only apply art. 155(2) after the accountant explicitly confirms the scope.
// Business-day exceptions have to be checked against the official calendar.
export function decemberCandidate(nominal,closed=[]){
 if(!validDueDate(nominal)||!nominal.endsWith('-12-25'))return null;
 const d=new Date(nominal.slice(0,4)+'-12-21T00:00:00Z');
 while([0,6].includes(d.getUTCDay())||closed.includes(dateOnly(d)))d.setUTCDate(d.getUTCDate()-1);
 return dateOnly(d);
}
export function declarationSchedule(b,filing){
 if(!validDueDate(filing)||!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==6||
  !['nominal','payment','target','scope','closed','basis'].every(k=>Object.hasOwn(b,k))||
  ![b.nominal,b.payment,b.target].every(x=>x===null||validDueDate(x))||
  !['manual','filing','payment','both','exception'].includes(b.scope)||
  typeof b.basis!=='string'||b.basis.length>180||/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(b.basis)||
  !Array.isArray(b.closed)||b.closed.length>31||b.closed.some(x=>!validDueDate(x)))throw Error('Date sau temei nevalide.');
 if(b.target&&b.target>filing)throw Error('Ținta internă de depunere depășește termenul verificat.');
 const special=['filing','payment','both'].includes(b.scope);
 if(b.scope!=='manual'&&!b.basis.trim())throw Error('Indică actul, articolul și sursa verificată.');
 if(!special&&b.closed.length)throw Error('Zilele suplimentare se folosesc numai pentru regula din decembrie.');
 if(special){
  const candidate=decemberCandidate(b.nominal,b.closed);
  if(!candidate||b.closed.some(x=>x.slice(0,7)!==b.nominal.slice(0,7))||candidate.slice(0,7)!==b.nominal.slice(0,7))throw Error('Verifică data nominală de 25 decembrie și calendarul.');
  if((b.scope!=='payment'&&candidate!==filing)||(b.scope!=='filing'&&candidate!==b.payment))throw Error('Verifică termenul propus de regula din decembrie · '+candidate+'. Pentru derogare consemnează temeiul separat.');
 }
 return {...b,basis:b.basis.trim(),filing};
}
