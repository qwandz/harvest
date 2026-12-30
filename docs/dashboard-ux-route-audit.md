# Harvest Conta: audit și refit UX pe ecrane

Inventar din catalogul real, nu dintr-o estimare. 13 domenii, 131 intrări de catalog + centrul de control (132 instrumente și acțiuni; 128 pagini leaf). Pagini, modale și rute de nivel superior rămân accesibile prin catalogul integral. Fiecare pagină leaf primește o indicație contextuală concisă **Acum** și o explicație progresivă **Pașii de lucru** cu legătură explicită către un instrument asociat. Acestea sunt indicații de navigare, nu un verdict contabil, nu pași deja finalizați și nu transferă date automat.

## Sistem vizual și logică
- Acasă: noutăți grupate pe firme + firme recente în pozițiile existente; următoarea acțiune sugerată din datele locale (fără pretenția de listă completă) și scurtături directe către instrumente.
- Categorii: grupuri de sarcini directe, fără o pagină suplimentară de topic; vechile rute topic și toate instrumentele rămân funcționale.
- Fiecare pagină: breadcrumb, firmă explicită când contextul este verificabil, instrucțiune scurtă și ajutor opțional. Modulul care implementează propriul wizard este autoritativ; bara generică poate fi restrânsă la breadcrumb.
- Citirea actelor: sugestiile locale pregătite în fundal sunt refolosite; tipul probabil al unui document poate fi corectat explicit doar pentru o scanare eligibilă neaprobată, cu același original și fără valori inventate. Detaliile tehnice se deschid la cerere, iar fotografiile ambigue au acțiune de decupare și recitire.
- Documente: firma și căutarea înaintea listei; filtrele de stare sunt vizibile, numără documentele din filtrele de context, dovezile aprobării se deschid la cerere sau la selectarea filei Aprobate. Numele automat generat nu mai este titlul afișat; originalul rămâne accesibil. Înregistrările nu sunt modificate.
- Firmă: o acțiune „Deschide firma” pe rând; apoi un panou dedicat cu totaluri exacte per firmă, sarcini pe lună, mesaje necitite, acțiuni de lucru, SAGA cu firmă explicită și conexiuni confirmate sau configurate numai pentru firma selectată. Datele confidențiale și profilul sunt în detalii opționale. Cheile cabinetului nu sunt prezentate drept acces al firmei.
- Lunar: portofoliul prioritizat în locul a zeci de carduri repetate; la firmă selectată apare lista reală de sarcini, restul și modelele la cerere.
- Bancă / conturi / ciorne / rapoarte interne sunt tratate în patchul separat al specialistului financiar; această hartă păstrează legăturile. ANAF și Sorted cer firma explicit și afișează doar pasul de autorizare/import relevant. Bunuri, stocuri, ciorne comerciale și taxi cer selectarea explicită a firmei; afișează pasul activ, acțiunea disponibilă, istoricul sau datele auxiliare în detalii la cerere.
- Common CSS: Manrope, contrast cărbune–crem–salvie; titluri fără masthead supradimensionat; carduri compacte, stări și focus clar, documente ca rânduri cu etichete pe mobil. Modulele specializate au fost integrate fără mutări de date sau confirmări automate. Registrele, dialogurile de administrare, inboxul, arhiva și celelalte 20 de rute au fost refăcute în valul final. Nu mai rămâne o intrare de catalog marcată numai cu ghid comun.

## Inventar ecran cu ecran
Legendă: **Refit direct** = structură/logică a ecranului schimbată în app.js sau modulul specializat; **Ghid + sistem comun** = instrucțiune și legătură explicită pentru acea rută, sistem comun; formularul de domeniu este marcat separat atunci când nu este reproiectat individual; **Integrare separată** = SAGA este refăcut în release separat. Dialogurile de lucru au ghid și structură revizuite; funcțiile de siguranță și confirmare rămân aceleași.

