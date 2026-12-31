// Single source of truth for the accountant's navigation and workspaces.
// Leaf routes remain the original app modules; action items open existing dialogs.
export const WORKSPACE_SECTIONS=[
 {id:'space-documents',title:'Acte și lună',icon:'doc',tone:'sage',description:'Colectare, verificare, solicitări și închidere lunară.',items:[
 ['mail-inbox','message','Acte primite pe email','Deschizi emailul, alegi atașamentele și le pui în dosarul firmei.'],
 ['supplier-gap-suggestions','search','Ce lipsește de obicei','Furnizori de la care venea o factură în fiecare lună și acum lipsește.'],
 ['accountant-activity','clock','Ce am lucrat','Istoricul tău, pe zile și pe firme.'],
 ['daily-review','check','De făcut, pe toate firmele','Acte, cereri și mesaje care așteaptă, într-o singură listă.'],
 ['document-intake','camera','Fotografiază acte','Bonuri și facturi primite pe hârtie sau ca fișiere.'],
 ['documents','doc','Acte','Verifici, corectezi și aprobi facturi, bonuri și alte acte.'],
  ['work-month-seal','check','Blochează luna','Notele lunii nu se mai pot schimba din greșeală; le poți redeschide cu motiv.'],
 ['annual-close-dossier','calendar','Dosarul anului','Cele 12 luni ale unei firme și ce mai lipsește la fiecare.'],
 ['annual-audit-pack','download','Descarcă dosarul anului','Lunile blocate și actele alese, într-o singură arhivă.'],
 ['monthly-readiness','calendar','Stadiul firmelor pe lună','Ce are și ce nu are fiecare firmă în luna aleasă.'],
 ['work','calendar','Sarcinile lunii','Sarcini, cereri și termene pentru fiecare firmă.'],
 ['z-evidence','receipt','Rapoarte Z','Calendarul rapoartelor Z și zilele care lipsesc.'],
 ['fiscal-account-comparison','receipt','Compară fișa ANAF cu evidența','Notezi sumele din fișa pe plătitor și vezi diferențele.'],
 ['spv-authority-register','calendar','Notificări și împuterniciri SPV','Ce a venit de la ANAF și ce mandate are cabinetul.'],
 ['fiscal-dossier','check','Dosar fiscal','Fișierele, verificările și recipisele unei firme, pe lună.'],
 ['declaration-queue','clock','Declarații','Ce are de depus fiecare firmă și până când.'],
 ['declaration-profiles','calendar','Ce declarații are firma','Stabilești o dată declarațiile și cât de des se depun.'],
 ['efactura-local-audit','check','Compară e-Factura cu datele','Fișierul original față de ce este scris în Harvest.'],
 ['fiscal-artifact-package','doc','Dovezile lunii','Aduni fișierele lunii într-un singur pachet.'],
 ['saft-source','doc','Verifică D406 (SAF-T)','Compari fișierul D406 cu balanța și citești erorile programului ANAF.'],
 ['declaration-work','calendar','Fișele declarațiilor','Starea, indexul și recipisa fiecărei declarații.'],
 ['document-security-review','shield','Acte de tratat cu atenție','Notezi fișierele suspecte. Harvest nu le scanează.'],
 ['archive','search','Arhivă','Găsești un act vechi sau descarci dosarul unei firme.'],
 ['!reminders-open','clock','Calendarul termenelor','Termenele salvate de tine.']
 ]},
 {id:'space-payroll-prep',title:'Pregătirea salarizării',icon:'users',tone:'lavender',description:'Referințe pseudonime, minute declarate, justificări de absență și dosare de predare de lucru. Fără calcul salarial.',items:[
 ['payroll-employees','users','Angajați','Coduri de angajați și date din contract, fără CNP.'],
 ['payroll-monthly-time','clock','Pontaj','Ore lucrate și absențe, pe lună.'],
 ['payroll-absence-evidence','check','Verifică absențele','Absențele declarate față de pontaj.'],
 ['payroll-variable-evidence','receipt','Sporuri, prime și rețineri','Elemente variabile de trimis la salarizare.'],
 ['payroll-handoff','doc','Trimite datele la salarizare','Pontajul verificat, gata pentru programul de salarii.']
 ]},
 {id:'space-clients',title:'Clienți',icon:'users',tone:'gold',description:'Portofoliu, import asistat și comunicare cu firmele.',items:[
 ['clients','users','Clienți','Toate firmele. Deschizi una și vezi luna ei.'],
 ['prospect-intake','users','Clienți posibili','Cine a cerut o ofertă și când îl suni.'],
 ['activity-tariff-annex','receipt','Tarif după numărul de acte','Cât ar costa serviciul la volumul real de acte.'],
 ['engagement-evidence','doc','Contracte cu clienții','Contractele cabinetului, cu date și acte.'],
 ['practice-runbook','doc','Notițe despre firmă','Ce trebuie să știe oricine lucrează la firmă.'],
 ['practice-fees','receipt','Onorarii','Ce ai de încasat de la clienți și ce s-a plătit.'],
 ['contract-renewal-decisions','calendar','Contracte de reînnoit','Contracte care se apropie de final și ce ai hotărât.'],
 ['practice-worklog','clock','Timp lucrat','Orele pe firmă și planul lunii.'],
 ['harvest-ai','upload','Importă firme','Aduci lista de firme dintr-un fișier.'],
 ['harvest-migration','sync','Preia o firmă','Solduri, parteneri și mijloace fixe din vechiul program.'],
  ['opening-items-migration','receipt','Verifică facturile neachitate preluate','Pozițiile deschise pe partener față de totalurile vechi.'],
 ['historical-ledger','receipt','Verifică balanțele vechi','Sold inițial, rulaj și sold final, pe cont.'],
 ['historical-staging','doc','Fișiere din programul vechi','Ce ai preluat, din ce fișier și ce ai verificat.'],
 ['private-client-digest','doc','Rezumatul lunii pentru client','Pregătești un rezumat. Nu se trimite singur.'],
 ['hub','message','Mesaje','Discuțiile cu clienții, rapoarte și sume de plată.'],
 ['!onboarding-open','check','Primii pași','Ce faci prima dată în Harvest.']
 ]},
 {id:'space-projects-quality',title:'Proiecte, echipă și calitate',icon:'check',tone:'sage',description:'Responsabilități, capacitate, predare, proiecte și revizuirea lunară a dovezilor locale.',items:[
 ['team-firm-responsibilities','users','Cine se ocupă de firmă','Responsabil și înlocuitor pentru fiecare firmă.'],
 ['owner-task-timer','clock','Cronometru','Măsori timpul pe o sarcină.'],
 ['team-task-responsibilities','check','Cine face sarcina','Împarți sarcinile între colegi.'],
 ['team-capacity','clock','Încărcarea echipei','Cât timp are fiecare și cât are de lucru.'],
 ['team-handover','calendar','Concedii și predări','Cine preia lucrul când lipsește cineva.'],
 ['practice-projects','doc','Proiecte','Lucrări în afara lunii contabile.'],
 ['practice-milestones','calendar','Pașii unui proiect','Modele de pași, cu termene.'],
 ['project-budget','receipt','Bugetul unui proiect','Plan, timp și costuri.'],
 ['monthly-quality','check','Verificarea lunii de un coleg','Listă de control înainte de predare.']
 ]},
 {id:'space-finance',title:'Bancă și rapoarte',icon:'bank',tone:'blue',description:'Extrase, reconciliere, facturi și situații interne.',items:[
 ['bank-expected-accounts','bank','Conturile bancare ale firmei','Ce conturi are firma și pentru care ai extras.'],
 ['bank-statement-controls','check','Verifică soldul extrasului','Sold inițial, mișcări și sold final.'],
 ['bank-continuity','calendar','Extrase care lipsesc','Zile neacoperite sau suprapuse între extrase.'],
 ['bank-row-review','check','Tranzacții neclare','Tranzacții fără factură, cu explicația ta.'],
 ['bank','bank','Bancă','Încarci extrasul și legi plățile de facturi.'],
  ['pfa-classified-evidence','receipt','PFA · încasări și plăți','Împarți încasările și plățile pe categorii.'],
 ['cashbook','receipt','Numerar','Sold, intrări și ieșiri în numerar, pe lună.'],
 ['advance-settlement','receipt','Avansuri de decontat','Bani dați în avans și actele care îi justifică.'],
 ['payment-instrument-evidence','receipt','Cecuri și bilete la ordin','Sume, scadențe și rezultat.'],
 ['tracker','receipt','Încasări și plăți','Ce mai e de încasat și de plătit.'],
 ['counterparties','users','Furnizori și clienți','Partenerii firmei, din facturile verificate.'],
 ['receivable-followup-cases','clock','Clienți care nu plătesc','Promisiuni, dispute și pașii făcuți.'],
 ['partner-aging','clock','Scadențe pe parteneri','Cine și de când întârzie.'],
 ['management','receipt','Rapoarte','Situația firmei pe perioadă, cu descărcare.'],
 ['invoice-evidence','doc','Lista facturilor','Cumpărări și vânzări, cu net, TVA și total.']
 ]},
 {id:'space-commerce-control',title:'Deconturi retail și online',icon:'receipt',tone:'mint',description:'Borderouri, deconturi, comparații bancare și verificare numerar/card fără alocare sau fiscalizare.',items:[
 ['sales-delivery-match','check','Comandă, livrare, factură','Verifici dacă cele trei se potrivesc.'],
 ['sales-pickpack','check','Pregătirea coletelor','Cantități pregătite față de comandă.'],
 ['sales-rma','doc','Retururi','Ce s-a întors și în ce stare.'],
 ['courier-settlements','receipt','Ramburs de la curier','Borderoul curierului: încasat, comision, returnat.'],
 ['marketplace-settlements','receipt','Decont eMAG și alte platforme','Vânzări, comisioane și retururi din decont.'],
 ['settlement-bank-compare','bank','Decont față de bancă','A intrat în cont cât scrie în decont?'],
 ['settlement-exception-review','check','Diferențe la deconturi','Diferențele găsite și ce ai hotărât.'],
 ['retail-tender-review','receipt','Încasările lunii','Raport Z, numerar, card și platforme, alăturate.']
 ]},
 {id:'space-finance-planning',title:'Planificare și control financiar',icon:'bank',tone:'blue',description:'Tranșe, scenarii de numerar, comparații valutare și confirmări de sold private.',items:[
 ['invoice-installments','calendar','Plata în rate','Împarți o factură pe mai multe date.'],
 ['cash-forecast','bank','Câți bani vor fi în cont','Soldul estimat, după încasări și plăți.'],
  ['fx-close-evidence','receipt','Curs valutar la închidere','Solduri în valută la cursul de final de lună.'],
 ['fx-review','receipt','Diferențe de curs','Aceeași sumă la două cursuri.'],
 ['payment-proposals','receipt','Plăți de făcut','Alegi facturile de plătit. Harvest nu face plata.'],
 ['balance-confirmation','check','Confirmări de sold','Ce a confirmat partenerul față de evidență.']
 ]},
 {id:'space-accounting',title:'Instrumente contabile',icon:'receipt',tone:'lavender',description:'Estimări, bugete, conturi și note de lucru.',items:[
 ['commercial-occurrence-reviews','calendar','Facturări care se repetă','Ce urmează de facturat din contracte.'],
 ['commercial-meter-worksheets','receipt','Consum după index','Index vechi, index nou și tarif.'],
 ['commercial','receipt','Oferte și devize','Ciorne de ofertă. Nu sunt facturi.'],
 ['customer-orders','receipt','Comenzi de la clienți','Comenzi și cât s-a livrat.'],
 ['partner-price-lists','receipt','Liste de prețuri','Prețuri și reduceri pe client.'],
  ['annual-centre-budget','calendar','Buget pe an','Plan și realizat, pe luni.'],
 ['cost-centres','receipt','Centre de cost','Cheltuieli și buget pe departament.'],
 ['deferred-schedules','calendar','Cheltuieli și venituri în avans','Repartizezi o sumă pe luni.'],
 ['work-accounts','doc','Plan de conturi','Conturile folosite la fiecare firmă.'],
  ['journal-bulk-correction','check','Schimbă contul la mai multe note','O corecție pentru cel mult 20 de note.'],
 ['journal-drafts','doc','Note contabile','Ciorne cu debit și credit egale.'],
 ['draft-report-views','doc','Rapoarte salvate','Selecții de conturi folosite des.'],
 ['current-account-rollforward','receipt','Verifică rulajul unui cont','Sold inițial plus mișcări față de sold final.'],
 ['draft-account-activity','doc','Fișă de cont','Mișcările unui cont, din note.'],
 ['draft-trial-balance','receipt','Balanță de verificare','Debit și credit pe conturi, din note.']
 ]},
 {id:'space-stock-assets',title:'Stocuri și bunuri',icon:'doc',tone:'blue',description:'Gestiuni, loturi, inventare, rețete, bunuri și evidențe de vehicule.',items:[
 ['work-assets','doc','Bunuri și mașini','Ce are firma, service și inspecții.'],
  ['asset-lifecycle','doc','Modernizări și ieșiri','Ce s-a întâmplat cu un bun.'],
 ['asset-inventory','check','Inventarul bunurilor','Ce ai găsit la fața locului.'],
 ['asset-custody','doc','Cine are bunul','Locul și persoana care răspunde de el.'],
 ['vehicle-fuel','receipt','Kilometri și combustibil','Consumul fiecărei mașini.'],
 ['asset-depreciation','doc','Mijloace fixe și amortizare','Amortizare contabilă și fiscală, pe luni.'],
 ['stock-work','doc','Stocuri','Articole, gestiuni și mișcări.'],
 ['stock-counts','doc','Inventar','Cantități numărate și diferențe.'],
 ['stock-replenishment','doc','Ce trebuie cumpărat','Articole sub stocul minim.'],
 ['stock-lots','doc','Loturi și expirare','Ce expiră și când.'],
 ['stock-landed-cost','receipt','Transport și taxe pe marfă','Împarți costurile pe produse.'],
 ['production-variance-evidence','doc','Consum față de rețetă','Cât s-a folosit în plus sau în minus.'],
 ['product-contribution-evidence','receipt','Câștig pe produs','Preț de vânzare minus cost direct.'],
 ['stock-recipes','doc','Rețete','Materialele unui produs.']
 ]},
 {id:'space-procurement',title:'Aprovizionare și recepție',icon:'check',tone:'mint',description:'Compară oferte, planifică angajamente și verifică recepțiile și facturile, fără postare.',items:[
 ['supplier-quotes','search','Oferte de la furnizori','Compari prețuri pentru același articol.'],
 ['purchase-commitments','receipt','Cumpărări planificate','Ce ai hotărât să cumperi și când.'],
 ['purchase-receipts','doc','Recepții','Ce s-a primit, acceptat și respins.'],
 ['procurement-match','check','Comandă, recepție, factură','Verifici dacă cele trei se potrivesc.']
 ]},
 {id:'space-taxi',title:'Taxi și transport',icon:'receipt',tone:'gold',description:'Rapoarte Z, dosare, vehicule, formulare AMEF și declarații.',items:[
 ['taxi-desk','receipt','Dosar taxi','Acte, rapoarte Z, mașini și declarații.']
 ]},
 {id:'space-intelligence',title:'Noutăți și finanțări',icon:'doc',tone:'sage',description:'Briefing fiscal, apeluri de finanțare și analize pentru clienți.',items:[
 ['fiscal-news','doc','Noutăți fiscale','Ce s-a schimbat și ce ai de făcut.'],
 ['grant-finder','search','Finanțări','Granturi și scheme deschise, pentru firmele tale.'],
 ['grant-reviews','check','Dosare de finanțare','Analizele începute pentru clienți.']
 ]},
 {id:'space-integrations',title:'Integrări și cabinet',icon:'plug',tone:'mint',description:'Conectori, exporturi, echipă și securitate.',items:[
 ['connections','shield','Conexiuni','ANAF, SAGA, email și alte programe.'],
 ['sorted-cabinet','plug','Sorted · gestiune','Legi firma de contul ei Sorted.'],
 ['connectors','plug','Alte programe','FGO, Oblio, SmartBill și cereri noi.'],
 ['anaf','sync','ANAF · e-Factura','Descarci facturile din SPV.'],
 ['export-manifest-control','check','Verifică fișierul SAGA','Ce facturi sunt în fișierul trimis.'],
 ['export-import-results','doc','Rezultatul importului în SAGA','Notezi ce a intrat și ce nu.'],
 ['exports','download','Trimite în SAGA','Facturile aprobate, pregătite pentru SAGA.'],
 ['recovery-integrity','shield','Copii și date personale','Fișiere originale, copii și cereri de date.'],
 ['audit','shield','Jurnal de activitate','Cine, ce și când a schimbat.'],
 ['!team-manager','users','Echipă','Colegii și firmele pe care le văd.'],
 ['!account-security','shield','Parolă și 2FA','Parola, codul în doi pași și sesiunile.']
 ]}
];
export const routeAction=route=>route.startsWith('!')?route.slice(1):'nav:'+route;
export const workspaceSection=route=>WORKSPACE_SECTIONS.find(g=>g.id===route||g.items.some(i=>i[0]===route));
export const DASHBOARD_NAV=[['home','home','Astăzi'],...WORKSPACE_SECTIONS.flatMap(g=>[[g.id,g.icon,g.title],...g.items.filter(i=>!i[0].startsWith('!')).map(i=>i.slice(0,3))])];
