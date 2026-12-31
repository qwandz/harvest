// One month shown with invented data, and what works with which program.
// "mode" repeats the connection catalogue of the app; a test keeps the two identical.
export const COMPATIBILITY=Object.freeze([
 ['saga-desktop','SAGA C / PS','Fișiere XML','Facturile aprobate ajung într-un folder ales de tine. Importul îl faci tu în SAGA.','Verificat cu date fictive'],
 ['saga','SAGA WEB','Cheie API · cabinet','Trimitere cu cheia cabinetului, după confirmarea ta.','Verificat cu date fictive'],
 ['anaf','ANAF RO e-Factura','OAuth · cabinet','Citește facturile firmelor la care certificatul tău are drepturi în SPV.','Cere autorizarea cabinetului'],
 ['declarations','Declarații ANAF / DUKIntegrator','Fișiere · portal','D300 se completează din facturile aprobate. Validarea, semnarea și depunerea rămân la tine.','Verificat cu date fictive'],
 ['bank','Bănci · extrase și reconciliere','Import fișiere','Extrase CSV, CAMT și MT940. Harvest nu se conectează la bancă și nu face plăți.','Verificat cu date fictive'],
 ['provider-fgo','FGO','Cheie API · citire','Previzualizează facturile emise.','Verificat cu date fictive'],
 ['provider-oblio','Oblio','Cheie API · citire','Previzualizează facturile emise.','Verificat cu date fictive'],
 ['provider-smartbill','SmartBill','Cheie API · citire','Verifică accesul și cotele TVA din cont.','Verificat cu date fictive'],
 ['provider-ciel','CIEL','Fișiere / portal','Fără conexiune directă. Lucrezi cu fișierele exportate.','Fără conexiune directă'],
 ['provider-winmentor','WinMENTOR','Fișiere / portal','Fără conexiune directă. Lucrezi cu fișierele exportate.','Fără conexiune directă']
]);
const STEPS=[
 ['camera','Clientul fotografiază bonul','Primește un link, face poza, gata.',[['Bon fiscal','Papetăria Exemplu SRL'],['Total','121,00 lei'],['TVA 21%','21,00 lei']]],
 ['check','Harvest citește, tu verifici','Câmpurile îndoielnice apar lângă poză, cu motivul.',[['Total','121,00 lei'],['TVA','De comparat cu poza'],['Stare','Așteaptă aprobarea ta']]],
 ['message','Ceri ce lipsește','O singură cerere pentru toate firmele care nu au trimis.',[['Lipsește','Extrasul bancar'],['Firme','3 selectate'],['Termen','10 ianuarie']]],
 ['calendar','Pregătești declarația','D300 pornește de la facturile aprobate. Ce este neclar apare separat.',[['D300','Decembrie 2026'],['Facturi folosite','12'],['De lămurit','1 factură']]],
 ['download','Duci luna în SAGA','Fișierul firmei ajunge în folderul ei, iar tu îl imporți.',[['Fișier','12 facturi'],['Folder','Brutăria Demo SRL'],['Import','Făcut de contabil']]]
];
export const exampleHTML=ic=>'<section class="market-section market-example" id="exemplu"><div class="market-section-head"><span class="market-kicker">EXEMPLU · DATE FICTIVE</span><h2>O lună la Brutăria Demo SRL.</h2><p>De la primul bon până la SAGA, în cinci pași.</p></div><ol class="market-example-steps">'+STEPS.map(([icon,title,text,rows],i)=>'<li data-market-reveal><div><span class="market-icon">'+ic(icon)+'</span><h3>'+(i+1)+'. '+title+'</h3><p>'+text+'</p></div><dl aria-label="Exemplu fictiv">'+rows.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl></li>').join('')+'</ol></section>';
export const compatibilityHTML=()=>'<section class="market-section market-compat" id="compatibilitate"><div class="market-section-head"><span class="market-kicker">COMPATIBILITATE ȘI LIMITE</span><h2>Ce merge cu programele tale.</h2><p>Harvest este în pilot. „Verificat cu date fictive” înseamnă că nu a fost confirmat încă pe un cont real.</p></div><ul>'+COMPATIBILITY.map(([,name,mode,text,stage])=>'<li><div><b>'+name+'</b><small>'+mode+'</small></div><p>'+text+'</p><span class="market-stage">'+stage+'</span></li>').join('')+'</ul><p class="market-limits"><b>Ce nu face Harvest:</b> nu depune declarații, nu emite facturi, nu face plăți și nu înlocuiește contabilul.</p></section>';