### Documente și lună

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Inbox cabinet · email (mail-inbox) | Alege o firmă și deschide mesajul sau fișierul EML. | Selectează atașamentele potrivite și clasează-le pentru verificare. | documents | Refit direct · flux final |
| Sugestii documente recurente (supplier-gap-suggestions) | Alege firma și luna; consultă furnizorii observați anterior. | Confirmă manual dacă lipsește un act; nu se creează solicitări automat. | work | Refit direct · flux final |
| Activitatea mea (accountant-activity) | Alege ziua și deschide firma sau acțiunea care te interesează. | Consultă documentul exact folosind legătura din istoric. | clients | Refit direct · PR119 |
| Biroul de lucru zilnic (daily-review) | Consultă prioritatea zilei și deschide elementul care necesită atenție. | Verifică documentul sau solicitarea în ecranul său; revino la listă. | work | Refit direct · flux final |
| Recepție acte la cabinet (document-intake) | Alege firma, luna și tipul actelor înainte de a fotografia sau încărca. | Trimite lotul la verificare, apoi deschide documentele primite. | documents | Refit direct · flux final |
| Documente (documents) | Alege firma și verifică actele primite; începe cu cele neaprobate. | Compară datele cu originalul, confirmă, apoi pregătește exportul dorit. | exports | Refit direct |
| Sigiliu de lucru lunar (work-month-seal) | Alege firma și luna ciornelor revizuite. | Verifică lista, amprenta și toate dovezile înainte de sigilare. | annual-close-dossier | Refit direct · flux final |
| Dosar anual de pregătire (annual-close-dossier) | Alege firma și anul pentru care pregătești dosarul. | Revizuiește sigiliile și dovezile din cele douăsprezece luni. | annual-audit-pack | Refit direct · flux final |
| Pachet anual de dovezi (annual-audit-pack) | Alege firma și anul și verifică sigiliile și originalele selectate. | Descarcă pachetul privat după verificarea referințelor. | archive | Refit direct · flux final |
| Prioritățile lunii (monthly-readiness) | Alege luna contabilă și deschide firma cu prioritate. | Urmărește solicitările, documentele și declarațiile pe dosar. | work | Refit direct · flux final |
| Închidere lunară (work) | Alege luna; deschide firma pentru a lucra la sarcinile și solicitările ei. | Confirmă sarcinile numai după verificare; termenele sunt cele salvate. | monthly-readiness | Refit direct |
| Calendar rapoarte Z (z-evidence) | Alege firma și luna rapoartelor Z. | Deschide zilele cu date observate sau semnalate și verifică originalele. | taxi-desk | Refit direct · flux final |
| Comparații ROL și Trezorerie (fiscal-account-comparison) | Alege firma, perioada și valorile independente de referință. | Verifică diferențele dintre valorile declarate și locale. | fiscal-dossier | Refit direct · flux specializat |
| Notificări și mandate SPV · evidență (spv-authority-register) | Alege firma și consemnează notificarea sau mandatul observat. | Leagă dovezile și verifică datele; mandatul nu este modificat la ANAF. | fiscal-dossier | Refit direct · flux specializat |
| Centru de raportare · dosar fiscal (fiscal-dossier) | Alege firma și perioada și identifică declarația necesară. | Verifică versiunea, fișierele și constatările din dosar înainte de predare. | declaration-work | Refit direct · flux specializat |
| Coada declarațiilor (declaration-queue) | Filtrează firma, perioada sau starea declarațiilor salvate. | Deschide fișa care necesită recipisă, corectură ori urmărire. | declaration-work | Refit direct · flux specializat |
| Profiluri de declarații (declaration-profiles) | Alege firma și verifică aplicabilitatea și periodicitatea. | Pregătește fișa confirmată pentru perioada dorită. | declaration-work | Refit direct · flux specializat |
| Control e-Factura locală (efactura-local-audit) | Alege firma, perioada și factura cu XML disponibil. | Compară originalul UBL cu câmpurile revizuite. | fiscal-dossier | Refit direct · flux specializat |
| Pachet dovezi lunare (fiscal-artifact-package) | Alege firma și perioada și bifează artefactele existente. | Verifică proveniența și pregătește pachetul privat. | archive | Refit direct · flux specializat |
| SAF-T · sursă și dovezi (saft-source) | Alege firma și fișa D406 existentă, apoi XML-ul asociat. | Verifică structura și consemnează observațiile validatorului extern. | fiscal-dossier | Refit direct · flux specializat |
| Declarații și recipise (declaration-work) | Alege firma și perioada, apoi deschide sau adaugă fișa declarației. | Consemnează depunerea și recipisa observată, fără transmitere automată. | declaration-queue | Refit direct · flux specializat |
| Revizuire securitate documente · observații (document-security-review) | Alege firma și documentul de analizat. | Consemnează constatarea externă și decizia; nu este scanare de securitate. | documents | Refit direct · flux specializat |
| Arhivă și căutare (archive) | Caută firma, perioada sau documentul verificat. | Deschide originalul sau descarcă dosarul pentru selecția aleasă. | documents | Refit direct · flux specializat |
| Calendarul termenelor (!reminders-open) | Alege firma și fereastra calendarului. | Deschide obligația ori sarcina cu termen salvat. | work | Refit direct · flux final |

