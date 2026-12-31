// The same five answers everywhere: done, something to do, or not known yet. Unknown is never shown as done.
const n=(x,one,many)=>x===1?'1 '+one:x+(x%100>=20||x%100===0&&x?' de ':' ')+many;
export function pathStages(r,items=[]){
 const mine=items.filter(i=>i.client_id===r.id),check=mine.find(i=>i.state==='check'),batch=['teach','clean'].find(s=>mine.some(i=>i.state===s)),ready=mine.some(i=>i.state==='ready');
 return [
  {id:'acte',label:'Acte',...(r.asked?{state:'todo',count:r.asked,text:n(r.asked,'cerere fără răspuns','cereri fără răspuns'),act:'client-hub:'+r.id}:r.docs?{state:'done',text:n(r.docs,'act primit','acte primite'),act:'client-docs:'+r.id}:{state:'unknown',text:'niciun act în lună',act:'client-intake:'+r.id})},
  {id:'verificare',label:'Verificare',...(r.review?{state:'todo',count:r.review,text:n(r.review,'act de verificat','acte de verificat'),...(check?{act:'review:'+check.id}:batch?{step:batch}:{act:'review:'+r.first_review})}:r.docs?{state:'done',text:'actele primite sunt verificate',act:'client-docs:'+r.id}:{state:'unknown',text:'nimic de verificat încă',act:'client-docs:'+r.id})},
  {id:'banca',label:'Bancă',...(r.bank_open?{state:'todo',count:r.bank_open,text:n(r.bank_open,'tranzacție neasociată','tranzacții neasociate'),act:'client-bank:'+r.id,statement:r.first_bank}:r.bank_rows?{state:'done',text:'toate tranzacțiile sunt asociate',act:'client-bank:'+r.id}:{state:'unknown',text:'niciun extras în lună',act:'client-bank:'+r.id})},
  {id:'declaratii',label:'Declarații',act:'client-declarations:'+r.id,...(r.decl_open?{state:'todo',count:r.decl_open,urgent:!!r.decl_late,text:n(r.decl_open,'declarație deschisă','declarații deschise')+(r.decl_late?', '+r.decl_late+' cu termen depășit sau respinse':'')}:r.decl?{state:'done',text:'declarații încheiate'}:{state:'unknown',text:'declarații nestabilite'})},
  {id:'predare',label:'Predare',...(r.approved?{state:'todo',count:r.approved,text:n(r.approved,'factură nepredată','facturi nepredate'),...(ready?{step:'ready'}:check?{act:'review:'+check.id}:{act:'client-docs:'+r.id})}:r.exported?{state:'done',text:n(r.exported,'act predat','acte predate'),act:'client-docs:'+r.id}:{state:'unknown',text:'nimic de predat încă',act:'client-docs:'+r.id})}
 ];
}
