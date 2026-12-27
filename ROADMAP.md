# Harvest Conta — analiză concurențială și plan de dezvoltare
**Verificat 27 decembrie 2026.** Obiectiv: sistem de lucru pentru cabinete de orice dimensiune și departamente financiare interne, interoperabil cu ERP și contabilitate existentă. Nu este încă un sistem complet de contabilitate; nu promite conformitate fiscală fără verificare contabilă, certificate și validarea pe date reale autorizate.

## Produse comparate (surse oficiale)
| Produs | Puncte forte documentate | Harvest: situație și pași |
|---|---|---|
| [SAGA C/WEB](https://www.sagasoft.ro/saga-c.php) | Partidă dublă, stocuri, salarii, SAF-T, e-Transport, import bancă și ridesharing | XML facturi și test SAGA WEB disponibile; import efectiv necesită confirmare. Rapoarte Z centralizate, nu note contabile. |
| [SmartBill Conta](https://www.smartbill.ro/produse/conta) și [ManagerConta](https://www.smartbill.ro/produse/managerconta) | Preluare e-Factura, audit diferențe, declarații/recipise, plan de conturi, salarizare, rapoarte lunare | SPV/e-Factura parțial; importul/validarea contabilă, bilanțurile, declarațiile și auditul SPV sunt etape distincte. |
| [Keez](https://app.keez.ro/help/client/mobile_app/contabilitate_mobil.html) | Portal mobil, documente căutabile, rapoarte, obligații fiscale și [Connect](https://app.keez.ro/help/client/web_app/connect.html) | Portal mobil, OCR, dosare lunare, căutare în arhivă și spațiu client: mesaje private, rapoarte PDF publicate/revocate și obligații introduse explicit de contabil. Notificările rămân în aplicație. |
| [NextUp ERP](https://nextup.ro/articole/ce-module-are-un-erp-si-cum-alegi-solutia-potrivita-pentru-afacerea-ta/) / [Nexus ERP](https://www.nexuserp.ro/program-de-contabilitate) | Multi-societate, operațiuni comerciale, proiecte, stocuri, producție, salarii, raportare și integrări | Separarea cabinetelor existentă; echipe, acces pe firme, centre de cost, rapoarte și importuri ERP trebuie dezvoltate. |

## Interoperabilitate
- ANAF e-Factura: XML UBL, arhive ZIP, citire SPV cu autorizarea certificatului; nu se trimit documente automat.
- SAGA Desktop: XML; SAGA WEB: cheie și coadă de import; test per firmă.
- FGO REST v2: [documentație](https://api.fgo.ro/docs), [OpenAPI](https://api.fgo.ro/docs/openapi/v2.json). Implementat acces per firmă, verificare dreptului facturi:citire și previzualizare facturi emise max. 25/30 zile. Importul contabil și sincronizarea rămân de validat.
- Oblio: [API](https://www.oblio.eu/api/). Token OAuth din secret, verificare company CUI și citire nomenclator; previzualizare facturi max. 25/7 zile. Nu urmăm linkuri PDF furnizate din răspunsuri și nu salvăm date de client din listă.
- SmartBill Facturare/Gestiune: [API v3](https://api.smartbill.ro/), [specificație](https://api.smartbill.ro/smartbill-api-spec.yaml). Test și previzualizare a nomenclatorului TVA cu token dedicat. Nu pretinde listare/import facturi neconfirmate.
- SmartBill Conta: [API separat](https://api.smartbill.ro/conta/); login specific, rapoarte și balanță. În plan; nu solicităm parola generală a contabilului pentru o integrare nevalidată.
- [Facturis Online](https://facturis-online.ro/apidoc/): API documentat, DBF/XML; în plan mapare și validare.
- [WinMENTOR Enterprise REST](https://portal.winmentor.ro/wme/produse/web-rest-server/) și [format WinMENTOR](https://download.winmentor.ro/WinMentor/Documentatie/22_Structuri%20import%20din%20alte%20aplicatii/Facturi%20de%20intrare.pdf): în plan, punte locală securizată. Nu expune ERP-ul local la internet.
- [Nexus](https://www.docs.nexuserp.ro/articol/citire-facturi-clienti/4340): Web API ERP, citire/scriere. În plan, conector local autorizat și mapare.
- [CIEL](https://ciel.ro/wp-content/uploads/docs/Fisa_produs_CIEL_Conta_Standard_V7_EN.pdf): importuri/exporturi în fișiere, versiunea exactă trebuie verificată.
- Fișiere neutre: UBL, PDF, CSV, CAMT deja disponibile. Formatele proprietare se adaugă doar după un exemplu validat și test cu software-ul destinat.

## Ordinea de implementare
1. **Interoperabilitate și portofoliu:** catalog conectori cu chei criptate per CUI, acces de citire explicit și diagnostic; API import cu mapare și deduplicare, identitate furnizor/document, original verificabil și audit. Căutare/indexare FTS5 documente, paginare și filtre implementate.
2. **Cabinet profesional:** rol administrator / contabil / colaborator cu acces explicit pe firme, invitații și revocare, autentificare MFA, audit operațiuni și termene fiscale configurabile. Spațiul client este implementat: conversații per firmă, PDF-uri publicate/revocate și obligații introduse de contabil, confirmate manual; nu calculează taxe și nu efectuează plăți. Notificările fără servicii plătite pornesc în aplicație. Portofoliul lunar prioritizează firmele după termene, corecturi, documente și confirmări, fără a pretinde depunerea declarațiilor. Export ZIP privat cu originale și inventar CSV, verificare SHA-256, maximum 100 documente / 20 MB (10 MB per fișier).
3. **Financiar:** Registru de urmărire a facturilor aprobate implementat (sens și scadență confirmate manual, plăți parțiale în unități minore exacte, solduri per monedă, stornări auditate; fără transferuri). Registru orientativ clienți/furnizori implementat, fără afirmații privind soldurile. În plan: asociere bancară parțială și multiple facturi, casa, plan de conturi, jurnal, balanță, centre de cost, valută istorică. Reconciliere verificată; nu se inventează sume sau solduri.
4. **ERP și raportare:** gestiune/stocuri, intrări/ieșiri, amortizare, salarizare și pontaj; SAF-T/D406, D112 și celelalte declarații, e-TVA, e-Transport, recipise SPV. Implementare pe specificații oficiale actuale, testare cu Beni și validare înainte de depunere. Nicio declarație sau plată automată fără aprobarea explicită.
5. **Producție comercială:** politici de acces și recuperare, testare securitate/izolare, GDPR, backup/restaurare, retenție, consum și monitorizare costuri. Pilotul rămâne numai pentru date fictive; nu activăm abonamente plătite fără decizie separată.

Conectorii FGO/Oblio/SmartBill au logică de verificare și previzualizare bazată pe documentație și teste cu răspunsuri simulate. Conectarea reală necesită chei autorizate individual și, în funcție de furnizor, un abonament compatibil. Niciun conector nou nu emite, modifică, transmite sau șterge facturi.

## Solicitări de integrare
Formularul din Ecosistem software și portalul clientului oferă lista de produse, versiune și descriere. Cererea se salvează criptat, cu acces doar pentru expeditor. Destinatarul este fix: adrian@sorted.works. Relay-ul semnat Harvest → Sorted folosește infrastructura de email existentă, fără parole în browser și fără DNS schimbat; dacă relay-ul nu este verificat, formularul prezintă un draft de email explicit. Nu se transmit date de cabinet automat.

## Agenda operațională pentru lansare (ordine de execuție)
- [x] Flux documente mobile, dosare, OCR, export SAGA, bancă, mesaje, obligații, rapoarte, portofoliu, arhivă și încasări/plăți urmărite.
- [x] Schimbarea parolei cu verificarea parolei actuale, rotația sesiunii, revocarea sesiunilor și invitațiilor individuale în cadrul firmei; implementate și verificate cu date sintetice pe mobil și desktop.
- [x] MFA opțional: [TOTP RFC 6238](https://www.rfc-editor.org/info/rfc6238/), secrete criptate, coduri de recuperare unice, prevenire reutilizare, reautentificare și rotație sesiuni; testat cu D1 local pe mobil și desktop. Recuperarea publică a contului numai după verificarea identității.
- [x] Echipe: invitații private, atribuiri pe firme, consultarea documentelor originale și sarcinilor, revocare imediată; colaboratorul nu poate accesa rutele contabile generale. Pilot: 3 conturi/invitații în așteptare cumulat, 12 invitații emise în total. Revocarea contului este permanentă; descărcările sunt auditate. Testat pe D1 local, mobil și desktop.
- [ ] Extinderea drepturilor de lucru ale colaboratorilor doar după audit și teste explicite pentru fiecare rută de scriere.
- [x] Onboarding portofoliu: import CSV generic Denumire/CUI/Email opțional, previzualizare locală și selecție explicită; format UTF-8 sau Windows-1250, 50 firme/lot, maximum 128 KB, deduplicare și limită pilot verificate atomic. Nu este un format proprietar SAGA și nu validează firmele la ANAF. Testat pe D1 local, mobil și desktop.
- [ ] Ghid demonstrativ interactiv fără date reale, șabloane pentru onboarding și pregătirea primei luni.
- [x] Închidere lunară : profiluri orientative Standard, Taxi/transport, PFA servicii, SRL general, selecție explicită de până la 20 firme și elemente interne/solicitări către clienți, termen manual opțional, previzualizare pe firmă, generare atomică idempotentă și audit. Sarcinile existente nu se redeschid și nu se modifică. Fără termene fiscale presupuse sau emailuri automate. Testat pe D1 local, mobil și desktop.
- [ ] Șabloane personalizate per cabinet, memento-uri în aplicație, exporturi delimitate și urmărite.
- [x] Registru clienți/furnizori: din facturile aprobate/exportate ale unei firme, data emiterii, interval maximum 31 de zile și 500 documente, identități documentate, sume brute exacte per monedă, facturi ambigue și valori negative/lipsă/nesuportate excluse și semnalate. Linkuri la documente; nu pretinde solduri, cifră de afaceri, profit sau compensare note de credit. Testat pe D1 local, mobil și desktop.
- [ ] Asociere bancară parțială și tranzacții multiple; reconciliere manual validată, monede separate.
- [ ] Conectori și importuri conform API oficial, mapare verificată, deduplicare și proveniență; nicio transmitere sau scriere automată.
- [ ] Gestiune, jurnal, plan de conturi, balanță; apoi SAF-T/D406, salarizare, declarații, e-TVA și e-Transport doar cu specificații oficiale, teste și validarea contabilului.
- [ ] Lansare: restaurare backup testată, retenție, GDPR, audit de izolare, monitorizare costuri, documentație și validare pe date autorizate înainte de abonamente.