### Pregătirea salarizării

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Referințe de personal (payroll-employees) | Alege firma și creează referința pseudonimă, fără CNP. | Verifică datele declarate înainte de pontaj. | payroll-monthly-time | Refit direct · flux specializat |
| Pontaj pregătitor lunar (payroll-monthly-time) | Alege firma, luna și referința de personal. | Consemnează minutele efective declarate și absențele. | payroll-absence-evidence | Refit direct · flux specializat |
| Control absențe declarate (payroll-absence-evidence) | Alege firma și perioada cu pontaj salvat. | Compară absențele declarate cu pontajul; nu calcula drepturi legale. | payroll-handoff | Refit direct · flux specializat |
| Input salarial variabil · dovezi (payroll-variable-evidence) | Alege firma, luna și elementele salariale declarate. | Verifică fotografia pe categorii; nu se calculează salariul. | payroll-handoff | Refit direct · flux specializat |
| Dosar input salarial (payroll-handoff) | Alege firma și perioada cu sursele de personal pregătite. | Revizuiește excepțiile și confirmă dosarul privat de predare. | payroll-monthly-time | Refit direct · flux specializat |

### Clienți și Harvest AI

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Clienți (clients) | Caută firma după nume sau CUI și deschide dosarul ei. | Continuă direct cu documente, mesaje sau sarcinile lunii. | documents | Refit direct |
| Relații și solicitări noi (prospect-intake) | Adaugă sau deschide prospectul și notează solicitarea. | Consemnează următoarea revenire; nu se contactează automat nimeni. | clients | Refit direct · flux specializat |
| Tarife după volum și anexe (activity-tariff-annex) | Alege firma și perioada, apoi tariful declarat. | Compară estimarea cu numărul documentelor eligibile. | practice-fees | Refit direct · flux specializat |
| Dovezi angajamente și contracte (engagement-evidence) | Alege firma și referința contractului verificat. | Notează datele și dovezile; confirmă numai ce ai observat. | practice-runbook | Refit direct · flux specializat |
| Instrucțiuni permanente pe firmă (practice-runbook) | Alege firma și instrucțiunile de lucru. | Salvează sursele și versiunile pentru predare internă. | practice-worklog | Refit direct · flux specializat |
| Onorarii și încasări declarate (practice-fees) | Alege firma și luna, apoi notează sumele declarate. | Verifică onorariile separat de facturile clientului. | practice-worklog | Refit direct · flux specializat |
| Decizii de reînnoire contracte (contract-renewal-decisions) | Alege contractul și data de lucru explicită. | Consemnează decizia de reînnoire fără prelungire automată. | engagement-evidence | Refit direct · flux specializat |
| Planul cabinetului și jurnalul de timp (practice-worklog) | Alege firma și luna; selectează serviciul sau timpul declarat. | Urmărește planul și estimările interne. | practice-fees | Refit direct · flux specializat |
| Harvest AI (harvest-ai) | Încarcă lista de firme și verifică sugestiile de mapare. | Confirmă doar rândurile și datele pe care le-ai verificat. | clients | Refit direct · flux final |
| Analiză exporturi contabile (harvest-migration) | Selectează exporturile și clasifică tabelele local. | Verifică referințele; confirmă doar importul firmelor potrivite. | historical-staging | Refit direct · flux final |
| Reconciliere poziții deschise la migrare (opening-items-migration) | Alege firma și lotul cu poziții deschise la migrare. | Compară soldurile pe partener, sens și monedă. | historical-ledger | Refit direct · flux specializat |
| Control balanțe istorice (historical-ledger) | Alege firma și perioada sursei istorice. | Compară solduri și mișcări declarate fără postare contabilă. | historical-staging | Refit direct · flux specializat |
| Registru istoric privat (historical-staging) | Alege firma și adaugă referințele istorice verificate. | Păstrează proveniența și revizuiește fiecare înregistrare. | historical-ledger | Refit direct · flux specializat |
| Digest lunar privat client (private-client-digest) | Alege firma și luna; selectează rapoartele și obligațiile. | Verifică digestul privat; publicarea este separată. | hub | Refit direct · flux specializat |
| Spațiu client (hub) | Deschide firma și conversația sau materialul vizat. | Scrie și confirmă mesajul, raportul ori obligația pe care o trimiți. | clients | Refit direct · flux specializat |
| Ghid de pornire (!onboarding-open) | Urmează ghidul de configurare a cabinetului. | Adaugă firmele și verifică conexiunile necesare. | clients | Refit direct · flux final |

