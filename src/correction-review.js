import {D100_CANDIDATE_CODES} from './anaf-declaration-generation.js';
import {releaseFor} from './anaf-releases.js';

export function correctionReview(period,code,before,after){
 const row=D100_CANDIDATE_CODES.find(x=>x.code===code);
 if(!row||!/^2026-(0[1-9]|1[0-2])$/.test(period)||!releaseFor('D100',period)||
    (row.months&&!row.months.includes(period.slice(-2))))
  return {manual:true,summary:'Verificare manuală necesară pentru codul sau perioada din afara acoperirii D100. Folosește instrucțiunile ANAF.'};
 if(![before,after].every(x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,14})$/.test(x)))
  throw Error('Completează ambele sume în lei întregi, fără spații sau separatori.');
 const change=BigInt(after)-BigInt(before);
 if(change===0n)throw Error('Sumele sunt identice. Pentru alte modificări folosește verificarea manuală.');
 return {manual:false,summary:code+' · '+period+' · '+before+' → '+after+' lei · diferență '+(change>0n?'+':'')+change+' lei'};
}
