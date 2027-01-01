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
 research:{text:'Are ca partener o organizație de cercetare?',options:YESNO},
 project:{text:'Are un proiect nou: un produs, o tehnologie sau un mod nou de a produce?',hint:'Fondurile europene directe plătesc proiecte, nu activitatea obișnuită.',options:YESNO},
 domain:{text:'În ce domeniu este proiectul?',options:[['build','Construcții, fațade sau mobilă'],['agri','Agricultură'],['materials','Produse din metal, plastic, ceramică sau compozite'],['energy','Energie sau hidrogen'],['transport','Auto și transport'],['digital','Software, AI sau robotică'],['other','Alt domeniu']]},
 deep:{text:'Proiectul se bazează pe o tehnologie nouă, greu de copiat?',hint:'Nu un site, o aplicație obișnuită sau un utilaj cumpărat.',options:YESNO},
 partner:{text:'Are pentru proiect un partener din altă țară?',options:YESNO},
 women:{text:'Firma este fondată și condusă de o femeie care are cel puțin 25% din părți?',options:YESNO},
 age:{text:'De cât timp este înființată firma?',options:[['m0','Sub 6 luni'],['m6','6–12 luni'],['y1','1–3 ani'],['y3','3–5 ani'],['y5','Peste 5 ani']]},
 cyber:{text:'Vinde software sau aparate care se conectează la internet, făcute de ea?',options:YESNO},
 audit:{text:'Vrea un audit despre cum folosește energia și ce poate îmbunătăți?',options:YESNO},
 abroad:{text:'Vrea un schimb de experiență cu un antreprenor din altă țară?',options:YESNO},
 delta:{text:'Vrea o investiție în zona Deltei Dunării?',hint:'Municipiul Tulcea, Babadag, Isaccea, Măcin, Sulina și comunele din zona ITI, plus Mihai Viteazu, Istria, Săcele și Corbu din Constanța.',options:YESNO},
 ev:{text:'Vrea stații de încărcare sau vehicule electrice?',options:YESNO},
 profit:{text:'Anul trecut a avut profit din activitatea de bază (profit din exploatare)?',options:YESNO}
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
// European money asked for directly, without a Romanian ministry. Conditions read in the official portal announcement.
const portal=(id,label)=>({label:'Portalul UE · '+label,url:'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/competitive-calls-cs/'+id});
const company=[{fact:'form',in:['srl','sa']},{fact:'trouble',in:['no']},{fact:'size',in:SME}],idea=[...company,{fact:'project',in:['yes']}],field=(...d)=>[...idea,{fact:'domain',in:d}];
const EU_FIRM=[['proiect','Descrierea tehnică a proiectului: ce face nou și în ce stadiu este'],['echipa','CV-urile oamenilor care lucrează la proiect'],['buget','Cheltuielile estimate: oameni, materiale, servicii']];
const EU_US=[['ghid','Ghidul apelului, citit până la capăt'],['imm','Declarația de încadrare ca IMM'],['bilant','Situațiile financiare depuse'],['cont','Contul firmei pe platforma de depunere']];
const EU_WARN=['Cererea se depune în engleză; documentul din Harvest se traduce și se recitește înainte','Aceleași cheltuieli nu au altă finanțare publică','Firma are bani pentru partea ei și până la rambursare'];
const E=x=>P({kind:'eu',firm:EU_FIRM,cabinet:EU_US,how:'Cererea se completează online, în engleză.',...x,confirm:[...x.confirm,...EU_WARN]});
export const PROGRAMMES=Object.freeze([
 E({id:'eu-eic',name:'EIC Accelerator, pentru tehnologii de vârf',benefit:'Grant de cel mult 2,5 milioane de euro',who:'O singură firmă mică sau mijlocie, cu o tehnologie nouă care poate crea o piață.',rules:[...idea,{fact:'deep',in:['yes']}],
  confirm:['Tehnologia a fost demonstrată și este aproape de piață (TRL 6–8 pentru grant)','Firma nu are deja trei cereri respinse la acest program','Firma nu a mai primit acest grant în Horizon Europe'],firm:[['pitch','Prezentarea proiectului în 10 pagini (pitch deck)'],['video','Un film de 3 minute cu echipa'],...EU_FIRM],where:'Portalul UE Funding & Tenders',how:'Întâi o cerere scurtă, de 12 pagini, oricând. Răspunsul vine în 4–6 săptămâni; apoi se depune cererea completă.',limit:'Cererea scurtă se depune oricând.',source:{label:'Portalul UE · EIC Accelerator 2027',url:'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/HORIZON-EIC-2027-ACCELERATOR-01'}}),
 E({id:'eu-womentech',eu:'14402',name:'Women TechEU, pentru firme conduse de femei',benefit:'75.000 euro, plus mentorat',who:'Firme tehnologice tinere, fondate sau cofondate de o femeie aflată în conducere.',closes:'2027-07-08T17:00:00+02:00',rules:[...idea,{fact:'deep',in:['yes']},{fact:'women',in:['yes']},{fact:'age',in:['m6','y1','y3']}],
  confirm:['Firma a atras sub 1 milion de euro de la investitori','Tehnologia este în stadiul TRL 4–6, fără o versiune gata de vânzare','Verificarea de eligibilitate a fost cerută cu cel puțin 15 zile înainte'],where:'Platforma Women TechEU',limit:'Runde: 14 ianuarie, 1 aprilie și 8 iulie 2027, ora 17:00, Bruxelles.',source:portal('14402','Women TechEU')}),
 E({id:'eu-eurostars',eu:'15342',name:'Eurostars, proiect cu un partener din altă țară',benefit:'Procentul și suma sunt stabilite de UEFISCDI pentru firmele din România',who:'O firmă mică sau mijlocie inovativă, cu cel puțin un partener independent din altă țară Eurostars.',closes:'2027-03-04T14:00:00+01:00',rules:[...idea,{fact:'partner',in:['yes']}],
  confirm:['Firmele mici și mijlocii acoperă cel puțin jumătate din buget','Niciun partener și nicio țară nu trece de 70% din buget','Proiectul durează cel mult 36 de luni și are scop civil','UEFISCDI a confirmat condițiile pentru partenerul român'],firm:[['parteneri','Acordul sau scrisoarea partenerului din altă țară'],...EU_FIRM],where:'Platforma myEurekaProject; pentru România decide UEFISCDI',limit:'4 martie 2027, ora 14:00, Bruxelles.',source:portal('15342','Eurostars, apelul 12')}),
 E({id:'eu-mat4eu',eu:'17824',name:'MAT4EU, materiale avansate',benefit:'60.000 euro pentru un produs nou sau 33.750 euro pentru producție, cel mult 75% din costuri',who:'Producători care lucrează cu metale, polimeri, ceramică sau compozite.',closes:'2027-02-15T17:00:00+01:00',rules:[...field('materials'),{fact:'age',in:['y3','y5']}],
  confirm:['Cel puțin jumătate din venituri vin din produse proprii','Firma are bilanțuri pentru ultimii 3 ani','Proiectul costă cel puțin 80.000 euro pentru produs sau 45.000 euro pentru producție','Se depune o singură cerere, pentru una dintre cele două variante'],where:'Platforma MAT4EU',limit:'15 februarie 2027, ora 17:00.',source:portal('17824','MAT4EU')}),
 E({id:'eu-manufactergy',eu:'17949',name:'MANUFACTergy, fabrici mai curate',benefit:'Cel mult 50.000 euro pentru o firmă',who:'Producători de mobilă sau materiale de construcții care schimbă fabricația.',closes:'2027-03-12T18:00:00+01:00',rules:field('build'),
  confirm:['Firma produce, nu doar montează sau vinde','Există un studiu, un audit energetic sau un plan de tranziție semnat de un expert extern','Echipamentele nu trec de jumătate din costuri','Proiectul durează 6–12 luni'],firm:[['audit','Auditul energetic sau planul de tranziție, semnat de expert'],...EU_FIRM],where:'Formularul EUSurvey al proiectului MANUFACTergy',limit:'Se deschide pe 4 ianuarie și se închide pe 12 martie 2027, ora 18:00.',source:portal('17949','MANUFACTergy')}),
 E({id:'eu-amaltea',eu:'16881',name:'AMALTEA, fațade și clădiri',benefit:'Cel mult 100.000 euro pentru software sau 200.000 euro pentru echipamente, 70% din costuri',who:'Firme cu o soluție nouă pentru fațadele clădirilor.',closes:'2027-01-27T17:00:00+01:00',rules:field('build'),
  confirm:['Soluția privește fațada clădirii','Proiectul durează 9 luni pentru software sau 12 luni pentru echipamente'],where:'Platforma OnePass, pagina AMALTEA',limit:'27 ianuarie 2027, ora 17:00.',source:portal('16881','AMALTEA')}),
 E({id:'eu-farm360',eu:'17461',name:'FARM360TECH, tehnologie pentru agricultură',benefit:'43.000 euro, apoi încă 17.000 euro pentru cele mai bune proiecte',who:'Firme cu o tehnologie pentru ferme, testată deja în condiții reale.',closes:'2027-01-29T17:00:00+01:00',rules:field('agri'),
  confirm:['Soluția este demonstrată (TRL 6)','Echipa poate participa la instruirea din Grecia','Anexele 1–3 sunt completate'],where:'Formularul online FARM360TECH',limit:'29 ianuarie 2027, ora 17:00.',source:portal('17461','FARM360TECH')}),
 E({id:'eu-nascha',eu:'17281',name:'NASCHA, soluții cu hidrogen',benefit:'Cel mult 60.000 euro pentru o firmă sau 180.000 euro pentru un grup de trei',who:'Firme care testează sau demonstrează o soluție cu hidrogen.',closes:'2027-01-18T23:59:00+01:00',rules:field('energy'),
  confirm:['Regiunea firmei este în lista din ghidul apelului','Proiectul răspunde unei probleme din anexa 1','Proiectul durează cel mult 9 luni'],where:'Platforma indicată pe nascha.eu',limit:'18 ianuarie 2027, ora 23:59.',source:portal('17281','NASCHA')}),
 E({id:'eu-nccro',eu:'17606',name:'Servicii de securitate pentru produse digitale (NCC-RO)',benefit:'Servicii plătite 75%, ajutor între 7.500 și 45.000 euro pentru o firmă',who:'Firme din România care trebuie să respecte regulamentul european de reziliență cibernetică.',closes:'2027-02-01T17:00:00+02:00',rules:[...company,{fact:'cyber',in:['yes']}],
  confirm:['Un furnizor de securitate cibernetică depune cererea, pentru 3–5 firme','Firma plătește cel puțin 25% și TVA-ul întreg','Ajutoarele de minimis din ultimii 3 ani au loc în plafon'],firm:[['produse','Lista produselor software sau conectate la internet'],['furnizor','Acordul cu furnizorul care conduce grupul']],cabinet:[['ghid','Ghidul solicitantului, citit până la capăt'],['imm','Declarația de încadrare ca IMM'],['minimis','Lista ajutoarelor de minimis primite în ultimii 3 ani']],where:'Centrul Național de Coordonare NCC-RO',how:'Liderul grupului depune o singură cerere, cu semnătură calificată.',limit:'1 februarie 2027, ora 17:00.',source:portal('17606','NCC-RO')}),
 E({id:'eu-powerboost',eu:'13161',name:'PowerBoost, audit de inovare în energie',benefit:'2.000 euro după aprobarea raportului de audit',who:'Firme mici și mijlocii care vor să vadă unde pot folosi energia mai bine.',closes:'2027-08-31T17:00:00+02:00',rules:[...company,{fact:'audit',in:['yes']},{fact:'age',in:['y1','y3','y5']}],
  confirm:['Banii se plătesc după aprobarea raportului','Raportul se face pe modelul oficial, până la 31 octombrie 2027'],firm:[['energie','Facturile de energie și lista echipamentelor mari consumatoare']],cabinet:[['declaratie','Declarația pe onoare, cu semnătură electronică calificată'],['imm','Încadrarea ca IMM']],where:'Platforma EUSurvey, prin greengridcluster.eu',limit:'31 august 2027 sau până se termină banii.',source:portal('13161','PowerBoost')}),
 E({id:'eu-eye',name:'Erasmus pentru tineri antreprenori',benefit:'Sprijin financiar pentru șederea la un antreprenor din altă țară',who:'Antreprenori la început de drum sau cu experiență, care primesc un antreprenor nou.',rules:[{fact:'form',in:BUSINESS},{fact:'size',in:SME},{fact:'trouble',in:['no']},{fact:'abroad',in:['yes']}],
  confirm:['Antreprenorul nou are firma de cel mult 3 ani sau un plan de afaceri','Antreprenorul gazdă conduce o firmă mică sau mijlocie din altă țară participantă'],firm:[['cv','CV-ul antreprenorului'],['motivatie','Ce vrea să învețe și unde']],cabinet:[['contact','Punctul de contact ales pe pagina programului']],where:'Un punct de contact din România, prin pagina programului',limit:'Înscriere permanentă.',source:{label:'Erasmus for Young Entrepreneurs',url:'https://www.erasmus-entrepreneurs.eu/'}}),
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
 P({id:'nv-132a2',ro:'132.A.2/1',kind:'investment',name:'Investiții inițiale în parcurile de specializare inteligentă',benefit:'Grant regional; procentul și plafonul sunt în ghidul apelului',who:'IMM-uri din Nord-Vest cu contract de concesiune pentru o parcelă din parc.',closes:'2027-05-31T10:00:00+03:00',rules:[{region:['nord-vest']},{fact:'form',in:['srl','sa']},{fact:'size',in:SME},{fact:'trouble',in:['no']},{fact:'park',in:['yes']}],
  confirm:['Ghidul apelului PRNV/2024/132.A.2/1 a fost citit până la capăt'],firm:[['concesiune','Contractul de concesiune a parcelei'],['oferte','Ofertele pentru echipamente și lucrări']],cabinet:[['bilant','Situațiile financiare depuse'],['fiscal','Certificatul de atestare fiscală'],['plan','Planul de afaceri'],['anexe','Anexele ghidului, completate']],where:'MySMIS, către ADR Nord-Vest',how:'Cererea de finanțare se depune electronic, cu semnătură calificată.',limit:'31 mai 2027, ora 10:00.',source:{label:'ADR Nord-Vest · apel 132.A.2',url:'https://regionordvest.ro/apel-prnv-2024-132-a-2-1-sprijinirea-dezvoltarii-unor-investitii-initiale-ale-unor-imm-uri-in-cadrul-parcurilor-de-specializare-inteligenta/'}}),
 P({id:'nv-114',ro:'PRNV/2026/114/1',kind:'investment',name:'Inovare și transfer tehnologic, în parteneriat',benefit:'Grant regional; procentul și plafonul sunt în ghidul apelului',who:'Parteneriate între o organizație de cercetare și IMM-uri, în Nord-Vest.',closes:'2027-01-18T10:00:00+02:00',rules:[{region:['nord-vest']},{fact:'form',in:['srl','sa']},{fact:'size',in:SME},{fact:'trouble',in:['no']},{fact:'research',in:['yes']}],
  confirm:['Ghidul apelului PRNV/2026/114/1 a fost citit până la capăt','Rolul firmei în parteneriat este scris în acord'],firm:[['parteneriat','Acordul de parteneriat cu organizația de cercetare']],cabinet:[['bilant','Situațiile financiare depuse'],['fiscal','Certificatul de atestare fiscală'],['plan','Planul de afaceri'],['anexe','Anexele ghidului, completate']],where:'MySMIS, către ADR Nord-Vest',how:'Cererea de finanțare se depune electronic, cu semnătură calificată.',limit:'18 ianuarie 2027, ora 10:00.',source:{label:'ADR Nord-Vest · apel 114',url:'https://regionordvest.ro/apel-prnv-2026-114-1-sprijin-pentru-ecosistemul-de-inovare-si-transfer-tehnologic/'}}),
 P({id:'se-delta-micro',ro:'1.6/A.1/ITI',kind:'investment',name:'Microîntreprinderi din Delta Dunării',benefit:'Grant de 20.000–200.000 euro, 90% din cheltuielile eligibile',who:'Microîntreprinderi cu sediu sau punct de lucru în zona ITI Delta Dunării, pentru utilaje, spații de producție sau servicii, digitalizare și energie.',closes:'2027-01-29T14:00:00+02:00',rules:[{fact:'county',in:['Tulcea','Constanța']},{fact:'form',in:['srl','sa','ong']},{fact:'size',in:['micro']},{fact:'trouble',in:['no']},{fact:'delta',in:['yes']},{fact:'staff',in:['yes']},{fact:'profit',in:['yes']},{fact:'age',in:['y1','y3','y5']}],
  confirm:['Situațiile financiare pe 2026 sunt aprobate de asociați: cererile depuse după 31 decembrie 2026 le cer','Localitatea este pe lista ITI Delta Dunării din ghid','Codul CAEN al investiției este în Anexa 5 a ghidului; agricultura primară și transportul sunt excluse','Firma a lucrat un an fiscal întreg înainte de depunere','Firma are un drept asupra spațiului sau terenului care acoperă și cei 3 ani de după proiect','Cu acest grant, ajutoarele de minimis din ultimii 3 ani nu trec de 300.000 euro','Firma are bani pentru cei 10% ai ei, pentru cheltuielile neeligibile și până la rambursare','Investiția nu a început','Firma nu are datorii restante la bugetul de stat sau local'],
  firm:[['ci','Actul de identitate al reprezentantului legal'],['oferte','Cel puțin două oferte de preț pentru fiecare cheltuială'],['spatiu','Actul pentru spațiu sau teren'],['reges','Extrasul din REGES, scos cu cel mult 5 zile lucrătoare înainte'],['lucrari','Pentru lucrări: devizul general, certificatul de urbanism sau autorizația și documentul de mediu, după caz']],
  cabinet:[['bilant','Situațiile financiare pe 2026, aprobate: formularele 10, 20, 30 și 40'],['iti','Avizul ADI ITI Delta Dunării pentru proiect'],['unica','Declarația unică (Anexa 3)'],['imm','Declarația IMM (Anexa 15)'],['buget','Bugetul (Anexa 10), lista de cheltuieli (Model B) și justificarea costurilor (Model D)'],['plan','Planul de afaceri pe modelul din Anexa 18 și macheta financiară din Anexa 19'],['tva','Declarațiile privind TVA (Anexele 14 și 14.1)'],['real','Declarația privind beneficiarul real (Anexa 20)'],['post','Fișele de post pentru locurile de muncă noi']],
  where:'MySMIS2021, către ADR Sud-Est',how:'Cererea de finanțare se depune electronic, în română, cu semnătură electronică. Se aleg proiectele cu cel mai mare punctaj; minimum este 50 de puncte.',limit:'29 ianuarie 2027, ora 14:00.',source:{label:'ADR Sud-Est · apelul PRSE/1.6/A.1/ITI/1/2026',url:'https://regiosudest.ro/ghiduri/prioritatea-1/apeluri-active/stimularea-activitatilor-inovatoare-si-cresterea-competitivitatii-microintreprinderilor-prin-programul-regional-sud-est-2021-2027-pentru-arealul-iti-delta-dunarii'}})
]);
const BI={label:'ADR București-Ilfov · calendarul apelurilor',url:'https://regiobucuresti-ilfov.ro/calendar-apeluri'};
/** Announced, not open. Shown apart, so nobody prepares a file for a call that has no final guide. */
const SE={label:'ADR Sud-Est · calendarul apelurilor',url:'https://regiosudest.ro/ghiduri/calendar-lansari-apeluri'},DELTA={county:['Tulcea','Constanța']};
const NE={label:'ADR Nord-Est · calendarul apelurilor',url:'https://regionordest.ro/calendar-orientativ-lansari-apeluri-proiecte/'};
export const SOON=Object.freeze([
 {name:'TechUp România, tehnologii avansate',opens:'sesiunea nu este anunțată',note:'Proiecte de 5–50 de milioane de lei, cu cercetare de cel puțin 2 milioane și producție sau servicii de cel puțin 3 milioane. Nu începe investiția înainte de cerere.',until:'2027-12-31',region:[],when:{form:['srl','sa'],project:['yes'],deep:['yes']},source:{label:'HG 643/2026',url:'https://mfinante.gov.ro/hg-643/2026'}},
 {name:'Cercetare în colaborare cu IMM, apelul 2',opens:'februarie 2027',note:'Împreună cu o universitate sau o organizație de cercetare.',until:'2027-03-31',region:['nord-est'],source:NE},
 {name:'IMM din Delta Dunării, inovare și competitivitate',opens:'februarie 2027',note:'Apel scurt: închiderea este estimată pentru martie.',until:'2027-03-31',region:['sud-est'],when:DELTA,source:SE},
 {name:'Digitalizarea IMM din Delta Dunării',opens:'februarie 2027',until:'2027-05-31',region:['sud-est'],when:DELTA,source:SE},
 {name:'Digitalizarea IMM din Sud-Est',opens:'februarie 2027',until:'2027-05-31',region:['sud-est'],source:SE},
 {name:'Împrumut combinat cu grant, pentru IMM',opens:'februarie 2027',note:'Până la epuizarea banilor. Microîntreprinderile, numai din mediul urban.',until:'2027-12-31',region:['sud-est'],source:SE},
 {name:'Proof of Concept',opens:'februarie 2027',until:'2027-05-31',region:['sud-est'],source:SE},
 {name:'Cercetare și inovare în firme',opens:'martie 2027',until:'2027-09-30',region:['sud-est'],source:SE},
 {name:'Firme care dezvoltă tehnologii strategice (STEP)',opens:'martie 2027',note:'Înainte se trimite o fișă de proiect, la preselecție.',until:'2027-09-30',region:['sud-est'],source:SE},
 {name:'Firme dintr-un incubator de afaceri',opens:'martie 2027',note:'Numai cu contract de incubare.',until:'2027-09-30',region:['sud-est'],source:SE},
 {name:'RESIST II, inovare în transport și auto',opens:'mai 2027',until:'2027-07-13',region:[],when:{project:['yes'],domain:['transport'],size:SME},source:portal('14062','RESIST II')},
 {name:'Proof of Concept pentru un model inovativ',opens:'ianuarie 2027',until:'2027-03-31',region:['bucuresti-ilfov'],source:BI},
 {name:'Clustere de inovare în beneficiul IMM',opens:'ianuarie 2027',until:'2027-03-31',region:['bucuresti-ilfov'],source:BI},
 {name:'Produse și procese noi sau mult îmbunătățite',opens:'aprilie 2027',until:'2027-06-30',region:['bucuresti-ilfov'],source:BI},
 {name:'Transformarea digitală avansată a IMM',opens:'mai 2027',until:'2027-06-30',region:['bucuresti-ilfov'],source:BI}
]);
const N=(name,what,region,url,read)=>Object.freeze({name,what,region,url,read});
/** Who funds firms in Romania. `read` = Harvest can read the page itself; the others refuse automatic reading and are opened by hand. */
export const NETWORK=Object.freeze([
 N('Portalul UE Funding & Tenders','Apeluri europene pentru firme','','https://ec.europa.eu/info/funding-tenders/opportunities/portal/',true),
 N('UEFISCDI','Cercetare, inovare și Eurostars','','https://uefiscdi.gov.ro/',true),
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
 N('ADR Sud-Est','Programul regional','sud-est','https://regiosudest.ro/ghiduri',true),
 N('ADR Centru','Programul regional','centru','https://regio.adrcentru.ro/',false),
 N('ADR Nord-Est','Programul regional','nord-est','https://regionordest.ro/apeluri-de-proiecte/',true),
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
  // The CAEN code is read from the firm's data, never asked; without it the programme is not shown.
  if(r.caen){if(!r.caen.some(c=>facts.caen?.startsWith(c)))return {state:'no',because:'caen'};continue}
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
 return {yes,ask,hidden,questions:Object.keys(weight).sort((a,b)=>weight[b]-weight[a]||order.indexOf(a)-order.indexOf(b)),soon:SOON.filter(s=>s.until>=today&&facts.trouble!=='yes'&&(!s.region.length||facts.size!=='large'&&s.region.includes(region))&&Object.entries(s.when||{}).every(([k,v])=>v.includes(facts[k])))};
}
const WHY={hiring:'vrea să angajeze',staff:'are salariați',credit:'vrea un credit',equity:'capital propriu pozitiv',fleet:'plătește carburant',digital:'investiție digitală',research:'are partener de cercetare',project:'are un proiect nou',deep:'tehnologie nouă',partner:'partener din altă țară',women:'condusă de o femeie',cyber:'vinde produse digitale',audit:'vrea audit de energie',abroad:'vrea schimb de experiență',delta:'investiție în Delta',profit:'profit anul trecut',ev:'vrea stații sau vehicule electrice',park:'parcelă în parc de specializare'};
/** Why it fits, from the answers that were actually checked. */
export function reasonsFor(p,facts){
 const out=[];for(const r of p.rules){if(r.caen){out.push('CAEN '+facts.caen);continue}const k=r.region?'county':r.fact;if(k==='trouble'||k==='form'||!facts[k])continue;out.push(WHY[k]&&['yes','new'].includes(facts[k])?WHY[k]:QUESTIONS[k].options.find(o=>o[0]===facts[k])?.[1]||'')}
 return [...new Set(out.filter(Boolean))];
}
/** Advice that follows from the answers; nothing here is a promise. */
export function adviceFor(facts,ids){
 const out=[],some=k=>ids.some(id=>PROGRAMMES.find(p=>p.id===id)?.kind===k);
 if(facts.trouble==='yes')out.push('Insolvența, executarea silită sau activitatea suspendată închid aproape orice finanțare. Rezolvă întâi situația aceasta.');
 if(facts.equity==='no'&&facts.credit==='yes')out.push('Capitalurile proprii negative blochează garanțiile. Discută cu asociații cum pot fi aduse pe plus înainte de următorul bilanț.');
 if(some('hiring'))out.push('Înainte de angajare, anunță locul vacant la agenție și verifică dacă persoana este înregistrată acolo. După angajare poate fi prea târziu.');
 if(some('credit')||some('investment'))out.push('Strânge acum lista ajutoarelor de minimis din ultimii 3 ani. Plafonul este de 300.000 euro pentru firmă și firmele legate de ea.');
 if(some('eu'))out.push('Cererile europene se scriu în engleză și concurează cu firme din toată Europa. Alege un singur apel și începe cu ghidul lui.');
 if(some('investment')||some('eu'))out.push('Nu comanda și nu plăti nimic din proiect până nu citești în ghid de când sunt acceptate cheltuielile.');
 if(facts.hiring==='no'&&facts.credit==='no')out.push('Fără angajări și fără credit, rămân puține programe permanente. Revino aici când firma are un plan nou.');
 return out;
}