### Proiecte, echipă și calitate

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Responsabili pe firme (team-firm-responsibilities) | Alege firma și membrii care au deja acces. | Salvează responsabilul principal și rezerva fără a schimba accesul. | team-task-responsibilities | Refit direct · flux specializat |
| Cronometru privat pe sarcină (owner-task-timer) | Alege firma și sarcina existentă. | Pornește și oprește explicit intervalul; verifică istoricul. | practice-worklog | Refit direct · flux specializat |
| Responsabili pe sarcini (team-task-responsibilities) | Alege firma și sarcina, apoi responsabilul. | Confirmă responsabilitatea, nu permisiunile sau starea sarcinii. | team-capacity | Refit direct · flux specializat |
| Capacitatea echipei (team-capacity) | Alege perioada și echipa sau firma relevantă. | Compară minutele planificate cu sarcinile repartizate. | team-handover | Refit direct · flux specializat |
| Predări și acoperire echipă (team-handover) | Alege firma și predarea planificată. | Verifică acoperirea și responsabilitățile înainte de confirmare. | team-firm-responsibilities | Refit direct · flux specializat |
| Proiecte și angajamente interne (practice-projects) | Alege firma și proiectul de lucru. | Definește obiectivul și deschide pașii sau bugetul proiectului. | practice-milestones | Refit direct · flux specializat |
| Modele de pași și jaloane (practice-milestones) | Alege proiectul și modelul de pași. | Previzualizează și confirmă datele explicite ale jaloanelor. | project-budget | Refit direct · flux specializat |
| Buget și timp pe proiect (project-budget) | Alege proiectul și datele planului comparabil. | Verifică minutele selectate și costurile declarate. | practice-projects | Refit direct · flux specializat |
| Revizuire lunară de calitate (monthly-quality) | Alege firma și luna, apoi criteriile și sursele relevante. | Consemnează verificarea privată fără certificare fiscală. | fiscal-artifact-package | Refit direct · flux specializat |

