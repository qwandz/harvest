export const LEGAL_FORMS=Object.freeze({srl:'SRL',pfa:'PFA',ong:'ONG / Asociații',cult:'Culte / Biserici',professional:'Cabinete profesionale',ii:'Întreprinderi individuale',if:'Întreprinderi familiale',other:'Alte entități',unknown:'Neclasificat'});
export const PROFILE_FIELDS=Object.freeze(['legal_form','activity','caen','registration','vat_id','phone','address']);
export const PROFILE_LIMIT=100;
const string=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
export function validateProfile(v,pilot=false){
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!PROFILE_FIELDS.includes(k)))throw Error('Câmp de profil necunoscut.');
 const out={legal_form:v.legal_form,activity:string(v.activity??'',100),caen:string(v.caen??'',90),registration:string(v.registration??'',80),vat_id:string(v.vat_id??'',16),phone:string(v.phone??'',80),address:string(v.address??'',300)};
 if(!Object.hasOwn(LEGAL_FORMS,out.legal_form)||Object.values(out).some(x=>x===null))throw Error('Verifică forma juridică și limitele câmpurilor.');
 if(out.caen&&!/^\d{4}(?:,\s*\d{4})*$/.test(out.caen))throw Error('CAEN: coduri de patru cifre, separate prin virgulă.');
 if(out.vat_id&&!/^RO\d{2,10}$/.test(out.vat_id))throw Error('Identificator TVA: prefix RO și 2–10 cifre.');
 if(out.phone&&!/^[+\d ().,;/\-]+$/.test(out.phone))throw Error('Telefon: numai numere și separatori.');
 // Never persist personal numeric identifiers or banking data in these fields.
 if(Object.values(out).some(x=>typeof x==='string'&&(/\b\d{13}\b/.test(x)||/\bRO\s*\d{2}\s*[A-Z]{4}(?:\s*[A-Z\d]){16}\b/i.test(x))))throw Error('Nu include CNP sau IBAN în profilul firmei.');
 if(pilot&&[out.registration,out.vat_id,out.phone,out.address].some(Boolean))throw Error('Datele de contact și identificatorii reali sunt rezervați cabinetelor autorizate.');
 return out;
}
