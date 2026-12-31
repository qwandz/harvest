/** The button says what happens next, not just that something opens. */
const howMany=(n,one,many)=>n===1?one:n+(n%100>=20||n%100===0?' de ':' ')+many;
export const nextVerb=i=>i.count&&i.route==='documents'?'Verifică '+howMany(i.count,'un act','acte'):i.count&&i.route==='hub'?'Răspunde la '+howMany(i.count,'un mesaj','mesaje'):({filing:'Deschide declarația',task:'Vezi sarcina',obligation:'Vezi plata',notice:'Vezi notificarea'})[i.kind]||({hub:'Răspunde',documents:'Verifică actele',exports:'Verifică lotul',anaf:'Reautorizează ANAF',connections:'Verifică accesul'})[i.route]||'Deschide';