### Bancă și rapoarte

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Conturi bancare așteptate (bank-expected-accounts) | Alege firma și conturile bancare declarate. | Consultă intervalele observate în extrasele existente. | bank-continuity | Refit direct · flux specializat |
| Control solduri extrase (bank-statement-controls) | Alege extrasul și introdu soldurile independente declarate. | Compară rulajele și diferențele; nu confirma soldul oficial. | bank-row-review | Refit direct · flux specializat |
| Continuitatea extraselor (bank-continuity) | Alege firma, contul și intervalul extraselor. | Consultă suprapunerile și golurile observate. | bank-statement-controls | Refit direct · flux specializat |
| Excepții de tranzacții bancare (bank-row-review) | Alege extrasul și tranzacția nealocată. | Consemnează decizia de verificare fără alocarea plății. | bank | Refit direct · flux specializat |
| Bancă (bank) | Alege firma și importă sau deschide extrasul. | Compară tranzacțiile cu documentele înainte de asociere. | bank-continuity | Integrare specializată finanțe |
| PFA · dovezi de încasări și plăți (pfa-classified-evidence) | Alege firma, luna și sursele fiecărei încasări sau plăți. | Verifică clasificarea și explicația; fără calcul de deductibilitate. | cashbook | Refit direct · flux specializat |
| Jurnal de numerar (cashbook) | Alege firma, luna și soldul inițial declarat. | Consemnează intrările, ieșirile și corecțiile pe documente. | management | Refit direct · flux specializat |
| Avansuri și justificări interne (advance-settlement) | Alege firma și avansul de justificat. | Compară dovezile și restituirile declarate; nu executa plăți. | cashbook | Refit direct · flux specializat |
| Cecuri și bilete la ordin · evidență (payment-instrument-evidence) | Alege firma și referința cecului sau biletului la ordin. | Notează suma, datele și rezultatul observat, fără emitere. | tracker | Refit direct · flux specializat |
| Încasări și plăți (tracker) | Alege firma și moneda pentru scadențe și sume rămase. | Deschide partenerul sau cazul de urmărire pentru detalii. | partner-aging | Integrare specializată finanțe |
| Furnizori și clienți (counterparties) | Alege firma și partenerul documentat în facturi. | Consultă documentele sau situația scadențelor pe monedă. | partner-aging | Refit direct · flux specializat |
| Cazuri de urmărire creanțe (receivable-followup-cases) | Alege firma, factura eligibilă și cazul de urmărire. | Notează promisiunea, disputa ori acțiunea declarată. | tracker | Refit direct · flux specializat |
| Scadențe și fișe parteneri (partner-aging) | Alege firma, partenerul și moneda. | Compară scadențele și diferențele înainte de reconciliere. | tracker | Refit direct · flux specializat |
| Rapoarte interne (management) | Alege firma, perioada și moneda pentru raport. | Verifică situațiile interne și descarcă CSV pentru selecția aleasă. | invoice-evidence | Integrare specializată finanțe |
| Evidența facturilor · cumpărări și vânzări (invoice-evidence) | Alege firma, perioada și tipul facturilor. | Compară baza, TVA și totalul înscris; inspectează excepțiile. | management | Refit direct · flux specializat |

### Deconturi retail și online

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Control comandă–livrare–factură (sales-delivery-match) | Alege firma, livrarea observată și factura aprobată. | Compară explicit cantitățile și liniile, fără postare. | sales-rma | Refit direct · flux specializat |
| Observații picking și packing (sales-pickpack) | Alege firma și poziția comenzii de lucru. | Notează cantitățile observate și diferențele, fără rezervare. | sales-delivery-match | Refit direct · flux specializat |
| Inspecție retururi RMA (sales-rma) | Alege firma și evenimentul de retur eligibil. | Consemnează inspecția fără credit note, stoc sau rambursare. | sales-delivery-match | Refit direct · flux specializat |
| Borderouri ramburs curier (courier-settlements) | Alege firma și borderoul CSV al curierului. | Verifică rambursurile, comisioanele și ajustările declarate. | settlement-bank-compare | Refit direct · flux specializat |
| Deconturi marketplace (marketplace-settlements) | Alege firma și decontul CSV marketplace. | Verifică brutul, comisionul și restituirile declarate. | settlement-bank-compare | Refit direct · flux specializat |
| Comparație decont–extras (settlement-bank-compare) | Alege decontul și pozițiile bancare eligibile. | Compară exact sumele înainte de revizuirea excepțiilor. | settlement-exception-review | Refit direct · flux specializat |
| Revizuire excepții decont (settlement-exception-review) | Alege decontul comparat și excepția observată. | Consemnează decizia privată și dovezile fără confirmarea plății. | settlement-bank-compare | Refit direct · flux specializat |
| Control încasări retail · Z (retail-tender-review) | Alege firma și raportul Z standard aprobat. | Compară încasările declarate pe numerar, card și altele. | z-evidence | Refit direct · flux specializat |

