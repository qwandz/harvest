// Funding a firm can really ask for. Every condition was read on the official page named in `source`, on `checked`.
// A programme that is not written here is not shown; the network list says who else funds firms and where to look.
// Kept current by the weekday law watch (docs/LEGISLATIE.md).
export const FUNDING_CHECKED='2027-01-01';
export const REGIONS=Object.freeze({'nord-vest':'Nord-Vest',centru:'Centru','nord-est':'Nord-Est','sud-est':'Sud-Est','sud-muntenia':'Sud-Muntenia','bucuresti-ilfov':'București-Ilfov','sud-vest':'Sud-Vest Oltenia',vest:'Vest'});
const COUNTY_LIST={'nord-vest':'Bihor|Bistrița-Năsăud|Cluj|Maramureș|Satu Mare|Sălaj',centru:'Alba|Brașov|Covasna|Harghita|Mureș|Sibiu','nord-est':'Bacău|Botoșani|Iași|Neamț|Suceava|Vaslui','sud-est':'Brăila|Buzău|Constanța|Galați|Tulcea|Vrancea','sud-muntenia':'Argeș|Călărași|Dâmbovița|Giurgiu|Ialomița|Prahova|Teleorman','bucuresti-ilfov':'București|Ilfov','sud-vest':'Dolj|Gorj|Mehedinți|Olt|Vâlcea',vest:'Arad|Caraș-Severin|Hunedoara|Timiș'};
export const COUNTIES=Object.freeze(Object.fromEntries(Object.entries(COUNTY_LIST).flatMap(([r,l])=>l.split('|').map(c=>[c,r])).sort((a,b)=>a[0].localeCompare(b[0],'ro'))));
const YESNO=[['yes','Da'],['no','Nu']];
/** What Harvest asks about a firm. Each question is asked once and only when an answer decides something. */
export const QUESTIONS=Object.freeze({
 form:{text:'Ce formă juridică are firma?',options:[['srl','SRL'],['sa','SA sau cooperativă'],['pfa','PFA'],['ii','Întreprindere individuală'],['if','Întreprindere familială'],['professional','Cabinet profesional'],['ong','ONG sau cult']]},
 county:{text:'În ce județ este sediul sau punctul de lucru?',options:Object.keys(COUNTIES).map(c=>[c,c])},
 size:{text:'Ce mărime are firma?',hint:'Cu tot cu firmele legate de ea.',options:[['micro','Micro: sub 10 angajați'],['small','Mică: 10–49 de angajați'],['medium','Mijlocie: 50–249 de angajați'],['large','Mare: peste']]},
 trouble:{text:'Este în insolvență, executare silită, dizolvare sau cu activitatea suspendată?',options:YESNO},
 hiring:{text:'Vrea să angajeze pe cineva în perioada următoare?',options:YESNO},
 staff:{text:'Are deja salariați?',options:YESNO},
 credit:{text:'Are nevoie de un credit pentru lucru sau investiții?',options:YESNO},
 equity:{text:'La ultimul bilanț, capitalurile proprii sunt pozitive?',options:[['yes','Da'],['no','Nu'],['new','Firmă nouă sau fără bilanț']]},
 fleet:{text:'Plătește carburant pentru transport, cu facturi sau card de flotă?',options:YESNO},
 digital:{text:'Investiția ar fi în digitalizare sau inovare?',options:YESNO},
 park:{text:'Are contract de concesiune pentru o parcelă într-un parc de specializare inteligentă?',options:YESNO},
 research:{text:'Are ca partener o organizație de cercetare?',options:YESNO}
});
const BUSINESS=['srl','sa','pfa','ii','if'],SME=['micro','small','medium'];
const AGENCY='Agenția județeană pentru ocuparea forței de muncă (AJOFM), în București AMOFM';
const HOW='La sediu, prin scrisoare recomandată cu confirmare de primire sau electronic, cu semnătură calificată.';
const anofm=(slug,label)=>({label,url:'https://www.anofm.ro/'+slug+'/'}),bank=(slug,label)=>({label,url:'https://www.fngcimm.ro/'+slug});
const hire=[{fact:'trouble',in:['no']},{fact:'hiring',in:['yes']}],loan=[{fact:'form',in:BUSINESS},{fact:'size',in:SME},{fact:'trouble',in:['no']},{fact:'credit',in:['yes']}];
const ID=['ci','Actul de identitate al persoanei angajate, copie'],CONTRACT=['contract','Contractul de muncă, copie certificată'],UNTIED=['legaturi','Declarația că firma nu este într-o situație care exclude subvenția (model pe pagina agenției)'];
const MONTHLY='După aprobare: până pe 25 ale lunii următoare se depun tabelul nominal, pontajul și statul de plată.';
const LOAN_FIRM=[['imm','Declarația de încadrare ca IMM, semnată'],['raspundere','Declarația pe propria răspundere a beneficiarului, semnată'],['crc','Acordul pentru consultarea Centralei Riscului de Credit, semnat'],['inregistrare','Certificatul de înregistrare al firmei']];
const LOAN_US=[['fiscal','Certificatul de atestare fiscală'],['bilant','Ultimul bilanț depus, cu recipisa'],['plan','Planul de afaceri și proiecția de încasări și plăți']];
const LOAN_WARN=['Firma nu are credite restante peste limitele băncii și nici interdicție de a emite cecuri','Banca aprobă creditul după regulile ei; garanția nu înlocuiește analiza băncii'];
const P=x=>Object.freeze({closes:null,rules:[],confirm:[],firm:[],cabinet:[],after:'',...x,checked:x.checked??FUNDING_CHECKED});
export const PROGRAMMES=Object.freeze([
 P({id:'anofm-someri',kind:'hiring',name:'Subvenție pentru angajarea unui șomer',benefit:'2.250 lei pe lună, 12 luni, pentru fiecare persoană',who:'Persoane peste 50 de ani, șomeri de lungă durată, tineri NEET sau părinți unici susținători.',rules:hire,
  confirm:['Persoana este înregistrată ca șomer la agenție înainte de angajare','Contractul este pe durată nedeterminată','Firma păstrează angajatul cel puțin 18 luni','Persoana nu a mai lucrat la firmă în ultimii 2 ani'],
  firm:[ID,CONTRACT],cabinet:[['conventie','Convenția, anexa 19 din HG 174/2002, cu anexa ei'],UNTIED],where:AGENCY,how:HOW,limit:'Convenția se încheie în cel mult 12 luni de la angajare.',after:MONTHLY,source:anofm('subventionarea-locurilor-de-munca-pentru-somerii-de-lunga-durata','ANOFM · șomeri de lungă durată')}),
 P({id:'anofm-absolventi',kind:'hiring',name:'Subvenție pentru angajarea unui absolvent',benefit:'2.250 lei pe lună, 12 luni; 18 luni pentru absolvenții cu handicap',who:'Absolvenți ai unei instituții de învățământ, fără loc de muncă la data absolvirii.',rules:hire,
  confirm:['Contractul este pe durată nedeterminată','Firma păstrează angajatul cel puțin 18 luni','Absolventul nu a mai lucrat la firmă în ultimii 2 ani, în afara vacanțelor','Postul nu a fost desființat în ultimele 6 luni','Absolventul de facultate are examenul de licență promovat'],
  firm:[ID,CONTRACT,['diploma','Actul de absolvire, copie'],['neangajat','Declarația absolventului că nu avea loc de muncă la absolvire']],cabinet:[['conventie','Convenția, anexa 15 din HG 174/2002, cu tabelul nominal'],['post','Declarația că postul nu este reînființat'],UNTIED],where:AGENCY,how:HOW,limit:'Convenția se încheie în cel mult 12 luni de la absolvire.',after:MONTHLY,source:anofm('subventionarea-locurilor-de-munca-pentru-absolventii-de-invatamant','ANOFM · absolvenți')}),
 P({id:'anofm-handicap',kind:'hiring',name:'Subvenție pentru angajarea unei persoane cu handicap',benefit:'2.250 lei pe lună, 12 luni, pentru fiecare persoană',who:'Firme care și-au îndeplinit obligația de angajare sau nu au această obligație.',rules:hire,
  confirm:['Contractul este pe durată nedeterminată','Firma păstrează angajatul pe durata cerută de lege','Postul nu s-a eliberat prin concediere sau acordul părților în ultimele 12 luni'],
  firm:[ID,CONTRACT,['certificat','Certificatul de încadrare în grad de handicap, copie']],cabinet:[['conventie','Convenția, anexa 19 din HG 174/2002, cu anexa ei'],['obligatie','Declarația privind obligația de a angaja persoane cu handicap'],UNTIED],where:AGENCY,how:HOW,limit:'Convenția se încheie în cel mult 12 luni de la angajare.',after:MONTHLY,source:anofm('subventionarea-locurilor-de-munca-pentru-persoane-cu-handicap','ANOFM · persoane cu handicap')}),
 P({id:'anofm-pensie',kind:'hiring',name:'Subvenție pentru un șomer aproape de pensie',benefit:'2.250 lei pe lună, până când persoana îndeplinește condițiile de pensie',who:'Șomeri care ajung la condițiile de pensionare în cel mult 2 ani de la angajare.',rules:hire,
  confirm:['Persoana nu îndeplinește deja condițiile pentru pensia anticipată parțială','Persoana este înregistrată ca șomer la agenție înainte de angajare','Persoana nu a mai lucrat la firmă în ultimii 2 ani'],
  firm:[ID,CONTRACT],cabinet:[['conventie','Convenția, anexa 19 din HG 174/2002, cu anexa ei'],UNTIED],where:AGENCY,how:HOW,limit:'Convenția se încheie în cel mult 12 luni de la angajare.',after:MONTHLY,source:anofm('subventionarea-locurilor-de-munca-pentru-somerii-care-in-termen-de-5-ani-de-la-data-angajarii-indeplinesc-conditiile-de-pensionare','ANOFM · aproape de pensie')}),
 P({id:'anofm-ucenicie',kind:'hiring',name:'Subvenție pentru un ucenic',benefit:'2.250 lei pe lună, pe toată durata contractului de ucenicie',who:'Firme care califică un om la locul de muncă, între 6 și 36 de luni după nivelul calificării.',rules:hire,
  confirm:['Locul vacant a fost anunțat la agenție','Firma păstrează ucenicul pe toată durata contractului; altfel restituie banii','Subvenția nu se plătește în perioada de probă'],
  firm:[ID,['contract','Contractul de ucenicie înregistrat la inspectoratul de muncă, copie']],cabinet:[['conventie','Convenția cu agenția, câte una pentru fiecare contract']],where:AGENCY,how:HOW,limit:'Se acordă în limita fondurilor; întreabă agenția înainte de angajare.',source:anofm('subventii-acordate-pentru-organizarea-de-programe-de-ucenicie','ANOFM · ucenicie')}),
 P({id:'anofm-stagiu',kind:'hiring',name:'Subvenție pentru un stagiar cu studii superioare',benefit:'2.250 lei pe lună, pe durata stagiului de 6 luni',who:'Absolvenți de facultate la primul loc de muncă în profesie.',rules:hire,
  confirm:['Contractul de stagiu se încheie odată cu contractul de muncă','Locul vacant a fost anunțat la agenție în 5 zile','Există un mentor și un program de activități'],
  firm:[['ci','Actul de identitate al stagiarului, copie'],CONTRACT,['stagiu','Contractul de stagiu, copie']],cabinet:[['conventie','Convenția, anexa 6 din HG 473/2014']],where:AGENCY,how:HOW,limit:'Convenția se încheie în 30 de zile lucrătoare de la contractul de stagiu.',source:anofm('subventii-pentru-efectuarea-stagiului-pentru-absolventii-de-invatamant-superior','ANOFM · stagii')}),
 P({id:'anofm-vacanta',kind:'hiring',name:'Stimulent pentru elevi și studenți în vacanță',benefit:'50% din indicatorul social de referință pe lună, cel mult 60 de zile lucrătoare pe an',who:'Elevi și studenți angajați numai pe perioada vacanței.',rules:hire,
  confirm:['Angajarea începe după începutul vacanței','Suma se acordă proporțional cu timpul lucrat'],
  firm:[['ci','Actul de identitate al elevului sau studentului, copie'],['adeverinta','Adeverința de elev sau student'],CONTRACT],cabinet:[['conventie','Cererea și convenția cu agenția']],where:AGENCY,how:HOW,limit:'Convenția se încheie în 30 de zile de la angajare.',after:'După aprobare: până pe 25 ale lunii următoare se depun documentele lunii.',source:anofm('subventii-pentru-incadrarea-elevilor-si-studentilor-pe-perioada-vacantelor','ANOFM · vacanțe')}),
 P({id:'anofm-formare',kind:'training',name:'Jumătate din costul cursurilor pentru angajați',benefit:'50% din costul formării, pentru cel mult 20% din angajați, o dată pe an',who:'Firme cu salariați și plan anual de formare profesională.',rules:[{fact:'trouble',in:['no']},{fact:'staff',in:['yes']}],
  confirm:['Cursul este ținut de un furnizor autorizat','Participanții rămân angajați cel puțin un an; altfel banii se restituie cu dobândă'],
  firm:[['plan','Planul anual de formare profesională'],['oferta','Oferta furnizorului de formare autorizat'],['lista','Lista angajaților care merg la curs']],cabinet:[['cerere','Cererea către agenție și numărul de salariați']],where:AGENCY,how:HOW,limit:'Întreabă agenția înainte de începerea cursului.',source:anofm('cofinantarea-programelor-de-formare-profesionala-organizate-de-angajatori','ANOFM · formare')}),
 P({id:'fng-pocidif',kind:'credit',name:'Credit garantat cu grant pentru digitalizare și inovare',benefit:'Garanție până la 80%, fără comision, și grant de cel mult 49% din creditul primit',who:'Credite de cel mult 500.000 euro, în lei. Grantul reduce creditul sau plătește dobânda.',rules:[...loan,{fact:'digital',in:['yes']}],
  confirm:['Ajutoarele de minimis primite în ultimii 3 ani, cu tot cu acesta, nu trec de 300.000 euro','Aceleași cheltuieli nu au altă finanțare publică','Creditul nu este o refinanțare',...LOAN_WARN],firm:LOAN_FIRM,cabinet:[...LOAN_US,['minimis','Lista ajutoarelor de minimis primite în ultimii 3 ani']],where:'O bancă parteneră FNGCIMM pentru PoCIDIF',how:'Banca primește dosarul și trimite cererea de garantare. Întreabă întâi dacă mai are plafon.',limit:'Fără termen publicat; se încheie când se termină plafonul.',source:bank('po-cidif/descriere-produs-de-garantare-po-cidif','FNGCIMM · PoCIDIF')}),
 P({id:'fng-centru',kind:'credit',name:'Credit garantat cu grant, regiunea Centru',benefit:'Garanție până la 80%, fără comision, și grant de cel mult 25% din creditul primit',who:'IMM-uri cu sediul sau punctul de lucru în regiunea Centru. Credite de cel mult 500.000 euro, în lei.',rules:[{region:['centru']},...loan],
  confirm:['Ajutoarele de minimis primite în ultimii 3 ani, cu tot cu acesta, nu trec de 300.000 euro','Aceleași cheltuieli nu au altă finanțare publică','Creditul nu este o refinanțare',...LOAN_WARN],firm:LOAN_FIRM,cabinet:[...LOAN_US,['minimis','Lista ajutoarelor de minimis primite în ultimii 3 ani']],where:'O bancă parteneră FNGCIMM pentru PR Centru',how:'Banca primește dosarul și trimite cererea de garantare. Întreabă întâi dacă mai are plafon.',limit:'Fără termen publicat; se încheie când se termină plafonul.',source:bank('pr-centru/descriere-program-de-garantare-pr-centru','FNGCIMM · PR Centru')}),
 P({id:'fng-garantis',kind:'credit',name:'Garanția GARANTIS IMM',benefit:'Garanție până la 80% din credit, pentru lucru sau investiții',who:'SRL, SA, PFA, II, IF și start-up-uri care nu au destule garanții pentru bancă.',rules:[...loan,{fact:'equity',in:['yes','new'],unless:['pfa','ii','if']}],
  confirm:['Nu există datorii restante la stat sau se pot stinge după regulile convenției','Nu există popriri pe conturile de la bancă','Domeniul nu este exclus: arme, jocuri de noroc, tutun, schimb valutar',...LOAN_WARN],firm:LOAN_FIRM,cabinet:LOAN_US,where:'Banca Transilvania, UniCredit, Raiffeisen sau ProCredit',how:'Banca trimite electronic toată documentația la FNGCIMM.',limit:'Permanent.',source:bank('garantis-imm','FNGCIMM · GARANTIS IMM')}),
 P({id:'fng-instant',kind:'credit',name:'Garanția Instant IMM',benefit:'Garanție de cel mult 240.000 lei, pentru un credit de cel mult 300.000 lei',who:'Firme cu istoric curat, pentru un credit mai mic și un răspuns mai rapid.',rules:[...loan,{fact:'equity',in:['yes']}],
  confirm:['Nu există popriri pe conturile de la bancă','Nu există incidente majore cu bilete la ordin în ultimele 12 luni',...LOAN_WARN],firm:LOAN_FIRM,cabinet:LOAN_US,where:'O bancă parteneră FNGCIMM',how:'Banca primește dosarul; lista băncilor este pe pagina oficială.',limit:'Permanent.',source:bank('instant-imm','FNGCIMM · Instant IMM')}),
 P({id:'fng-mobil',kind:'credit',name:'Garanția MOBIL IMM pentru carburant',benefit:'Garanție până la 80% pentru un credit de cel mult 1.000.000 lei, comision unic 2,65%',who:'Firme care plătesc carburant pentru activitatea de transport.',rules:[...loan,{fact:'fleet',in:['yes']},{fact:'equity',in:['yes']}],
  confirm:['Ultimul bilanț este depus',...LOAN_WARN],firm:LOAN_FIRM,cabinet:LOAN_US,where:'ProCredit Bank sau BCR',how:'Banca trimite documentația; aprobarea durează 24 de ore după un dosar complet.',limit:'Permanent.',source:bank('garan%C8%9Bia-mobil-imm','FNGCIMM · MOBIL IMM')}),
 P({id:'nv-132a2',kind:'investment',name:'Investiții inițiale în parcurile de specializare inteligentă',benefit:'Grant regional; procentul și plafonul sunt în ghidul apelului',who:'IMM-uri din Nord-Vest cu contract de concesiune pentru o parcelă din parc.',closes:'2027-05-31T10:00:00+03:00',rules:[{region:['nord-vest']},{fact:'form',in:['srl','sa']},{fact:'size',in:SME},{fact:'trouble',in:['no']},{fact:'park',in:['yes']}],
  confirm:['Ghidul apelului PRNV/2024/132.A.2/1 a fost citit până la capăt'],firm:[['concesiune','Contractul de concesiune a parcelei'],['oferte','Ofertele pentru echipamente și lucrări']],cabinet:[['bilant','Situațiile financiare depuse'],['fiscal','Certificatul de atestare fiscală'],['plan','Planul de afaceri'],['anexe','Anexele ghidului, completate']],where:'MySMIS, către ADR Nord-Vest',how:'Cererea de finanțare se depune electronic, cu semnătură calificată.',limit:'31 mai 2027, ora 10:00.',source:{label:'ADR Nord-Vest · apel 132.A.2',url:'https://regionordvest.ro/apel-prnv-2024-132-a-2-1-sprijinirea-dezvoltarii-unor-investitii-initiale-ale-unor-imm-uri-in-cadrul-parcurilor-de-specializare-inteligenta/'}}),
 P({id:'nv-114',kind:'investment',name:'Inovare și transfer tehnologic, în parteneriat',benefit:'Grant regional; procentul și plafonul sunt în ghidul apelului',who:'Parteneriate între o organizație de cercetare și IMM-uri, în Nord-Vest.',closes:'2027-01-18T10:00:00+02:00',rules:[{region:['nord-vest']},{fact:'form',in:['srl','sa']},{fact:'size',in:SME},{fact:'trouble',in:['no']},{fact:'research',in:['yes']}],
  confirm:['Ghidul apelului PRNV/2026/114/1 a fost citit până la capăt','Rolul firmei în parteneriat este scris în acord'],firm:[['parteneriat','Acordul de parteneriat cu organizația de cercetare']],cabinet:[['bilant','Situațiile financiare depuse'],['fiscal','Certificatul de atestare fiscală'],['plan','Planul de afaceri'],['anexe','Anexele ghidului, completate']],where:'MySMIS, către ADR Nord-Vest',how:'Cererea de finanțare se depune electronic, cu semnătură calificată.',limit:'18 ianuarie 2027, ora 10:00.',source:{label:'ADR Nord-Vest · apel 114',url:'https://regionordvest.ro/apel-prnv-2026-114-1-sprijin-pentru-ecosistemul-de-inovare-si-transfer-tehnologic/'}})
]);
const BI={label:'ADR București-Ilfov · calendarul apelurilor',url:'https://regiobucuresti-ilfov.ro/calendar-apeluri'};
/** Announced, not open. Shown apart, so nobody prepares a file for a call that has no final guide. */
export const SOON=Object.freeze([
 {name:'Proof of Concept pentru un model inovativ',opens:'ianuarie 2027',until:'2027-03-31',region:['bucuresti-ilfov'],source:BI},
 {name:'Clustere de inovare în beneficiul IMM',opens:'ianuarie 2027',until:'2027-03-31',region:['bucuresti-ilfov'],source:BI},
 {name:'Produse și procese noi sau mult îmbunătățite',opens:'aprilie 2027',until:'2027-06-30',region:['bucuresti-ilfov'],source:BI},
 {name:'Transformarea digitală avansată a IMM',opens:'mai 2027',until:'2027-06-30',region:['bucuresti-ilfov'],source:BI}
]);
const N=(name,what,region,url,read)=>Object.freeze({name,what,region,url,read});
/** Who funds firms in Romania. `read` = Harvest can read the page itself; the others refuse automatic reading and are opened by hand. */
export const NETWORK=Object.freeze([
 N('ANOFM și agențiile județene','Subvenții pentru angajări, ucenicie, stagii și cursuri','','https://www.anofm.ro/',true),
 N('FNGCIMM','Garanții pentru credite, unele combinate cu grant','','https://www.fngcimm.ro/',true),
 N('Ministerul Finanțelor','Scheme de ajutor de stat pentru investiții mari','','https://mfinante.gov.ro/scheme_noi',true),
 N('AFIR','Investiții în agricultură și mediul rural','','https://depunerepspac.afir.ro/Sesiune/Lista',true),
 N('APIA','Plăți pentru fermieri','','https://apia.org.ro/',false),
 N('Administrația Fondului pentru Mediu','Energie și mediu','','https://www.afm.ro/',false),
 N('Ministerul Economiei','Programe naționale pentru IMM și start-up','','https://economie.gov.ro/',false),
 N('Oportunități UE','Lista națională a apelurilor europene','','https://oportunitati-ue.gov.ro/',false),
 N('ADR Nord-Vest','Programul regional','nord-vest','https://regionordvest.ro/apeluri-de-proiecte/',true),
 N('ADR București-Ilfov','Programul regional','bucuresti-ilfov','https://regiobucuresti-ilfov.ro/calendar-apeluri',true),
 N('ADR Sud-Muntenia','Programul regional','sud-muntenia','https://2021-2027.adrmuntenia.ro/apeluri-de-proiecte',true),
 N('ADR Sud-Est','Programul regional','sud-est','https://www.adrse.ro/',true),
 N('ADR Centru','Programul regional','centru','https://regio.adrcentru.ro/',false),
 N('ADR Nord-Est','Programul regional','nord-est','https://www.regionordest.ro/',false),
 N('ADR Sud-Vest Oltenia','Programul regional','sud-vest','https://pr2021-2027.adroltenia.ro/',false),
 N('ADR Vest','Programul regional','vest','https://adrvest.ro/',false)
]);
const fold=s=>String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
/** The form written in the name itself: "… S.R.L.", "… P.F.A.". */
export function formFromName(name){
 const n=' '+fold(name).replace(/\./g,'').replace(/[^a-z0-9]+/g,' ').trim()+' ';
 return / (srl|srl d)(?: |$)/.test(n)?'srl':/ pfa | persoana fizica autorizata /.test(n)?'pfa':/ sa $/.test(n)?'sa':/ (ii|intreprindere individuala) /.test(n)?'ii':/ intreprindere familiala /.test(n)?'if':/ (asociatia|fundatia|parohia) /.test(n)?'ong':/ cabinet /.test(n)?'professional':'';
}
/** A county is taken from an address only when it is written as one, or is the only one named. */
export function countyFromAddress(address){
 const a=' '+fold(address).replace(/[^a-z]+/g,' ').trim()+' ';if(!a.trim())return '';
 if(/ (municipiul bucuresti|bucuresti|sectorul? \d?) /.test(a)||/ sector /.test(a))return 'București';
 const key=c=>fold(c).replace(/[^a-z]+/g,' '),all=Object.keys(COUNTIES).filter(c=>c!=='București'),said=all.filter(c=>new RegExp(' (jud|judet|judetul) '+key(c)+' ').test(a));
 if(said.length===1)return said[0];const named=all.filter(c=>a.includes(' '+key(c)+' '));return !said.length&&named.length===1?named[0]:'';
}
export const validFact=(k,v)=>Object.hasOwn(QUESTIONS,k)&&QUESTIONS[k].options.some(o=>o[0]===v);
/** no = a known condition fails; ask = the next missing answer; yes = every known condition is met. */
export function matchProgramme(p,facts,now=Date.now()){
 if(p.closes&&Date.parse(p.closes)<=now)return {state:'closed'};let ask=null;
 for(const r of p.rules){
  if(r.unless?.includes(facts.form))continue;
  const key=r.region?'county':r.fact,v=facts[key];
  if(!v){ask??=key;continue}
  if(!(r.region??r.in).includes(r.region?COUNTIES[v]:v))return {state:'no',because:key};
 }
 return ask?{state:'ask',ask}:{state:'yes'};
}
export function matchFirm(facts,now=Date.now()){
 const today=new Date(now).toISOString().slice(0,10),region=COUNTIES[facts.county],yes=[],ask=[];let hidden=0;
 for(const p of PROGRAMMES){const m=matchProgramme(p,facts,now);if(m.state==='yes')yes.push(p.id);else if(m.state==='ask')ask.push({id:p.id,ask:m.ask});else hidden++}
 // The answer that decides most programmes is asked first.
 const weight={};for(const a of ask)weight[a.ask]=(weight[a.ask]||0)+1;const order=Object.keys(QUESTIONS);
 return {yes,ask,hidden,questions:Object.keys(weight).sort((a,b)=>weight[b]-weight[a]||order.indexOf(a)-order.indexOf(b)),soon:SOON.filter(s=>region&&s.region.includes(region)&&s.until>=today)};
}
/** Advice that follows from the answers; nothing here is a promise. */
export function adviceFor(facts,ids){
 const out=[],some=k=>ids.some(id=>PROGRAMMES.find(p=>p.id===id)?.kind===k);
 if(facts.trouble==='yes')out.push('Insolvența, executarea silită sau activitatea suspendată închid aproape orice finanțare. Rezolvă întâi situația aceasta.');
 if(facts.equity==='no'&&facts.credit==='yes')out.push('Capitalurile proprii negative blochează garanțiile. Discută cu asociații cum pot fi aduse pe plus înainte de următorul bilanț.');
 if(some('hiring'))out.push('Înainte de angajare, anunță locul vacant la agenție și verifică dacă persoana este înregistrată acolo. După angajare poate fi prea târziu.');
 if(some('credit')||some('investment'))out.push('Strânge acum lista ajutoarelor de minimis din ultimii 3 ani. Plafonul este de 300.000 euro pentru firmă și firmele legate de ea.');
 if(some('investment'))out.push('Nu comanda și nu plăti nimic din proiect până nu citești în ghid de când sunt acceptate cheltuielile.');
 if(facts.hiring==='no'&&facts.credit==='no')out.push('Fără angajări și fără credit, rămân puține programe permanente. Revino aici când firma are un plan nou.');
 return out;
}
