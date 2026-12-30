import {validDueDate,accountingDay} from './workflow.js';

export async function observeRegistry(client,date,lookup){
 if(!validDueDate(date)||date>accountingDay()||!/^\d{2,10}$/.test(client.cui))
  throw Object.assign(Error('Verifică data operațiunii și CUI.'),{status:400});
 let result;
 try{result=await lookup(client.cui,{date})}
 catch(e){
  if(e.status===400)throw e;
  return {outcome:'unavailable',vat:null,inactive:null,httpStatus:e.httpStatus??(e.status===429?429:null),message:'Registrul ANAF indisponibil pentru '+date+'. Starea firmei nu poate fi stabilită.'};
 }
 if(!result)return {outcome:'not_found',vat:null,inactive:null,httpStatus:null,message:'CUI negăsit în registrul ANAF pentru '+date+'.'};
 const bit=x=>typeof x==='boolean'?Number(x):null;
 return {outcome:'found',vat:bit(result.vat),inactive:bit(result.inactive),httpStatus:200,message:'Registrul ANAF a confirmat firma pentru '+date+'. Verificările VIES și ONRC sunt separate.'};
}