### Planificare și control financiar

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Planuri de tranșe (invoice-installments) | Alege firma și factura urmărită. | Verifică datele și sumele tranșelor planificate. | cash-forecast | Refit direct · flux specializat |
| Scenarii de flux de numerar (cash-forecast) | Alege firma, moneda și perioada scenariului. | Introdu soldul și fluxurile planificate; verifică diferențele. | invoice-installments | Refit direct · flux specializat |
| Dovezi reevaluare valutară la închidere (fx-close-evidence) | Alege firma, perioada și pozițiile valutare declarate. | Compară cursurile și valorile RON fără reevaluare oficială. | fx-review | Refit direct · flux specializat |
| Comparații valutare (fx-review) | Alege firma și valorile comparabile în valută. | Introdu cursul confirmat manual și verifică diferența. | fx-close-evidence | Refit direct · flux specializat |
| Propuneri de plată pentru verificare (payment-proposals) | Alege firma și facturile eligibile. | Confirmă sumele propuse pentru verificare, fără ordin de plată. | tracker | Refit direct · flux specializat |
| Confirmări de sold parteneri (balance-confirmation) | Alege firma, partenerul și facturile eligibile. | Compară soldul confirmat extern cu suma documentată. | partner-aging | Refit direct · flux specializat |

### Instrumente contabile

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Revizuirea recurențelor comerciale (commercial-occurrence-reviews) | Alege firma și contractul cu recurență existentă. | Consemnează apariția revizuită, renunțată sau ratată. | commercial | Refit direct · flux specializat |
| Consum și tarif pe indici (commercial-meter-worksheets) | Alege firma, contractul și indicii declarați. | Compară consumul și tariful cu sursele independente. | commercial | Refit direct · flux specializat |
| Ciorne comerciale (commercial) | Alege firma și ciorna comercială, catalogul sau contractul. | Verifică articolele și datele; nu se emite factură fiscală. | customer-orders | Refit direct · flux dedicat |
| Comenzi clienți de lucru (customer-orders) | Alege firma și creează comanda de lucru. | Consemnează progresul declarat înainte de observațiile de livrare. | sales-pickpack | Refit direct · flux specializat |
| Liste private de prețuri (partner-price-lists) | Alege firma, partenerul și articolul cu valabilitate. | Verifică prețul și simularea exactă a reducerii. | commercial | Refit direct · flux specializat |
| Buget pe mai multe luni · centru / proiect (annual-centre-budget) | Alege firma, centrul ori proiectul și intervalul pe luni. | Compară planul cu realizările declarate. | cost-centres | Refit direct · flux specializat |
| Centre de cost (cost-centres) | Alege firma, luna și centrul de cost. | Consemnează bugetul și cheltuielile declarate pentru comparație. | annual-centre-budget | Refit direct · flux specializat |
| Cheltuieli și venituri în avans (deferred-schedules) | Alege firma, direcția și moneda repartizării. | Verifică planul lunar estimativ și istoricul. | journal-drafts | Refit direct · flux specializat |
| Plan de conturi de lucru (work-accounts) | Alege firma și definește conturile interne utilizate. | Revizuiește lista de lucru înainte de a crea note. | journal-drafts | Integrare specializată finanțe |
| Corecții în masă pe conturile ciornelor (journal-bulk-correction) | Alege firma, contul și maximum douăzeci de ciorne nepostate. | Previzualizează schimbarea și confirmă explicit înainte de aplicare. | journal-drafts | Refit direct · flux specializat |
| Ciorne note contabile (journal-drafts) | Alege firma, perioada și conturile ciornei contabile. | Verifică echilibrul debit-credit și salvează ciorna. | draft-trial-balance | Integrare specializată finanțe |
| Vederi salvate ale ciornelor (draft-report-views) | Alege firma și selecția conturilor sau filtrul literal. | Salvează vederea pentru a o reutiliza fără postare. | draft-trial-balance | Refit direct · flux specializat |
| Control rulaje și solduri declarate (current-account-rollforward) | Alege firma, contul și perioada ciornelor. | Compară rulajul cu soldurile inițiale și finale declarate. | draft-account-activity | Refit direct · flux specializat |
| Fișă de activitate pe cont · ciorne (draft-account-activity) | Alege firma, perioada și contul din instantaneul ciornelor. | Consultă mișcarea cumulată și urmărește sursa. | draft-trial-balance | Refit direct · flux specializat |
| Balanță de control a ciornelor (draft-trial-balance) | Alege firma și perioada ciornelor salvate. | Verifică totalurile debit-credit; nu este balanță oficială. | work-month-seal | Refit direct · flux specializat |

