import {LEGAL_FORMS} from './client-profiles.js';
const compact=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase().replace(/[.\s-]/g,'');
const aliases=new Map(Object.keys(LEGAL_FORMS).map(k=>[k,k]));
for(const [code,terms] of Object.entries({
 srl:['societate cu răspundere limitată'],pfa:['persoană fizică autorizată'],
 ii:['întreprindere individuală'],if:['întreprindere familială'],ong:['asociație','fundație'],
 cult:['culte','biserică'],professional:['cabinet profesional'],other:['altă entitate'],unknown:['neclasificat']
}))for(const term of terms)aliases.set(compact(term),code);
export function previewIdentity(row,raw){
 const original=String(raw.cui??'').trim();
 if(original.length<=32&&original!==row.cui&&/^(?:RO\s*)?\d{2,10}$/i.test(original))row.originalCui=original;
 if(!String(raw.form??'').trim())return;
 const key=aliases.get(compact(raw.form));
 if(!key)row.errors.push('Formă juridică nerecunoscută. Corectează coloana sau las-o necompletată.');
 else row.legal_form=key;
}
export function identityCaption(row){
 const parts=[];
 if(row.originalCui)parts.push('În fișier '+row.originalCui+' → CUI '+row.cui);
 if(row.legal_form&&Object.hasOwn(LEGAL_FORMS,row.legal_form))parts.push('Profil · '+LEGAL_FORMS[row.legal_form]);
 return parts.join(' · ');
}
