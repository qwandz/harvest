// Single source of truth for the accountant's navigation and workspaces.
// Leaf routes remain the original app modules; action items open existing dialogs.
export const WORKSPACE_SECTIONS=[
 {id:'space-documents',title:'Documente și lună',icon:'doc',tone:'sage',description:'Colectare, verificare, solicitări și închidere lunară.',items:[
 ['mail-inbox','message','Inbox cabinet · email','Atașamente din EML local sau Microsoft Graph de lucru configurat, citire manuală și clasare explicită spre verificare.'],
 ['supplier-gap-suggestions','search','Sugestii documente recurente','Observă furnizori eligibili în lunile precedente și semnalează dovezi de verificat; fără solicitări automate.'],
 ['accountant-activity','clock','Activitatea mea','Istoric al acțiunilor proprii consemnate, grupat pe firme și zi; legături către sursele verificate.'],
 ['daily-review','check','Biroul de lucru zilnic','Priorități operative între firme: documente, solicitări și conversații necitite.'],
 ['document-intake','camera','Recepție acte la cabinet','Fotografiază sau încarcă bonuri, facturi și alte acte pentru firma și luna selectate, fără portalul client.'],
 ['documents','doc','Documente','Primește, verifică și corectează facturi, bonuri și alte acte.'],
  ['work-month-seal','check','Sigiliu de lucru lunar','Verifică amprenta exactă a ciornelor, blochează modificarea lor și redeschide explicit cu motiv, fără închidere statutară.'],
 ['annual-close-dossier','calendar','Dosar anual de pregătire','Urmărește cele 12 sigilii lunare, originale selectate și criterii de pregătire, fără situații financiare generate.'],
 ['annual-audit-pack','download','Pachet anual de dovezi','Descarcă sigiliile și originalele selectate cu verificare SHA-256 și revizie curentă; nu este arhivă certificată.'],
 ['monthly-readiness','calendar','Prioritățile lunii','Centralizator pe firme: documente, sarcini, declarații și termene salvate.'],
 ['work','calendar','Închidere lunară','Dosare, sarcini, solicitări și profiluri reutilizabile.'],
 ['z-evidence','receipt','Calendar rapoarte Z','Evidența rapoartelor Z și datele observate.'],
 ['fiscal-account-comparison','receipt','Comparații ROL și Trezorerie','Consemnează separat valori observate și valori locale comparabile, cu referințe independente. Fără SPV sau stingerea obligațiilor.'],
 ['spv-authority-register','calendar','Notificări și mandate SPV · evidență','Referințe și date declarate, dovezi locale și istoric privat, fără creare, revocare sau termen legal calculat.'],
 ['fiscal-dossier','check','Centru de raportare · dosar fiscal','Verifică surse oficiale pe versiuni, originale asociate, observații de validator și controale private pe perioada declarată. Fără depunere sau certificare.'],
 ['declaration-queue','clock','Coada declarațiilor','Termene salvate, recipise așteptate și corecturi din toate firmele.'],
 ['declaration-profiles','calendar','Profiluri de declarații','Aplicabilitate și periodicitate verificate, pregătirea unei fișe confirmate.'],
 ['efactura-local-audit','check','Control e-Factura locală','Compară originalul UBL disponibil și câmpurile revizuite, fără verificare live SPV sau validare fiscală.'],
 ['fiscal-artifact-package','doc','Pachet dovezi lunare','Selectează artefactele existente și pregătește o fotografie privată cu proveniență și revizuire, fără publicare.'],
 ['saft-source','doc','SAF-T · sursă și dovezi','Inspectează structural XML-ul D406 legat de fișa existentă și consemnează observații manuale ale validatorului extern, fără validare oficială.'],
 ['declaration-work','calendar','Declarații și recipise','Planificare pe firmă și perioadă, evidență de depunere și recipisă.'],
 ['document-security-review','shield','Revizuire securitate documente · observații','Consemnează rezultate externe declarate și dispoziții private; nu scanează, nu garantează siguranța și nu blochează accesul.'],
 ['archive','search','Arhivă și căutare','Găsește documente și descarcă dosarele verificate.'],
 ['!reminders-open','clock','Calendarul termenelor','Termene și obligații salvate de contabil.']
 ]},
 {id:'space-payroll-prep',title:'Pregătirea salarizării',icon:'users',tone:'lavender',description:'Referințe pseudonime, minute declarate, justificări de absență și dosare de predare de lucru. Fără calcul salarial.',items:[
 ['payroll-employees','users','Referințe de personal','Fișe cu referințe pseudonime și date contractuale declarate; fără CNP sau evidență oficială.'],
 ['payroll-monthly-time','clock','Pontaj pregătitor lunar','Consemnează minute de lucru și absență declarate, fără calcule salariale.'],
 ['payroll-absence-evidence','check','Control absențe declarate','Compară cantități de absență declarate cu pontajul introdus, fără drepturi legale calculate.'],
 ['payroll-variable-evidence','receipt','Input salarial variabil · dovezi','Consemnează elemente declarate pseudonime și fotografie privată pe categorii, fără salariu sau taxă.'],
 ['payroll-handoff','doc','Dosar input salarial','Pregătește fotografia surselor și excepțiilor și confirmarea privată pentru predare; fără D112.']
 ]},
 {id:'space-clients',title:'Clienți și Harvest AI',icon:'users',tone:'gold',description:'Portofoliu, import asistat și comunicare cu firmele.',items:[
 ['clients','users','Clienți','Portofoliu, firme noi și invitații pentru portal.'],
 ['prospect-intake','users','Relații și solicitări noi','Jurnal privat de prospecte și reveniri planificate, fără contact automat.'],
 ['activity-tariff-annex','receipt','Tarife după volum și anexe','Compară tarife declarate cu numărul documentelor eligibile stocate; estimare exactă privată, fără factură.'],
 ['engagement-evidence','doc','Dovezi angajamente și contracte','Referințe de originale revizuite, date declarate și istoric; fără validarea semnăturii sau mandatului.'],
 ['practice-runbook','doc','Instrucțiuni permanente pe firmă','Runbook privat cu surse, versiuni și observații de predare, fără schimbări de acces.'],
 ['practice-fees','receipt','Onorarii și încasări declarate','Evidență privată a onorariilor cabinetului și încasărilor declarate, separat de facturile clientului.'],
 ['contract-renewal-decisions','calendar','Decizii de reînnoire contracte','Consemnează decizia internă pe contract existent și dată explicită, fără prelungire automată.'],
 ['practice-worklog','clock','Planul cabinetului și jurnalul de timp','Planuri private de servicii, onorarii estimate și timp declarat pe firmă și lună.'],
 ['harvest-ai','sync','Harvest AI','Importă liste de firme; confirmă mapările.'],
 ['harvest-migration','sync','Analiză exporturi contabile','Clasifică local tabele multiple, verifică cheile și importă numai firme confirmate.'],
  ['opening-items-migration','receipt','Reconciliere poziții deschise la migrare','Verifică explicit pozițiile de deschidere pe partener, sens și monedă față de controalele declarate independent, fără postare.'],
 ['historical-ledger','receipt','Control balanțe istorice','Compară solduri inițiale, mișcări în partidă dublă și solduri finale declarate, pe cont, fără postare.'],
 ['historical-staging','doc','Registru istoric privat','Referințe din exporturi selectate explicit, cu proveniență, verificare și istoric, fără postare.'],
 ['private-client-digest','doc','Digest lunar privat client','Selectează referințe curente de rapoarte și obligații, note declarate, fără publicare, interpretare AI sau trimitere.'],
 ['hub','message','Spațiu client','Conversații pe firme, mesaje necitite, obligații și rapoarte în portal.'],
 ['!onboarding-open','check','Ghid de pornire','Pași practici pentru configurarea cabinetului.']
 ]},
 {id:'space-projects-quality',title:'Proiecte, echipă și calitate',icon:'check',tone:'sage',description:'Responsabilități, capacitate, predare, proiecte și revizuirea lunară a dovezilor locale.',items:[
 ['team-firm-responsibilities','users','Responsabili pe firme','Consemnează responsabilul principal și de rezervă din echipa cu acces deja acordat, fără modificări de acces.'],
 ['owner-task-timer','clock','Cronometru privat pe sarcină','Titularul pornește/oprește explicit un interval, cu corecții și istoric; fără monitorizare sau facturare.'],
 ['team-task-responsibilities','check','Responsabili pe sarcini','Atribuie responsabilitatea de lucru pentru sarcini existente, fără schimbarea sarcinii sau permisiunilor.'],
 ['team-capacity','clock','Capacitatea echipei','Compară minutele planificate cu sarcinile repartizate explicit; fără calcul salarial.'],
 ['team-handover','calendar','Predări și acoperire echipă','Consemnează predări planificate și verificări private, fără schimbarea accesului.'],
 ['practice-projects','doc','Proiecte și angajamente interne','Fișe private de lucru pe firmă, independente de luna contabilă.'],
 ['practice-milestones','calendar','Modele de pași și jaloane','Previzualizează și confirmă pași cu date explicite, fără notificări.'],
 ['project-budget','receipt','Buget și timp pe proiect','Comparație între plan, minute selectate și costuri declarate.'],
 ['monthly-quality','check','Revizuire lunară de calitate','Consemnează criterii manuale și surse locale cu istoric, fără certificare fiscală.']
 ]},
 {id:'space-finance',title:'Bancă și rapoarte',icon:'bank',tone:'blue',description:'Extrase, reconciliere, facturi și situații interne.',items:[
 ['bank-expected-accounts','bank','Conturi bancare așteptate','Registru de conturi declarate și intervale observate din extrasele existente.'],
 ['bank-statement-controls','check','Control solduri extrase','Compară soldurile declarate independent cu rulajele exacte ale extrasului; fără sold bancar confirmat.'],
 ['bank-continuity','calendar','Continuitatea extraselor','Verifică intervalele observate, suprapunerile și golurile, fără a confirma acoperirea bancară completă.'],
 ['bank-row-review','check','Excepții de tranzacții bancare','Revizuiește privat pozițiile nealocate și sursa cu istoric, fără a aloca plăți.'],
 ['bank','bank','Bancă','Importă extrase și asociază tranzacții cu facturi.'],
  ['pfa-classified-evidence','receipt','PFA · dovezi de încasări și plăți','Clasifică explicit încasări și plăți cu surse și explicații, fără deductibilitate ori declarația unică.'],
 ['cashbook','receipt','Jurnal de numerar','Sold inițial declarat, intrări, ieșiri și corecții private per lună.'],
 ['advance-settlement','receipt','Avansuri și justificări interne','Sume declarate, dovezi și restituiri declarative, corecții imuabile, fără transferuri.'],
 ['payment-instrument-evidence','receipt','Cecuri și bilete la ordin · evidență','Referințe, sume, date și rezultate declarate; fără emitere, plată, stingere sau validitate juridică.'],
 ['tracker','receipt','Încasări și plăți','Urmărește scadențe și valori rămase pe monedă.'],
 ['counterparties','users','Furnizori și clienți','Parteneri documentați în facturile verificate.'],
 ['receivable-followup-cases','clock','Cazuri de urmărire creanțe','Păstrează promisiuni, dispute și acțiuni declarate pe facturi eligibile; fără plăți sau mesaje.'],
 ['partner-aging','clock','Scadențe și fișe parteneri','Diferențe pe monedă, urmărire manuală și reconciliere separată.'],
 ['management','receipt','Rapoarte interne','Situații pe firmă, perioadă și monedă; export CSV.'],
 ['invoice-evidence','doc','Evidența facturilor · cumpărări și vânzări','Net, TVA înscris și total reconciliate exact; excepții vizibile și monede separate, fără declarații.']
 ]},
 {id:'space-commerce-control',title:'Deconturi retail și online',icon:'receipt',tone:'mint',description:'Borderouri, deconturi, comparații bancare și verificare numerar/card fără alocare sau fiscalizare.',items:[
 ['sales-delivery-match','check','Control comandă–livrare–factură','Asociază explicit observații active de livrare și linii de factură aprobate, fără postare.'],
 ['sales-pickpack','check','Observații picking și packing','Cantități declarate și diferențe pe comandă, fără rezervare sau expediere.'],
 ['sales-rma','doc','Inspecție retururi RMA','Consemnează retururi observate pe evenimente eligibile, fără refund, credit note sau stoc.'],
 ['courier-settlements','receipt','Borderouri ramburs curier','Importă un borderou CSV explicit și compară rambursul, comisionul, restituirile și ajustările declarate.'],
 ['marketplace-settlements','receipt','Deconturi marketplace','Importă un decont CSV explicit cu brut, comision, restituiri și alte costuri declarate.'],
 ['settlement-bank-compare','bank','Comparație decont–extras','Selectează poziții bancare existente eligibile și compară exact un decont, fără alocare.'],
 ['settlement-exception-review','check','Revizuire excepții decont','Consemnează decizii private și istoricul de verificare, fără confirmarea plății.'],
 ['retail-tender-review','receipt','Control încasări retail · Z','Compară numerar/card/altele declarate cu sursa Z standard aprobată, fără bon sau fiscalizare.']
 ]},
 {id:'space-finance-planning',title:'Planificare și control financiar',icon:'bank',tone:'blue',description:'Tranșe, scenarii de numerar, comparații valutare și confirmări de sold private.',items:[
 ['invoice-installments','calendar','Planuri de tranșe','Planifică date și sume exacte pentru facturi urmărite, fără alocări.'],
 ['cash-forecast','bank','Scenarii de flux de numerar','Proiectează solduri declarate și fluxuri planificate, pe o monedă.'],
  ['fx-close-evidence','receipt','Dovezi reevaluare valutară la închidere','Compară poziții declarate în valută cu valori RON și cursuri explicite, cu multiplicatori și diferențe, fără reevaluare oficială.'],
 ['fx-review','receipt','Comparații valutare','Simulează diferența dintre valori declarate cu un curs confirmat manual.'],
 ['payment-proposals','receipt','Propuneri de plată pentru verificare','Selectează facturi eligibile și sume propuse, fără ordin de plată.'],
 ['balance-confirmation','check','Confirmări de sold parteneri','Compară o sumă confirmată extern cu facturile eligibile selectate.']
 ]},
 {id:'space-accounting',title:'Instrumente contabile',icon:'receipt',tone:'lavender',description:'Estimări, bugete, conturi și note de lucru.',items:[
 ['commercial-occurrence-reviews','calendar','Revizuirea recurențelor comerciale','Proiectează apariții din contractele existente și consemnează revizuirea, renunțarea sau ratarea fără emitere.'],
 ['commercial-meter-worksheets','receipt','Consum și tarif pe indici','Comparație între indici declarați, referințe independente și tarif exact, fără facturare.'],
 ['commercial','receipt','Ciorne comerciale','Estimări non-fiscale, catalog, destinatari și fișe de contract.'],
 ['customer-orders','receipt','Comenzi clienți de lucru','Planuri private și progres declarat, fără facturare sau livrare executată.'],
 ['partner-price-lists','receipt','Liste private de prețuri','Prețuri pe partener, articol și valabilitate; simulare de reducere exactă.'],
  ['annual-centre-budget','calendar','Buget pe mai multe luni · centru / proiect','Compară planul pe luni și realizările declarate pentru centru ori proiect, fără cheltuieli sau venituri postate.'],
 ['cost-centres','receipt','Centre de cost','Bugete lunare, cheltuieli declarate și abateri interne.'],
 ['deferred-schedules','calendar','Cheltuieli și venituri în avans','Repartizare lunară estimativă exactă, pe direcție și monedă, cu istoric.'],
 ['work-accounts','doc','Plan de conturi de lucru','Definește conturile interne pentru fiecare firmă.'],
  ['journal-bulk-correction','check','Corecții în masă pe conturile ciornelor','Previzualizează și schimbă atomic un instantaneu de cont selectat în maximum 20 de ciorne nepostate, cu istoric.'],
 ['journal-drafts','doc','Ciorne note contabile','Debit și credit echilibrate, fără postare; istoric.'],
 ['draft-report-views','doc','Vederi salvate ale ciornelor','Reutilizează selecții explicite de conturi și filtre literale; subsetul nu este o balanță oficială.'],
 ['current-account-rollforward','receipt','Control rulaje și solduri declarate','Compară mișcarea exactă a ciornelor cu valori inițiale/finale declarate independent, fără închidere contabilă.'],
 ['draft-account-activity','doc','Fișă de activitate pe cont · ciorne','Rulaje și mișcare cumulată pe instantaneul contului, fără solduri oficiale.'],
 ['draft-trial-balance','receipt','Balanță de control a ciornelor','Debit și credit exacte, grupate pe conturile salvate. Fără postări sau solduri statutare.']
 ]},
 {id:'space-stock-assets',title:'Stocuri și bunuri',icon:'doc',tone:'blue',description:'Gestiuni, loturi, inventare, rețete, bunuri și evidențe de vehicule.',items:[
 ['work-assets','doc','Bunuri și vehicule','Fișe de bunuri, termene de service, inspecții și istoric.'],
  ['asset-lifecycle','doc','Evenimente de viață ale bunurilor','Consemnează modernizări, reevaluări, suspendări și ieșiri declarate, fără a modifica registrul de bunuri.'],
 ['asset-inventory','check','Inventarul bunurilor individuale','Compară populația activă de bunuri cu starea fizică și locul observat, cu fotografie de lucru și istoric.'],
 ['asset-custody','doc','Custodia și predarea bunurilor','Istoric privat al locului și responsabilității declarate.'],
 ['vehicle-fuel','receipt','Kilometraj și consum vehicule','Jurnal de observații și consum calculat doar din date complete.'],
 ['asset-depreciation','doc','Proiecții de amortizare internă','Costuri, rezidual și acumulat declarate; planuri exacte pe lună, fără efect fiscal.'],
 ['stock-work','doc','Gestiune stocuri','Articole, gestiuni, transferuri și praguri minime interne.'],
 ['stock-counts','doc','Inventare fizice de lucru','Fotografie pe gestiune, cantități faptice, diferențe exacte și verificare privată.'],
 ['stock-replenishment','doc','Necesar de aprovizionare','Praguri și lipsuri calculate, propuneri private fără comenzi sau plăți.'],
 ['stock-lots','doc','Loturi și termene de expirare','Observații private pe articol și gestiune, cu sursă și date explicite.'],
 ['stock-landed-cost','receipt','Repartizarea costurilor accesorii','Distribuie costurile declarate exact, fără evaluarea stocului.'],
 ['production-variance-evidence','doc','Abateri consum și rezultat','Compară cantități planificate pe rețetă cu observații independente, fără producție sau stoc.'],
 ['product-contribution-evidence','receipt','Contribuție pe produs · selecție','Compară netul înscris al unei poziții eligibile cu costul direct declarat comparabil, fără FIFO sau profit oficial.'],
 ['stock-recipes','doc','Rețete și necesar materiale','Rețete reutilizabile și simulări cantitative fără consum sau producție executată.']
 ]},
 {id:'space-procurement',title:'Aprovizionare și recepție',icon:'check',tone:'mint',description:'Compară oferte, planifică angajamente și verifică recepțiile și facturile, fără postare.',items:[
 ['supplier-quotes','search','Oferte furnizori','Compară oferte pe același articol, cantitate și monedă.'],
 ['purchase-commitments','receipt','Angajamente de cumpărare','Salvează planul privat de achiziție, termenul și sursa ofertei.'],
 ['purchase-receipts','doc','Recepții declarate și diferențe','Urmărește cantitățile acceptate, respinse și rămase, fără mișcare de stoc.'],
 ['procurement-match','check','Control comandă–recepție–factură','Asociază explicit dovezi aprobate și verifică diferențele, fără postare sau plată.']
 ]},
 {id:'space-taxi',title:'Taxi și transport',icon:'receipt',tone:'gold',description:'Rapoarte Z, dosare, vehicule, formulare AMEF și declarații.',items:[
 ['taxi-desk','receipt','Dosar taxi','Alege firma și luna: documente, rapoarte Z, vehicule și declarații.']
 ]},
 {id:'space-intelligence',title:'Noutăți și finanțări',icon:'doc',tone:'sage',description:'Briefing fiscal, apeluri de finanțare și analize pentru clienți.',items:[
 ['fiscal-news','doc','Noutăți și finanțări','Ultimele 14 zile: fiscal, afaceri și finanțări UE, cu sursele și datele originale.'],
 ['grant-finder','search','Finanțări și fonduri UE','Explorează apelurile și sursele oficiale, pregătește analiza pentru firmă.'],
 ['grant-reviews','check','Analize finanțări','Dosare de analiză și pași verificați pentru clienți.']
 ]},
 {id:'space-integrations',title:'Integrări și cabinet',icon:'plug',tone:'mint',description:'Conectori, exporturi, echipă și securitate.',items:[
 ['connections','shield','Conexiuni','Configurează accesul autorizat la furnizori.'],
 ['sorted-cabinet','plug','Sorted · gestiune','Conectează o firmă la Sorted și verifică instantanee de stoc.'],
 ['connectors','plug','Ecosistem software','Conectori și cereri pentru programe contabile.'],
 ['anaf','sync','ANAF / SPV','Flux e-Factura, cu autorizare și verificare.'],
 ['export-manifest-control','check','Control pachet export SAGA','Inspectează originalul XML exportat și identitățile salvate, fără trimitere sau import.'],
 ['export-import-results','doc','Rezultat import SAGA declarat','Consemnează manual rezultatele pe identități exportate, cu istoric, fără confirmarea postării.'],
 ['exports','download','Export SAGA','Pregătește XML și centralizatoare pentru verificare.'],
 ['recovery-integrity','shield','Inventarul referințelor de stocare','Verifică forma referințelor locale și metadatele disponibile: originale, exporturi și rapoarte; fără accesarea stocării sau restaurare.'],
 ['audit','shield','Jurnal activitate','Consultă activitatea cabinetului, în mod privat.'],
 ['!team-manager','users','Echipă','Invitații și permisiuni pe firme.'],
 ['!account-security','shield','Securitate cont','Parolă, 2FA și sesiuni.']
 ]}
];
export const routeAction=route=>route.startsWith('!')?route.slice(1):'nav:'+route;
export const workspaceSection=route=>WORKSPACE_SECTIONS.find(g=>g.id===route||g.items.some(i=>i[0]===route));
export const DASHBOARD_NAV=[['home','home','Panou principal'],...WORKSPACE_SECTIONS.flatMap(g=>[[g.id,g.icon,g.title],...g.items.filter(i=>!i[0].startsWith('!')).map(i=>i.slice(0,3))])];