### Stocuri și bunuri

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Bunuri și vehicule (work-assets) | Alege firma și fișa bunului sau vehiculului. | Verifică datele și termenele de service sau inspecție. | asset-lifecycle | Refit direct · flux dedicat |
| Evenimente de viață ale bunurilor (asset-lifecycle) | Alege firma și bunul existent. | Consemnează modernizarea, suspendarea ori ieșirea declarată. | asset-inventory | Refit direct · flux specializat |
| Inventarul bunurilor individuale (asset-inventory) | Alege firma și inventarul bunurilor active. | Compară starea fizică și locul observat; verifică fotografia. | asset-custody | Refit direct · flux specializat |
| Custodia și predarea bunurilor (asset-custody) | Alege firma și bunul care își schimbă locul sau custodia. | Consemnează predarea și responsabilitatea declarată. | work-assets | Refit direct · flux specializat |
| Kilometraj și consum vehicule (vehicle-fuel) | Alege firma, vehiculul și observația de kilometraj. | Consemnează consumul cu date complete și comparabile. | work-assets | Refit direct · flux specializat |
| Proiecții de amortizare internă (asset-depreciation) | Alege firma și bunul, costul și datele declarate. | Verifică proiecția lunară fără efect fiscal. | asset-lifecycle | Refit direct · flux specializat |
| Gestiune stocuri (stock-work) | Alege firma și gestiunea sau articolul de lucru. | Verifică articolele și pragurile înainte de inventar. | stock-counts | Refit direct · flux dedicat |
| Inventare fizice de lucru (stock-counts) | Alege firma, gestiunea și fotografia inventarului. | Introdu cantitățile faptice și verifică diferențele. | stock-replenishment | Refit direct · flux specializat |
| Necesar de aprovizionare (stock-replenishment) | Alege firma și gestiunea cu praguri stabilite. | Consultă lipsurile și propunerile înainte de achiziție. | supplier-quotes | Refit direct · flux specializat |
| Loturi și termene de expirare (stock-lots) | Alege firma, gestiunea și articolul din lot. | Consemnează sursa și data de expirare observată. | stock-counts | Refit direct · flux specializat |
| Repartizarea costurilor accesorii (stock-landed-cost) | Alege firma și pozițiile de cost declarate. | Verifică repartizarea exactă, fără evaluarea oficială a stocului. | stock-work | Refit direct · flux specializat |
| Abateri consum și rezultat (production-variance-evidence) | Alege firma și rețeta sau producția observată. | Compară consumul și rezultatul cu planul, fără execuție. | stock-recipes | Refit direct · flux specializat |
| Contribuție pe produs · selecție (product-contribution-evidence) | Alege firma și poziția de produs eligibilă. | Compară netul înscris cu costul direct comparabil declarat. | production-variance-evidence | Refit direct · flux specializat |
| Rețete și necesar materiale (stock-recipes) | Alege firma și articolul sau rețeta reutilizabilă. | Verifică materialele și cantitățile simulate, fără consum efectiv. | production-variance-evidence | Refit direct · flux specializat |

### Aprovizionare și recepție

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Oferte furnizori (supplier-quotes) | Alege firma, articolul, cantitatea și moneda comparabile. | Compară ofertele eligibile înainte de angajament. | purchase-commitments | Refit direct · flux specializat |
| Angajamente de cumpărare (purchase-commitments) | Alege firma și oferta sau planul de cumpărare. | Verifică termenul și sursa înainte de salvarea angajamentului. | purchase-receipts | Refit direct · flux specializat |
| Recepții declarate și diferențe (purchase-receipts) | Alege firma și angajamentul existent. | Consemnează cantitățile acceptate, respinse și rămase. | procurement-match | Refit direct · flux specializat |
| Control comandă–recepție–factură (procurement-match) | Alege firma, achiziția, recepția și factura verificată. | Compară diferențele fără postare sau plată. | invoice-evidence | Refit direct · flux specializat |

