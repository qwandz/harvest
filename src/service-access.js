// Describes what to check before activation. Never derive access from the catalogue.
const flows={
 anaf:'Firma, intervalul și mesajele RO e-Factura. Verifică mandatul pentru fiecare CUI.',
 saga:'Firma și datele contabile aferente operațiunii selectate. Separă consultarea de transmiterea facturilor.',
 'saga-desktop':'Fișier XML exportat pentru import manual. Verifică versiunea C sau PS și firma în programul de destinație.',
 'provider-fgo':'Verificarea firmei și citirea facturilor. Balanța și soldurile se verifică separat.',
 'fgo-reports':'Rapoarte de balanță și solduri. Accesul la facturi nu confirmă permisiunea pentru rapoarte.',
 'provider-smartbill':'Date de facturare și gestiune din ediția selectată. Tokenul nu confirmă acces la SmartBill Conta.',
 'provider-smartbill-conta':'Fișier contabil autorizat din Conta. Nu introduce tokenul de Facturare.',
 'provider-oblio':'Identitatea firmei și datele consultate. Confirmă seria și CUI înainte de folosirea documentelor.',
 sorted:'Asocierea firmei cu gestiunea și, doar dacă este activat, schimbul de date de stoc.',
 etransport:'CUI și răspunsul serviciului de consultare în mediul selectat. Nu confirmă transmiterea unei declarații.',
 etva:'Inspecție locală a fișierului selectat. Nu autorizează SPV.',
 validator:'XML-ul ales pentru verificare. Verifică mediul și destinatarul înainte de trimitere.',
 bank:'Tranzacțiile din extrasul ales pentru reconciliere. Fără inițiere de plăți.',
 mail:'Mesaje și atașamente din fluxul ales. Verifică destinatarii redirecționării și permisiunile căsuței.',
 public:'Identificatorul și data pentru consultarea registrului selectat.',
 vies:'Identificatorul TVA și statul membru pentru consultare.',
 bnr:'Cursuri publice. Nu necesită datele clienților.',
};
export function accessFacts(service){
 const file=['files','bank'].includes(service.action)||service.id==='saga-desktop';
 const guide=['guide','funding','fiscal','reges','spv','saft'].includes(service.action);
 const publicRead=['public','vies','bnr'].includes(service.action);
 const key=['vendor','fgo-reports','saga'].includes(service.action);
 const data=flows[service.id]||(file?'Numai fișierul ales. Verifică ediția, formatul și câmpurile înainte de import.':'Consultă pașii înainte de a selecta date. Deschiderea ghidului nu transmite un dosar.');
 const revoke=file?'Oprește schimbul de fișiere. Revizuiește separat copiile deja transferate.':
  guide||publicRead||['validator','etva'].includes(service.action)?'Ghidul nu acordă acces permanent. Revizuiește separat mandatele din portal.':
  service.id==='sorted'?'Dezactivează asocierea și verifică oprirea transferurilor în ambele aplicații.':
  service.id==='mail'?'Oprește redirecționarea sau retrage autorizarea Microsoft 365 și verifică regulile căsuței.':
  key?'Revocă sau rotește cheia la furnizor și elimină configurația veche din cabinet.':
  'Retrage autorizarea la furnizor și deconectează serviciul în cabinet.';
 return [['Ediție și metodă',service.name+' · '+service.mode],['Abonament și costuri','Verifică la furnizor înainte de activare.'],['Date și limite',data],['Oprirea accesului',revoke]];
}
