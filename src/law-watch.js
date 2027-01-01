// Law changes read in the official text and explained for accountants. Kept by the daily law watch together with docs/LEGISLATIE.md.
// Only adopted acts. `until` is the last day the change stays on the news page and in notifications.
const ANAF='https://static.anaf.ro/static/10/Anaf/legislatie/';
export const LAWS=Object.freeze([
 {id:'oug54-2026-efactura',act:'OUG 54/2026, art. 12',url:ANAF+'OUG_54_2026.pdf',title:'Firma care nu trimite facturi prin e-Factura poate deveni inactivă',from:'2026-12-19',until:'2027-03-31',
  who:'Firmele obligate să folosească RO e-Factura',means:'Dacă a emis facturi și nu a transmis niciuna în ultimele 3 luni consecutive, ANAF o notifică, iar după 5 zile o poate declara inactivă.',todo:'Verifică firmele care emit facturi în afara e-Factura.'},
 {id:'oug54-2026-salariu',act:'OUG 54/2026, art. 60',url:ANAF+'OUG_54_2026.pdf',title:'Salariul minim: 200 lei pe lună fără impozit și contribuții',from:'2027-01-01',until:'2027-03-31',
  who:'Salariații cu normă întreagă, la funcția de bază, plătiți cu salariul minim',means:'200 lei pe lună în ianuarie–iunie 2027, pentru venit brut de cel mult 4.600 lei; 100 lei pe lună în iulie–decembrie, pentru cel mult 4.800 lei. Suma scade dacă luna nu este lucrată integral.',todo:'Verifică actualizarea programului de salarizare înainte de statele din ianuarie.'},
 {id:'cf-282-2027',act:'Codul fiscal, art. 282',url:ANAF+'Cod_fiscal_norme_2023.htm',title:'Plafonul pentru TVA la încasare crește la 5.500.000 lei',from:'2027-01-01',until:'2027-03-31',
  who:'Firmele care aplică sau vor să aplice TVA la încasare',means:'Până la 31 decembrie 2026 plafonul este 5.000.000 lei.',todo:'Verifică firmele cu cifra de afaceri apropiată de plafon.'},
 {id:'oug52-2026-taxare',act:'OUG 52/2026, art. I',url:ANAF+'OUG_52_2026.pdf',title:'Taxarea inversă se prelungește până la 31 decembrie 2030',from:'2026-12-11',until:'2027-02-28',
  who:'Plătitorii de TVA cu bunuri de la art. 331 alin. (2) lit. c)–f) și i)–l)',means:'Regula rămâne aceeași; se schimbă numai data până la care se aplică.',todo:''},
 {id:'oug8-2026-bonificatie',act:'OUG 8/2026, art. 7',url:ANAF+'OUG_8_2026.pdf',title:'Bonificația de 3% din impozitul pe 2025 se folosește la plățile din 2027',from:'2026-02-25',until:'2027-03-31',
  who:'Firmele cu impozit pe profit sau pe veniturile microîntreprinderilor care au declarat și plătit la timp pentru 2025',means:'ANAF o acordă din oficiu, fără cerere, și trimite decizia în SPV. Suma nu se restituie, ci se compensează cu obligațiile fiscale. O rectificare care crește impozitul cu mai mult de 3% o anulează.',todo:'Caută decizia în SPV înainte de prima plată din 2027.'}
].map(Object.freeze));
export const currentLaws=(today,laws=LAWS)=>laws.filter(l=>today<=l.until).sort((a,b)=>b.from.localeCompare(a.from)||a.id.localeCompare(b.id));
const day=d=>d.split('-').reverse().join('.');
export const lawState=(l,today)=>(l.from>today?'Din ':'În vigoare din ')+day(l.from);
export const lawNotices=today=>currentLaws(today).map(l=>({id:'law:'+l.id,group:'news',public:true,urgent:false,title:l.title,text:l.act+' · '+lawState(l,today).toLowerCase(),route:'fiscal-news'}));