### Taxi și transport

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Dosar taxi (taxi-desk) | Alege firma și luna pentru dosarul taxi. | Verifică rapoartele Z, vehiculele și dovezile necesare. | z-evidence | Refit direct · flux dedicat |

### Noutăți și finanțări

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Noutăți și finanțări (fiscal-news) | Alege articolul relevant și verifică data și sursa originală. | Separă noutatea de obligațiile confirmate în dosarul firmei. | grant-finder | Refit direct · flux specializat |
| Finanțări și fonduri UE (grant-finder) | Caută oportunitatea în sursele oficiale și verifică termenul. | Deschide analiza pentru firma interesată, fără promisiuni de eligibilitate. | grant-reviews | Refit direct · flux specializat |
| Analize finanțări (grant-reviews) | Alege firma și oportunitatea de analizat. | Verifică cerințele și dovezile înainte de a pregăti dosarul privat. | grant-finder | Refit direct · flux specializat |

### Integrări și cabinet

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Conexiuni (connections) | Alege serviciul și verifică starea conexiunii. | Urmează autorizarea și verificarea pe firmă numai când ai acces. | anaf | Refit direct · flux specializat |
| Sorted · gestiune (sorted-cabinet) | Alege firma și conexiunea Sorted autorizată. | Consultă instantaneele verificate de stoc și sursa. | stock-work | Refit direct |
| Ecosistem software (connectors) | Alege furnizorul software și firma autorizată. | Verifică datele disponibile sau cererea de integrare. | connections | Refit direct · flux specializat |
| ANAF / SPV (anaf) | Verifică autorizarea certificatului și selectează firma eligibilă. | Preia facturile; confirmă datele după verificare. | documents | Refit direct |
| Control pachet export SAGA (export-manifest-control) | Alege firma și pachetul XML deja exportat. | Compară originalul și identitățile salvate înainte de rezultat. | export-import-results | Refit direct · flux final |
| Rezultat import SAGA declarat (export-import-results) | Alege firma și exportul pentru care ai rezultatul SAGA. | Consemnează manual rezultatul pe identități, fără confirmare automată. | export-manifest-control | Refit direct · flux final |
| Export SAGA (exports) | Verifică ediția SAGA, alege firma și perioada exportului. | Pregătește lotul eligibil; verifică pachetul înainte de import. | export-manifest-control | Integrare separată |
| Inventarul referințelor de stocare (recovery-integrity) | Alege referința sau sursa de stocare de verificat. | Consultă forma și metadatele, fără operațiune de restaurare. | audit | Refit direct · flux final |
| Jurnal activitate (audit) | Alege perioada și caută acțiunea cabinetului. | Deschide sursa dacă ai nevoie de contextul exact. | accountant-activity | Refit direct · flux final |
| Echipă (!team-manager) | Alege colaboratorul sau invitația și verifică firmele atribuite. | Confirmă explicit acordarea sau revocarea accesului. | !account-security | Refit direct · flux final |
| Securitate cont (!account-security) | Consultă parola, configurarea 2FA și sesiunile active. | Confirmă numai schimbarea de securitate pe care o dorești. | !team-manager | Refit direct · flux final |

### Documente și lună

| Ecran / rută | Începe aici | Verifică / continuă | Legătură | Acoperire în refit |
|---|---|---|---|---|
| Centrul de control contabil (accountant-control) | Alege firma ori toate firmele și luna pentru a vedea ce necesită atenție. | Verifică întâi acțiunile restante; deschide dosarul sursă. | daily-review | Refit direct · flux final |

## Rute de structură

Acasă, Toate instrumentele, cinci spații zilnice (Lucru, Clienți, Bani, Dezvoltare, Setări), 13 spații specializate și rutele topic existente: refit direct de navigare / sistem vizual, acces păstrat. Clienții și colaboratorii nu primesc navigarea privată a contabilului.
