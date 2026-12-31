# Harvest Conta · Urmărirea implementării

Bifa indică implementare verificată prin teste în depozit. Verificarea în producție și probele cu serviciile externe se consemnează separat. Un rând parțial rămâne deschis. În GitHub se păstrează numai exemple sintetice.

## Dovezi și limite

- E, F · test/notification-trail.test.js, test/browser/trail.spec.js. Traseul lucrărilor: număr pe meniu, apoi pe firmă și pe butonul ei, apoi lucrarea. Ecranul Astăzi arată întâi un singur pas următor. Numerele vin din lucrările reale și scad când lucrarea este rezolvată; știrile și finanțările, când sunt citite. Lista de termene arată numai grupele cu lucrări.
- E06 · test/paper-requests.test.js, test/browser/papers.spec.js. „Cere actele lipsă” propune pentru fiecare firmă ce a trimis în ultimele trei luni și lipsește acum; fără istoric nu presupune nimic. Firmele, lista fiecăreia și mesajul se văd înainte de trimitere. Fiecare firmă se trimite separat: cele nereușite rămân bifate, iar o cerere deschisă nu se repetă. Clientul vede cererea și mesajul în portal; nu se trimite email sau SMS. Atribuirile în lot există separat, iar verificarea în lot privește numai facturile electronice curate.
- D01 · test/form-directory.test.js. Un singur registru: consultare, antet, generare, validator, PDF, semnare, depunere și urmărire sunt câmpuri separate, cu pachetul ANAF și versiunea validatorului pe perioadă. Testul compară lista ecranului Declarații și pachetele ANAF cu registrul. Pachete indexate numai pentru D100, D112, D300 și D394; pentru rest se deschide pagina oficială.
- D03 · test/browser/declarations.spec.js. Antetul corect duce numai la „neverificată în programul ANAF”. Contabilul consemnează rezultatul DUKIntegrator: versiune, oră, erori, amprenta fișierului. Un fișier cu erori nu poate fi marcat depus, nici direct prin server; un fișier înlocuit pornește fără rezultat. Rezultatul este declarat de contabil, nu citit din program.
- H · test/browser/month.spec.js. SAGA C: contabilul alege o dată un folder de pe calculator (Chrome sau Edge), iar loturile XML ajung în subfolderul fiecărei firme, sunt recitite și comparate; un fișier existent nu este înlocuit. Testat cu un folder simulat de browser, nu cu SAGA C. Importul și validarea în SAGA rămân manuale.
- E, F · test/month-flow.test.js, test/notifications.test.js, test/browser/month.spec.js. Ecranul Astăzi ține luna pentru toate firmele: decizie de cont o singură dată pe furnizor, aprobare în grup numai pentru facturi electronice care trec toate controalele, lot SAGA pe fiecare firmă, lista clienților. Pozele și scanările se deschid individual. Meniul contabilului nu mai trece prin pagini intermediare.
- I · test/notifications.test.js, test/browser/month.spec.js. Un singur centru de notificări: termene, loturi SAGA respinse, autorizare ANAF expirată, mesaje și acte de la clienți, formulare ANAF schimbate, știri, apeluri românești deschise cu termen. Lucrările dispar când sunt rezolvate, nu când sunt citite. Anunțul pe ecran funcționează cât timp Harvest este deschis și nu conține nume de firme.
- D · test/declaration-desk.test.js, test/browser/declarations.spec.js. Declarațiile firmei se propun din răspunsurile contabilului. D300 se completează din facturile aprobate, numai cu 21% și 11%, în lei, fără taxare inversă sau TVA la încasare; restul se afișează cu motivul. D112, D100, D390, D394 și D406 se generează în programul de contabilitate și se verifică la antet. ANAF nu oferă depunere directă pentru acestea: semnarea și încărcarea rămân ale contabilului.
- J11 · test/close-studio-native.test.js. Soldurile inițiale se compară cu dosarul anual aprobat; diferențele se afișează pe cont. Valorile balanței sunt încărcate de contabil.
- B05 · `test/invoice-origins.test.js`. XML identic din email și ANAF: o pereche, o singură aprobare. O rectificare rămâne separată.
- B10 · `test/registry-observation.test.js`, `test/vies-read.test.js`. Indisponibil, negăsit și invalid sunt rezultate distincte. ONRC nu are interogare automată.
- D09, D11, D12, D14 · `test/declaration-comparison.test.js`. Fișe de comparare cu valori introduse de contabil, cu documente și motiv. Nu calculează salarii și nu generează declarația.
- E08 · `test/task-cover.test.js`. Înlocuire cu istoric și revenire automată, numai la firmele atribuite.
- G05, J04 · `test/acceptance-ledger-intake.test.js`. Același act la cabinet și prin portal rămâne unul singur. Diferența de un ban, contul arhivat și luna sigilată sunt refuzate.
- G10 · `test/amef-check.test.js`. Verificare locală a antetului XML A4202; nu este recipisă.
- H01, H02 · `test/connection-evidence.test.js`, `test/connection-overview-native.test.js`. Firma, operațiunea, ultima reușită și pasul următor. „Configurat”, „Acces verificat”, „Sincronizat”, „Expirat” și „Eroare” au dovezi diferite; „Sincronizat” există numai pentru ANAF.
- H03 · `test/connection-evidence.test.js`. Ediție, cost de verificat la furnizor, date transferate și oprirea accesului pentru fiecare serviciu.
- I04 · `test/briefing-review.test.js`. Același act din mai multe surse apare o dată; modificarea ulterioară apare separat.
- B07 · `test/anaf-notices.test.js`, `test/fiscal-account-evidence.test.js`. Notificările deschise apar în „Astăzi” și în alerte; fără termen verificat rămân la „Fără termen”. Închiderea cere răspuns și recipisă. Introducerea este manuală, din SPV.
- F07 · `test/browser/access.spec.js`. Tastatură, focus, contrast, text minim 11 px, mișcare redusă, la 320, 390, 683, 768 și 1366 px.
- G01 · `test/browser/correction.spec.js`. La 390 × 844, încărcarea, corectura și mesajele se văd fără derulare.
- G04 · `test/document-corrections.test.js`. Zona marcată ajunge la client, fotografia nouă răspunde corecturii, originalul respins rămâne în istoric.
- H11 · `test/bank-allocation.test.js`. Alocare pe mai multe facturi, rest explicat ca avans, retur, curs sau comision, anulare cu istoric.
- J06 · `test/cashbook.test.js`. Sold zilnic, documente lipsă, transferuri, POS separat, diferență față de luna vecină.
- B03 · `test/anaf-auto-sync.test.js`, `test/browser/anaf-auto.spec.js`. Acoperire pe firme, interval neacoperit, reluare manuală. Importul de noapte este oprit implicit, cu frecvență, buget, jurnal, oprire și alertă la autorizare expirată. Probe cu ANAF simulat.
- B04 · `test/anaf-access.test.js`, `test/anaf-auto-sync.test.js`. Verificarea aparține firmei și CUI-ului; un mandat refuzat oprește rulările următoare.
- C02 · `test/fiscal-rules.test.js`. Fiecare versiune are act, articol, publicare, vigoare, perioade și aprobator; acoperă cel mult un an. Cele două versiuni moștenite nu au data publicării și aprobatorul confirmate. Înregistrarea nu extinde singură calculul.
- C04 · `test/fiscal-rules.test.js`. Retragerea oprește controlul, arată declarațiile afectate și creează cereri de analiză. Dosarul închis nu se modifică.
- E04 · `test/fiscal-rules.test.js`, `test/monthly-readiness.test.js`. „Verificat, fără obligații”, „Aplicabilitate neverificată” și „Profil fiscal necompletat” sunt răspunsuri distincte; toate blocajele sunt listate.
- D02 · `test/platform-jobs.test.js`. Verificare zilnică a paginilor și fișierelor ANAF indexate. O diferență oprește numai XML-ul candidat al formularului, până la revizuirea administratorului. Prima observare este referința; se compară dimensiunea și data fișierului, nu regulile din interior.
- D04 · `test/anaf-validator-native.test.js`, `test/anaf-pdf-native.test.js`. Destinația și consimțământul se confirmă pentru fiecare trimitere; refuzul și indisponibilitatea nu devin validare.
- I06 · `test/news-tasks.test.js`. Firme propuse după profilul fiscal, confirmare, o sarcină pe firmă și știre. Sarcina rămâne după ieșirea știrii din flux.
- I07 · `test/platform-jobs.test.js`. Preluare zilnică a noutăților, o rulare pe zi, rezultat și oprire în Starea platformei.
- K02 · `test/rights-matrix.test.js`. Toate rutele API: anonim, coleg, client, alt cabinet și cont dezactivat. Titularul are rolul de manager; nu există un rol separat.
- K03 · `test/data-care.test.js`, `test/mfa.test.js`, `docs/SECURITATE-SI-RESTAURARE.md`. Resetarea 2FA de către titular, avertizare vizibilă pentru titularul fără 2FA, cheie anterioară la rotație. 2FA nu este impus.
- K04 (parțial) · `test/data-care.test.js`. Inventar, copie a datelor și închiderea contului de portal. Temeiul și termenele cer validare juridică.
- K05 (parțial) · `test/restore-drill.test.js`. Două dosare restaurate local. Producția cere o copie separată a R2 și pierderea maximă acceptată de cabinet.
- K06 · `test/data-care.test.js`, `test/restore-drill.test.js`. Incident la original lipsă, restaurare numai cu fișier identic, sigilarea lunii blocată.
- ANAF · [Ghid de conectare](ANAF-CONECTARE.md), test/anaf-delegation.test.js, test/browser/anaf.spec.js. Titularul certificatului poate autoriza cabinetul de pe alt calculator, printr-un link de 24 de ore, fără cont Harvest. Cabinetul nou cere accesul real, iar administratorul îl aprobă. Probele folosesc un ANAF simulat; autorizarea cu un certificat real rămâne de confirmat.
- K07 · Ecranele specializate se încarcă la prima deschidere (src/lazy-mount.js). Codul inițial a scăzut de la 719 KB la 353 KB comprimat. Stilurile rămân împreună, deoarece ordinea lor face parte din design.
- K08 · test/browser/start.spec.js. Documentele apar înaintea răspunsurilor ANAF și SAGA întârziate artificial cu 6 secunde. O verificare eșuată se anunță fără să blocheze actele.
- K10 · test/browser (inclusiv trimiterea unui act de client pe telefon), test/migration-populated.test.js. O bază cu date existente trece neschimbată prin migrări. Capturile fiecărei rulări CI se păstrează 14 zile pentru comparare vizuală, fără comparare automată de pixeli. În CI, toate ecranele contabilului pe telefon și laptop: erori de script, depășirea lățimii, ecrane goale. Pornirea a durat 1,9 secunde local, cu procesor încetinit de 4 ori și 20 Mbit/s. În CI pragul este mai larg din cauza mașinilor partajate.
- K11, K12 · test/platform-admin.test.js. Starea platformei: revizia și rularea de teste, migrarea aplicată față de cea așteptată, erori cu cod de suport, consum lunar și praguri cu avertizare la 80%. Citirea OCR rulează pe dispozitiv, deci nu produce cost de server. Facturile Cloudflare nu sunt citite automat.

- J02 · test/client-import.test.js. În CSV, forma juridică explicită creează profilul în același lot cu firma. Valoarea din fișier este vizibilă lângă CUI normalizat. Fără deducerea regimului fiscal din denumire sau din prefixul RO. Importul asistat are în continuare trei coloane.
- K01, K13 · [Acces și planuri](ACCES-SI-PLANURI.md), test/launch-pricing.test.js și test/client-import.test.js. Cazurile limită de dată și poziție sunt verificate în funcția de eligibilitate. Cererea de interes păstrează gratuitatea. Nu activează o subscripție.

- H12 · test/briefing-review.test.js, test/bnr-history.test.js. Moneda și unitatea, ultima publicație și data cerută, inclusiv în weekend. Arhiva nu înlocuiește data solicitată. Bara citește doar cotații, fără modificări în acte.
- I01–05 · test/public-intelligence.test.js, test/briefing-review.test.js. Vechimea ultimei preluări RSS pentru fiecare canal, filtre locale după titlu și surse reunite pentru același URL. Grupare conservatoare pentru titluri juridice identice cu număr, an și subiect. Un titlu modificat separat își păstrează propria stare. Fără inferențe de aplicabilitate. Rămân legăturile la articolul precis, revizuirea umană și analiza modificărilor pe același URL.

- H01–03 · test/connection-evidence.test.js. Rezultate distincte pe firmă și serviciu, căutare, filtru de erori, verificări anterioare și pași de remediere. Conturile fără probă de citire rămân neconfirmate. Verificarea anterioară unei erori nu poate fi reconstituită din ultima stare. Teste cu stări simulate, fără acces real la furnizori.
- H03–08 · Ghidul ecran și versiunea imprimabilă precizează metoda, limitele și oprirea accesului. Abonamentele și tarifele neconfirmate se verifică la furnizor. Compatibilitatea edițiilor rămâne de probat pe exporturi anonimizate.

- G10 · La 30.12.2026 am verificat [A4202](https://static.anaf.ro/static/10/Anaf/Declaratii_R/4202.html), [schema 1.02](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/a4202_20190114.xsd), [A4200](https://static.anaf.ro/static/10/Anaf/Declaratii_R/4200.html), [F4105](https://static.anaf.ro/static/10/Anaf/Declaratii_R/4105.html), [F4109](https://static.anaf.ro/static/10/Anaf/Declaratii_R/4109.html) și [F4110](https://static.anaf.ro/static/10/Anaf/Declaratii_R/4110.html). test/amef-check.test.js acoperă verificarea parțială a antetului. Validarea completă se face extern. Contabilul confirmă manual seria, corespondența și rezultatul, apoi descarcă fișa cu amprentele SHA-256. Fără depunere sau stocare pe server.
- G11 · test/driver-report.test.js. Previzualizare și TXT local pe șofer, aparat și interval activ. Documentele cerute și obligațiile se completează manual. Se exclud notele interne, zilele viitoare și încasările neclare.

- [#147](https://github.com/qwandz/harvest/pull/147) · Chrome a verificat 320, 390, 683, 768 și 1366 px. Testele rulează succesiv pentru focus independent.
- G02–03 · test/portal-retry.test.js. 12 originale, două eșecuri, dublu clic, schimbare de lună și o dublură. Rezultatul pe lot se păstrează în memorie, cu liste separate și fără a marca documentele drept verificate.
- G05 · test/client-portal-audit-native.test.js. Același PNG la cabinet și prin portal, cu operator vizibil doar contabilului, original unic pe firmă.
- F02 · test/current-read.test.js. Anulare și ignorare la A → B → A pentru sarcini, arhivă, dosar și declarații. Rămâne de verificat fiecare modul specializat și selecțiile de lot.
- F03–07 · În Astăzi, tabel adaptiv cu termen, responsabil, acțiune și detaliu lateral. Testul Chrome deschide rândul 20 și verifică poziția și focusul la revenire. Verificarea celorlalte pagini rămâne deschisă.
- F09 · test/desk-preferences.test.js. Densitate, până la patru favorite, filtru inițial și profiluri taxi/retail per cont pe dispozitiv. Fără date despre clienți și fără modificări de acces.
- F01–07 · test/accountant-nav.test.js. Cinci destinații pentru contabil, acces la Conexiuni și căutare în 132 de instrumente. Verificare Chromium a componentelor la 320, 390, 768, 1366 și 683 px cu date sintetice. Testul nu acoperă toate ecranele sau zoomul real.

- E09 · test/fee-work.test.js. Asociere explicită la contract și intervenție finalizată, cu timpul propriu confirmat, aprobarea separată și protecție tranzacțională împotriva dublării în modul asociat. Înregistrările manuale independente nu se deduplică după contract. Nu se emite factură.

- E08 · test/task-cover.test.js. Predarea temporară se confirmă în calendar și acoperă sarcinile deschise create de titular fără responsabil de sarcină sau firmă, pentru firmele accesibile la predare. Fără acordare de acces, fără modificarea termenelor. Istoric și expirare automată în ora României. Nu se transferă drepturi de depunere sau decizii fiscale.

- E06–07 · test/task-assignment-batch.test.js și test/close-inventory.test.js. Atribuire internă a maximum zece sarcini neatribuite pe pagină, cu confirmare și reluare doar pentru erori. Sigiliile noi includ inventarul documentelor pe luna de lucru, aprobatorul și verificarea diferențelor ulterioare. Primele 25 de diferențe sunt vizibile. Nu se anulează exporturi și nu se relaxează protecțiile de mutare.

- E01–05 · test/today-board.test.js. Astăzi sortează toate lunile, cu 16 lucrări pe pagină și filtre după blocaj. Pregătirea lunii încarcă loturi de maximum 500 și afișează 25 de firme pe pagină. Verificare SQLite cu 501 firme și 251 de declarații. Revenirea la rând necesită încă test vizual.

- D19–20 · test/form-directory.test.js. Pachetul anual 2025 apare în selector numai pentru entitatea verificată, exercițiul exact și variantele indicate de [ANAF](https://static.anaf.ro/static/10/Anaf/Declaratii_R/1002_5_2025.html). Cele opt trimiteri suplimentare sunt pentru consultare, fără activare fiscală automată.
- E02–03 · test/declaration-queue.test.js. Totaluri filtrabile pentru toate paginile declarațiilor, inclusiv filtre goale și dosare mai vechi de 12 luni. Vechimea începe la consemnarea depunerii în Harvest.

- D15–18 · test/d394-series.test.js, test/declaration-comparison.test.js, test/saft-trial.test.js, test/saft-validation-evidence-native.test.js și test/tax-vector.test.js. Analiza seriilor pe selecție și simularea D700 rămân locale. D394 compară separat totalurile transcrise de livrări și achiziții cu D300. D406 verifică balanța unui singur segment eligibil, cu versiunea raportului și poziția problemelor transcrise manual. Activele, stocurile și prelucrarea fișierelor mari necesită verificări suplimentare.

- D08–14 · test/declaration-comparison.test.js și test/declaration-register.test.js. Fișe private, ultimele 10 versiuni afișate. Comparații exacte în bani pe valori transcrise. D101 anual, D112 cu referințe manuale, D205/207 pe coduri interne, D212 după sursă, D300 doar achiziții, D301/307/311 prin decizie separată, D390 lunar. Maximum 40 de linii și 2.000 de caractere. Nu extrage automat date din acte, nu verifică valabilitatea documentelor, nu descarcă din VIES și nu produce XML.

- D07 · test/correction-review.test.js. Comparație locală pentru o obligație D100 dintr-o fișă acceptată. Diferența se păstrează în motivul rectificării. Alte coduri sau perioade necesită verificare manuală. Nu se generează D710.

- D05–06 · test/declaration-register.test.js și test/anaf-filing-evidence.test.js. Datele se transcriu manual, fără autentificare automată a semnăturii. Registrul respinge nepotrivirile și reutilizarea recipisei. Titularul preia respingerea cu termen intern. Rectificativa legată păstrează diferența declarată și istoricul originalului.

- D03–04 · test/anaf-validator-native.test.js. Ultimele cinci rezumate ale serviciului XML pe firmă, CUI, document, SHA-256 și cod. Se păstrează adresa API cu versiunea, ora, starea, numărul mesajelor și identificatorul de urmărire. Fără corp XML sau mesaje brute. Versiunea motorului intern rămâne necunoscută. Nu schimbă starea depunerii.

- C09 · test/daily-alerts.test.js. Sumar intern la deschiderea paginii sau a calendarului, configurabil între 0 și 30 de zile. Înlocuitorul vede numărul sarcinilor numai pentru firmele la care are deja acces. Nu se transferă drepturi. Nu se trimit mesaje.

- [#136](https://github.com/qwandz/harvest/pull/136) · [CI](https://github.com/qwandz/harvest/actions/runs/52770775617) · C05–C08 · test/tax-vector.test.js, test/portfolio-plan.test.js. Profil fiscal cu referință documentară, revizii și data efectivă. Indiciile din profil cer analiza contabilului. Planificarea pe portofoliu pornește numai din profiluri de declarații confirmate. Teste pentru T4 în ianuarie, schimbări la mijlocul lunii, perioade alese manual și aplicare repetată. Exercițiile modificate rămân de verificat manual.

- [#135](https://github.com/qwandz/harvest/pull/135) · [CI](https://github.com/qwandz/harvest/actions/runs/52725459959) · C02–C04, D01 · test/declaration-dates.test.js, test/anaf-releases.test.js. [Art. 155 alin. (2)](https://static.anaf.ro/static/10/Anaf/legislatie/Cod_Procedura_Fiscala_2023.htm) se aplică numai la alegerea explicită a contabilului. Calendarul zilelor suplimentare și derogările sunt verificate manual. Nu se modifică XML-ul. Versiuni software indexate din paginile ANAF [D100](https://static.anaf.ro/static/10/Anaf/Declaratii_R/100.html), [D112](https://static.anaf.ro/static/10/Anaf/Declaratii_R/112.html), [D300](https://static.anaf.ro/static/10/Anaf/Declaratii_R/300.html) și [D394](https://static.anaf.ro/static/10/Anaf/Declaratii_R/394.html). Pachetele nu au fost executate. Nu există aprobare juridică implicită.

- [#134](https://github.com/qwandz/harvest/pull/134) · [CI](https://github.com/qwandz/harvest/actions/runs/52724850837) · B12 · test/institution-profile.test.js. Opt instituții au decizii separate pe firmă și CUI. Fiecare pornește în verificare. Confirmarea activează ghidul în lista de lucru, fără acces automat la portal.

- [#133](https://github.com/qwandz/harvest/pull/133) · [CI](https://github.com/qwandz/harvest/actions/runs/52724353969) · B07–B11 · test/fiscal-case.test.js, test/etva-review.test.js, test/anaf-transport-read-native.test.js, test/registry-observation.test.js. Notificările SPV sunt înregistrate manual cu responsabil și referințe. Compararea e-TVA și urmărirea plăților folosesc valori introduse de contabil. Fără transmitere, modificări de jurnale sau confirmări automate. Istoricul pe data operațiunii se aplică registrului ANAF, nu validează VIES sau ONRC.

- [#132](https://github.com/qwandz/harvest/pull/132) · [CI](https://github.com/qwandz/harvest/actions/runs/52723846075) · B01, B03–B05 · test/anaf-access.test.js, test/anaf-sync.test.js, test/integrations.test.js, test/invoice-origins.test.js. Citirea e-Factura este verificată separat pe CUI. Refuzul observat invalidează rezultatul. Nu există monitorizare continuă a mandatelor. Reluarea este manuală. XML-ul original se extrage la cerere din ZIP. Legătura cu e-mailul folosește identitatea octeților pentru importuri noi, fără consolidarea automată a dosarelor istorice.

- [#131](https://github.com/qwandz/harvest/pull/131) · [CI](https://github.com/qwandz/harvest/actions/runs/52722620069) · A09–A10 · test/saga-transfer.test.js, test/saga.test.js și test/saga-export-ui.test.js. Simulare cu stare incertă, răspuns întârziat, alt lot în curs, acces refuzat și limitare temporară. Nu se retrimite un lot încercat. Verificarea din SAGA rămâne manuală.

- [#130](https://github.com/qwandz/harvest/pull/130) · [CI](https://github.com/qwandz/harvest/actions/runs/52721592487) · A05, A07 · test/invoice-range-ui.test.js și test/document-journal-source-native.test.js. Se verifică două luni, selecția schimbată, cererile repetate, storno, bonul exportat și blocajele. Confirmarea importului într-o copie SAGA rămâne separată.

- [#129](https://github.com/qwandz/harvest/pull/129) · [CI](https://github.com/qwandz/harvest/actions/runs/52721069099) · A02–A04 · test/document-index.test.js, test/document-month.test.js și test/document-index-ui.test.js. Mutarea este permisă numai pentru un original manual independent, în verificare, între luni deschise. Testul verifică data din act, data primirii și luna efectivă din jurnal.

- [#124](https://github.com/qwandz/harvest/pull/124) · [CI](https://github.com/qwandz/harvest/actions/runs/52683482027). A01 și A06. A03 și A07 au acoperire parțială. Testele acoperă interogările pe 301 de documente, paginile de 100 + 1 și controlul versiunii. A02 și A04 rămân deschise pentru unificarea cu arhiva și mutarea motivată între luni. A05 permite doar o lună per lot. Verificarea pe telefon și importul extern sunt în așteptare.
- [#125](https://github.com/qwandz/harvest/pull/125) · A08–A10, B01–B03. [CI](https://github.com/qwandz/harvest/actions/runs/52684018077). Verificare externă în așteptare. Se verifică separat ediția SAGA și accesul autorizat pe firmă. Migrarea 0113 precedă publicarea.
- [#126](https://github.com/qwandz/harvest/pull/126) · [CI](https://github.com/qwandz/harvest/actions/runs/52684501204) · C01, D01, D03, E02, E03 · vezi testele form-directory și declaration-queue. Pragurile de calcul sunt limite tehnice. Nu sunt stabilite obligații pentru 2027.


- [#127](https://github.com/qwandz/harvest/pull/127) · [CI](https://github.com/qwandz/harvest/actions/runs/52684922305) · F07–F08, G01–G03 · preferință individuală pentru salut, paginare pe stare și citire locală. Probe automate cu 203 documente într-o firmă, un document extern și 12 fișiere în sumar. Testarea fizică a camerei rămâne deschisă.

- [#128](https://github.com/qwandz/harvest/pull/128) · [CI](https://github.com/qwandz/harvest/actions/runs/52720265987) · G06–G07 · test/z-devices.test.js acoperă două ture, schimbarea șoferului și a intervalului, seriile distincte, suprapunerea, confirmările concurente și izolarea între firme. G10 rămâne deschis pentru validarea XML original.

## A · Documente și predare în SAGA

- [x] **A01 P0** Calculează pe server numărul actelor de verificat pe firmă, lună și stare. Cu 301 acte, cel mai vechi fiind singurul neverificat, fișa și lista deschisă din ea arată același 1.
- [x] **A02 P1** Folosește o căutare comună pentru listă și arhivă, cu paginare stabilă după dată și ID. Căutarea după furnizor, număr, CUI sau fișier găsește și documentul 301. Arhivatele apar numai la cerere.
- [x] **A03 P1** Diferențiază „Nu ai acte”, „Niciun rezultat”, „Lista este incompletă” și „Nu am putut încărca”. La eroare rămân filtrele și butonul „Reîncearcă”. Niciun total incomplet nu devine zero.
- [x] **A04 P0** Afișează implicit „Luna dosarului” în fluxul de închidere. Păstrează „Data documentului” și „Primit la” separat. Pentru data lipsă oferă „De încadrat”. Testează 31 decembrie, încărcare pe 2 ianuarie și mutare motivată între luni.
- [x] **A05 P0** Aplică firma și perioada și facturilor, și bonurilor, inclusiv pe server. Pentru export pe mai multe luni cere alegere explicită și defalcare. Cu 2 facturi din decembrie și 3 din ianuarie, exportul din decembrie conține exact 2.
- [x] **A06 P0** Înainte de XML arată documentele bifate, partenerul, seria, numărul, moneda, baza, TVA, totalul și excluderile motivate. Verifică ID-urile și versiunile la confirmare. Dacă un coleg modifică o factură, cere revizuirea diferenței.
- [x] **A07 P0** Pentru 101 facturi eligibile generează două loturi reproductibile, 100 și 1. Testează date identice, dublu clic, factură în valută, storno, bon asociat și ciornă activă. Elementele neacceptate au motiv și acțiune.
- [ ] **A08 P1** În SAGA C/PS oferă instrucțiuni și fișier adaptate ediției efectiv folosite. Într-o copie de test compară după import numărul de documente, partenerii, conturile, TVA și totalul. Salvează raportul de diferențe înainte de validare.
- [x] **A09 P0** Păstrează importAutomat=false în SAGA WEB. Separă „Fișier creat”, „În coadă”, „Respins”, „Rezultat necunoscut” și „Import verificat”. Simulează întreruperea după trimitere. Blochează retrimiterea până la clarificare.
- [x] **A10 P1** Tratează distinct cheia expirată, limita 429 cu Retry-After și o operațiune rămasă în sending. Arată cine a pornit-o și când. La reluare, verifică întâi starea lotului și păstrează istoricul.

## B · ANAF, SPV și servicii publice

- [x] **B01 P0** Înlocuiește mesajul temporar de sincronizare cu un raport persistent pe CUI, interval și sens. Arată găsite, deja existente, importate, erori și rămase. Cu 45 de mesaje noi valide, trei loturi de 20, 20 și 5 ajung la zero rămase.
- [x] **B02 P0** Păstrează progresul pe identificator, separat de lista de erori. Dacă primele 20 de ZIP-uri eșuează, următoarele 25 trebuie procesate. Reia doar erorile selectate, fără inserări duble.
- [x] **B03 P1** Indică ultima sincronizare completă și perioada neacoperită. Propune reluare manuală implicită. Automatizarea opțională are frecvență, buget, oprire, jurnal și alertă de autorizare expirată.
- [x] **B04 P0** Leagă rezultatul verificării OAuth de firma testată, permisiuni, serviciu și mediu. O verificare pentru A nu colorează verde B. Revocarea mandatului oprește lucrările viitoare și invalidează starea salvată.
- [x] **B05 P1** În e-Factura păstrează ZIP-ul original, XML-ul extras, identificatorii și sensul. Pentru aceeași factură primită și prin email afișează o singură operațiune cu două surse. Nu elimina automat o rectificare.
- [ ] **B06 P2** Pentru emitere, etapă separată după validarea API și mandatului. Verifică profilul XML aplicabil, totalurile, referința la factura corectată, confirmarea, indexul și răspunsul. Un timeout rămâne nerezolvat până la verificare.
- [x] **B07 P1** Creează în SPV dosare de mesaje cu număr, dată de comunicare verificată, termen, responsabil, răspuns și dovadă. Import manual autorizat acolo unde lipsește accesul API. O notificare fără termen clar intră la verificare.
- [x] **B08 P1** Pentru RO e-TVA compară decontul precompletat, jurnalele și D300 pe rânduri. Permite explicație, sursă și responsabil pe diferență. O diferență justificată nu modifică jurnalul sau declarația.
- [x] **B09 P1** Pentru e-Transport păstrează citirea separată din [implementarea actuală](https://github.com/qwandz/harvest/blob/c4ab792173face69927e7bd8e30107d395d81d83/src/anaf-transport-read-api.js). Afișează mediul și data ultimei liste. Orice creare, modificare sau anulare UIT rămâne indisponibilă până la validarea operațiunii specifice.
- [x] **B10 P1** La verificarea partenerului păstrează sursa, data consultată și data operațiunii. Distinge ANAF, VIES și ONRC. Testează serviciu indisponibil, cod invalid și schimbare de statut. Indisponibilitatea nu devine răspuns negativ.
- [x] **B11 P1** Pentru fișa pe plătitor și Trezorerie compară obligația, plata și alocarea confirmată. O plată parțială păstrează soldul deschis. O declarație acceptată nu marchează automat plata.
- [x] **B12 P2** Activează contextual ONRC, INS/eSOP, Intrastat, AFM, CNAS, taxe locale, ONPCSB și CECCAR. Pentru fiecare indică instituția, rolul, documentele, canalul și rezultatul așteptat. Testează un profil neaplicabil și unul confirmat.

## C · Calendar, vector fiscal și trecerea dintre ani

- [x] **C01 P0** Publică matricea perioadelor acoperite. TVA limitat la august 2025–decembrie 2026, exemplul salarial la ianuarie–noiembrie 2026, XML candidat D100/D300 la 2026. Testează separat salarii decembrie, TVA ianuarie 2027 și D300 decembrie pregătit în ianuarie.
- [x] **C02 P0** Pentru fiecare actualizare înregistrează act, articol, versiune, data publicării, intrarea în vigoare, prima perioadă și aprobator. Nu extinde intervalele prin simpla schimbare a anului. Perioada necunoscută oferă verificare manuală și sursa oficială.
- [x] **C03 P0** Separă data nominală din XML de termenul legal efectiv, termenul de plată și ținta internă. Testează regula specială din decembrie pentru obligațiile vizate de art. 155 alin. (2), zilele nelucrătoare și derogările. Nu rescrie mecanic câmpul XML.
- [x] **C04 P0** Introdu versiuni de reguli care pot fi retrase. La o modificare, afișează firmele, perioadele și proiectele afectate. Dosarele închise păstrează versiunea veche și primesc o cerere de analiză.
- [x] **C05 P1** Completează profilul fiscal cu forma juridică, modul de determinare a venitului, regim fiscal, TVA și periodicitate, salariați, operațiuni UE, AMEF, SAF-T și exercițiu. Fiecare are dată de început, sfârșit, document și „De verificat”.
- [x] **C06 P1** Propune obligații explicabile din profil plus evenimente. Pentru un PFA taxi fără angajați nu programa D112 doar pentru că există în catalog. O operațiune UE deschide analiza specifică, fără decizie automată.
- [x] **C07 P1** Generează întâi o previzualizare pe portofoliu cu obligații noi, schimbate și deja existente. Aplicarea de două ori creează o singură fișă pentru aceeași firmă, declarație, variantă și perioadă.
- [x] **C08 P1** Arată separat perioada raportată, luna de lucru și scadența. Testează T4 lucrat în ianuarie, an fiscal diferit, schimbare de vector la mijloc de an și o obligație fără periodicitate fixă.
- [x] **C09 P1** Planifică alerte interne configurabile, oprire la rezolvare, înlocuitor pentru concediu și sumar zilnic. Nu trimite clientului avertizări neverificate. Verifică ora Europe/Bucharest inclusiv la schimbarea orei.

## D · Declarații și formulare oficiale

- [x] **D01 P0** Creează un registru unic cu cod, variantă, perioade, instrucțiuni, PDF, XSD, anexă, versiune de validator și canal. Păstrează separat capabilitățile de consultare, verificare antet, generare, validare, transformare PDF, semnare, transmitere și urmărire. Test automat pentru listele divergente.
- [x] **D02 P0** Detectează modificările paginilor oficiale și ale fișierelor asociate. Dacă XSD și anexa diferă, blochează doar operațiunea afectată și arată motivul. Un fișier nou cu același nume declanșează revizuire.
- [x] **D03 P0** Nu afișa „validat ANAF” după simpla citire a antetului. Salvează instrumentul folosit, versiunea, raportul, ora și identitatea fișierului. Un XML cu antet bun și totaluri greșite nu trece la „gata”.
- [x] **D04 P0** Autorizează explicit trimiterea unui document la un serviciu de validare. Arată ce pleacă, destinația și scopul. O transformare în PDF nu confirmă semnătura sau depunerea. Testează refuzul și indisponibilitatea serviciului.
- [x] **D05 P0** În [dosarul de depunere](https://github.com/qwandz/harvest/blob/c4ab792173face69927e7bd8e30107d395d81d83/src/anaf-filing-evidence.js) separă declarația contabilului despre transmitere de confirmarea oficială. Verifică firmă, perioadă, cod și index înainte de asociere. O recipisă a altei firme rămâne neasociată.
- [x] **D06 P0** Pentru respingere redeschide lucrarea cu eroare, responsabil și termen intern. Pentru rectificarea unei declarații acceptate creează versiune legată de original. Păstrează ambele fișiere, recipisele și diferența.
- [x] **D07 P1 · D100 / D710** Arată limitele actuale pentru 121, 150, 604, 605. Separă corecția de redepunerea după respingere. Verifică obligația, perioada, suma inițială și cea corectată. Codul nesuportat merge în flux manual.
- [x] **D08 P1 · D101** Pregătește puntea dintre rezultatul contabil și cel fiscal, ajustări, pierderi, plăți precedente și justificări. Testează două exerciții diferite. Calculul rămâne în verificare până la reconciliere cu programul sursă.
- [x] **D09 P1 · D112** Leagă pontaje, modificări contractuale, absențe, concedii, stat și centralizator. Compară numărul de persoane, bazele și contribuțiile cu raportul salarial. Exemplul aritmetic din cod nu acoperă salarizarea integrală.
- [x] **D10 P1 · D205 / D207** Grupează pe beneficiar, rezidență, tip venit și impozit reținut. Semnalează date incomplete, documente de rezidență lipsă și diferențe față de plăți. Restricționează accesul la identificatori.
- [x] **D11 P1 · D212** Pentru PFA/II pregătește dosarul titularului pe an, surse de venit, sisteme de impunere, contribuții și documente justificative. Compară cu formularul oficial aplicabil. Mai multe surse ale titularului nu se confundă cu cifra de afaceri a unei singure activități.
- [x] **D12 P1 · D300** Fiecare rând conduce la jurnal, documente, cotă, ajustări și rotunjire. Separă TVA din achiziții de TVA deductibilă. Testează factură, storno, cote din perioade diferite și diferență față de e-TVA.
- [x] **D13 P1 · D301 / D307 / D311** Creează trei fișe de analiză distincte pentru situații speciale. Cere evenimentul, statutul TVA la data relevantă și motivarea contabilului. Lipsa înregistrării normale în scopuri TVA nu activează automat toate trei.
- [x] **D14 P1 · D390** Grupează pe partener, stat și tip de operațiune. Leagă dovada VIES și explică diferențele față de D300. Un serviciu UE și o achiziție de bunuri nu se cumulează orbește. Verifică schema înaintea generării.
- [x] **D15 P1 · D394** Refolosește [dovezile revizuite](https://github.com/qwandz/harvest/blob/c4ab792173face69927e7bd8e30107d395d81d83/src/d394-reviewed-evidence.js). Controlează partenerii, seriile, intervalele, operațiunile cu bon și factură, anulările și totalurile interne. Cere justificare pentru diferențe legitime față de D300.
- [ ] **D16 P1 · D406** Separă raportarea periodică, activele și stocurile la solicitare. Verifică identificatori, nomenclatoare, solduri inițiale, mișcări, solduri finale și corespondența cu balanța. O secțiune lipsă nu primește bifă verde.
- [ ] **D17 P2 · D406** Importă raportul validatorului aferent versiunii folosite, leagă erorile de înregistrări și păstrează istoricul între corecții. Testează fișier mare, reluare, părți lipsă și raport aferent altei versiuni.
- [x] **D18 P1 · D700** Pornește dintr-o modificare datată a vectorului fiscal. Prezintă înainte/după, documentele și consecințele propuse în calendar. Cererea pregătită nu schimbă singură statutul fiscal confirmat.
- [x] **D19 P1 · S1002–S1005** Catalogul de generare indică exercițiul 2025 ca referință. Selectează pachetul explicit după entitate și exercițiu, cu verificarea disponibilității fiecărui formular. Testează exercițiul 2026 fără reutilizarea tacită a versiunii 2025.
- [x] **D20 P2 · Extindere** Inventariază formularele suplimentare cerute de portofoliu, inclusiv D107, D177, D230, D318, D398, declarații de înregistrare și declarația de inactivitate. Verifică existența, valabilitatea, aplicabilitatea și canalul pentru anul vizat înainte de activare.

## E · Ziua contabilului și închiderea lunii

- [x] **E01 P1** Deschide „Astăzi” cu o listă ordonată după risc și dată. Coloane pentru firmă, lucrare, termen, blocaj, responsabil și acțiune. O recipisă respinsă rămâne vizibilă chiar dacă luna selectată s-a schimbat.
- [x] **E02 P1** Păstrează sumarul pe toate firmele și paginează detaliile. Testează 501 firme, 251 declarații și 16 termene. Din fiecare număr se ajunge la toate rândurile care îl compun, în aceeași ordine.
- [x] **E03 P1** Adaugă „Toate nerezolvate” independent de ultimele 12 luni. Testează o recipisă așteptată de 13 luni. Separă vechimea așteptării de întârzierea unei declarații încă netransmise.
- [x] **E04 P1** Unifică rezultatele din [pregătirea lunii](https://github.com/qwandz/harvest/blob/c4ab792173face69927e7bd8e30107d395d81d83/src/monthly-readiness.js), centrul de control și dosarul fiscal. Pentru o firmă fără declarații aplicabile, diferențiază „verificat, fără obligații” de „profil necompletat”. Afișează toate blocajele, chiar dacă există o prioritate principală.
- [ ] **E05 P1** Creează un singur traseu „Acte → Verificare → Reconciliere → Declarații → Predare”. Din fiecare etapă deschide direct excepția. Revenirea păstrează rândul, firma, luna și poziția.
- [x] **E06 P1** Oferă acțiuni în lot pentru documente lipsă, atribuiri și verificări. Arată lista destinatarilor și mesajul înainte de trimitere. Dacă două firme eșuează din zece, reluarea privește doar acele două.
- [x] **E07 P1** Închiderea salvează un rezumat cu aprobator, solduri, excepții motivate și documente asociate. Un act sosit ulterior creează „De analizat după închidere”. Redeschiderea cere motiv și arată efectul asupra exporturilor.
- [x] **E08 P1** La plecarea în concediu, managerul transferă lucrările deschise și termenele, cu istoric și revenire programată. Contabilul delegat vede doar firmele atribuite și drepturile acordate.
- [x] **E09 P2** Leagă timpul, contractele și onorariile de lucrările efective. Marchează lucrările în afara contractului pentru aprobare. Verifică un abonament fix și o intervenție separată fără facturare dublă.

## F · Design, navigare și limbaj

- [x] **F01 P1** Testează cinci destinații principale pentru contabil — Astăzi, Clienți, Documente, Declarații, Mesaje. Menține Conexiuni accesibil direct în bara cabinetului. Mută instrumentele rare în căutare și „Toate instrumentele”. Fiecare dintre cele 131 de intrări trebuie să rămână accesibilă conform rolului.
- [ ] **F02 P1** Bara superioară păstrează cabinetul, firma sau „Toate firmele”, luna și căutarea. La schimbarea firmei anulează răspunsurile întârziate și selecțiile de lot. Testează trecerea rapidă A → B → A cu rețea lentă.
- [ ] **F03 P1** Pe desktop folosește tabel compact și panou lateral pentru detalii. Pe telefon afișează întâi firma, termenul și acțiunea. Pentru 20 de clienți, deschiderea și închiderea detaliului nu mută utilizatorul la început.
- [ ] **F04 P1** Păstrează fundalul cald și verdele Harvest. Folosește verde închis pentru acțiuni, salvie deschisă pentru selecție, chihlimbar pentru atenție și roșu pentru blocaje. Fiecare stare are text și simbol, inclusiv la imprimare monocromă.
- [ ] **F05 P1** Utilizează Manrope pentru operațiuni, cifre tabulare aliniate la dreapta și Fraunces doar pentru titluri scurte. Verifică „1.234.567,89 lei”, valori negative, societăți cu nume lungi și diacritice. Permite copierea sumei.
- [ ] **F06 P1** Înlocuiește explicațiile repetitive cu un titlu, un verb concret și ajutor contextual. Exemple de acțiuni — „Verifică 3 facturi”, „Cere o poză mai clară”, „Atașează recipisa”. Un ecran are o singură acțiune dominantă.
- [x] **F07 P1** Oferă navigare completă cu tastatura, focus vizibil, revenire din dialog și anunțarea erorilor. Verifică la 320, 390, 768 și 1366 px, zoom 200%, contrast și reducerea mișcării. Mărește etichetele de 10 px din portalul compact.
- [x] **F08 P1** Folosește „Prenume preferat” pentru salut. [Portalul](https://github.com/qwandz/harvest/blob/c4ab792173face69927e7bd8e30107d395d81d83/src/app.js#L1572) alege primul cuvânt. Testează „Popescu Ana Maria”, „Ana Maria Popescu” și nume lipsă. Dacă nu există prenume confirmat, afișează „Bună!”.
- [x] **F09 P2** Salvează preferințe de densitate, filtre și favorite per utilizator. Profilul taxi deschide rapid rapoartele Z, iar contabilul de retail vede și stocuri. Schimbarea preferinței nu schimbă permisiunile.

## G · Portalul clientului și taxi

- [x] **G01 P1** Păstrează pe primul ecran „Fotografiază”, „Din telefon” și „Mesaje cu contabilul”. Dacă există o corectură, afișeaz-o lângă încărcare. Mută istoricul extins în Documente. Verifică fără derulare pe un telefon de 390 × 844.
- [x] **G02 P1** Pentru încărcare multiplă oferă miniaturi, rotire, decupare pentru OCR, eliminare și lună comună cu excepții pe fișier. Păstrează originalul. Din 12 imagini cu 2 eșuate se retrimit numai cele două.
- [x] **G03 P1** La succes afișează „10 din 12 documente primite pentru decembrie. Reîncearcă 2.” Separă primit de verificat. Atingerea unui număr deschide exact lista aferentă. Datele indisponibile apar cu explicație.
- [x] **G04 P1** Leagă conversația de solicitare și act. Contabilul marchează zona ilizibilă, clientul răspunde cu fotografia nouă, iar revizia anterioară rămâne în istoric. Notele interne nu apar la client.
- [x] **G05 P1** Pentru clienții fără portal păstrează preluarea la cabinet cu sursa și operatorul. Testează o fotografie primită la cabinet și același document transmis ulterior prin portal.
- [x] **G06 P1** În dosarul taxi înregistrează șofer, aparat, serie, perioadă activă și schimbări. [Rapoartele Z](https://github.com/qwandz/harvest/blob/c4ab792173face69927e7bd8e30107d395d81d83/src/z-evidence.js) se verifică pe aparat și număr. Două aparate cu același număr Z nu reprezintă automat un duplicat.
- [x] **G07 P1** Calendar pe aparat cu „verificat”, „neclar”, „de întrebat”, „fără activitate confirmată”. O zi fără fotografie nu înseamnă venit zero. Verifică două ture într-o zi, aparat schimbat la mijloc de lună și pauză justificată.
- [ ] **G08 P1** La OCR afișează imaginea lângă număr, dată, serie, numerar, card, TVA și total. Evidențiază câmpurile incerte. Testează bon termic decolorat, virgulă zecimală, 0/O, fotografie înclinată și captură lungă.
- [ ] **G09 P1** Compară încasările Z cu numerar, POS, bancă și decontări de platformă unde există. Separă brutul, comisionul și viramentul. Un virament net nu adaugă încă o dată venitul brut.
- [x] **G10 P0** Pentru A4202 solicită XML-ul original al aparatului și documentează validarea. Verifică separat A4200, F4105, F4109 și F4110 după situație. Lipsa fotografiilor nu declanșează F4109. Nu genera fișiere fiscale din OCR.
- [x] **G11 P1** În raportul lunar către șofer include încasări verificate, zile de clarificat, documente cerute și obligații comunicate de contabil. Marchează explicit ce perioadă și ce aparate acoperă raportul. Brutul nu devine profit.

## H · Conexiuni cu programe, bănci și companii

- [x] **H01 P1** Pe pagina principală păstrează ANAF, conexiunile folosite și cele care cer intervenție. Catalogul complet se deschide prin „Adaugă serviciu”. Fiecare rând arată firma, operațiunea permisă, ultima reușită și următorul pas.
- [x] **H02 P0** Unifică stările „Ghid”, „Import fișier”, „Configurat”, „Acces verificat”, „Sincronizat”, „Expirat”, „Eroare”. Un token salvat sau deschiderea unui portal nu înseamnă acces verificat. Testează revocarea și contul fără drepturi.
- [x] **H03 P1** Pentru fiecare furnizor arată ediția, abonamentul necesar dacă este confirmat, drepturile minime, costurile cunoscute, datele transferate și cum se revocă accesul. Dacă prețul e necunoscut, indică „Verifică la furnizor”.
- [ ] **H04 P1** FGO — separă facturile emise de rapoartele de balanță și solduri. Testează o cheie care citește facturile, dar nu rapoartele. Afișează distinct cele două rezultate și verifică perioada.
- [ ] **H05 P1** SmartBill — separă Facturare/Gestiune de Conta și credențialele fiecărei ediții. O citire a nomenclatorului nu confirmă accesul la balanță. Compară un export autorizat cu raportul de origine.
- [ ] **H06 P1** Oblio — verifică firma selectată, seriile, anulările și stornările pe un set de probă. Publică doar operațiunile dovedite. O repetare nu multiplică facturile.
- [ ] **H07 P1** CIEL — începe cu ediția folosită de cabinet și un fișier de probă anonimizat. Versiunează maparea de conturi, parteneri, date, diacritice și TVA. Compară soldurile înainte de a declara compatibilitatea.
- [ ] **H08 P2** WinMENTOR, Nexus, NextUp, Facturis, Keez și SeniorERP — câte o fișă de compatibilitate cu ediție, sens, interfață, restricții și probă de import. Prioritizează după firme active și minute economisite. Nu cere chei pentru un simplu ghid.
- [ ] **H09 P2** Sorted — confirmă perechea firmă–depozit, unitățile, documentele de mișcare și anulările. La retrimiterea lotului rămâne o singură mișcare. Revocarea asocierii oprește importurile.
- [ ] **H10 P1** Bănci — bibliotecă de mostre anonimizate pe instituție și format disponibil, cu CSV, MT940 și CAMT unde sunt suportate. Verifică IBAN, monedă, sold inițial + mișcări = sold final, perioade suprapuse și comisioane.
- [x] **H11 P1** Reconciliere — permite o plată pentru mai multe facturi, plăți parțiale, avans, retur și diferență de curs. La sume identice între doi furnizori cere confirmare. Anularea alocării restabilește soldul și istoricul.
- [x] **H12 P1** BNR — lângă curs afișează moneda, multiplicatorul, data publicării și data cerută. În weekend sau la indisponibilitate marchează explicit ultima valoare. Nu recalcula documente aprobate când se actualizează bara de curs.
- [ ] **H13 P1** REGES-ONLINE — separă mandatul angajatorului, consultarea portalului, importul dovezii și accesul API. Verifică un contract modificat, o suspendare și o încetare. O sarcină internă bifată nu dovedește transmiterea.
- [ ] **H14 P1** Email — unifică EML, redirecționarea și Microsoft 365 într-o singură coadă de triere. Două firme cu același expeditor cer alegere manuală. Atașamentul duplicat păstrează proveniența, iar unul suspect rămâne izolat.
- [ ] **H15 P2** Pentru o bancă sau un ERP nou compară mai întâi fișierul disponibil cu accesul direct. Evaluează acoperirea, acordul necesar, costul lunar și continuitatea la întrerupere. Activează doar după o probă reconciliată și aprobare de cost.

## I · Știri fiscale, legislație și finanțări

- [ ] **I01 P1** Păstrează ANAF Noutăți, Comunicate, Legislație, Calendar și Ghiduri separat. Monitorizează ultima încercare, ultima reușită, formatul și vechimea datelor. Cu un canal căzut celelalte nouă rămân accesibile.
- [ ] **I02 P1** Separă „Publicat oficial”, „Proiect”, „Îndrumare”, „Comunicat” și „Opinie profesională”. Leagă modificarea de Monitorul Oficial și de forma consolidată din Portalul Legislativ. Un proiect al Ministerului nu modifică termenele.
- [ ] **I03 P1** Construiește fișa „Ce se schimbă?” cu sursă, articol, publicare, aplicare, perioadă, categorii de contribuabili și acțiune. Dacă există doar titlu, oferă link și „Necesită lectură”. Orice interpretare are autor și revizor.
- [x] **I04 P1** Grupează republicările după act, număr, an și subiect. Păstrează toate sursele. Un ordin anunțat de trei instituții apare o dată, iar o modificare ulterioară redeschide analiza.
- [x] **I05 P1** Filtrează pentru cabinet pe PFA, taxi, TVA, salarii, e-Factura și SAF-T. Potrivirea cu profilurile are loc în cabinet. Listele clienților și identificatorii nu se trimit surselor de știri.
- [x] **I06 P1** Din știre oferă „Verifică firmele afectate”, previzualizare și sarcini aprobate de contabil. După 14 zile știrea iese din flux, dar sarcina și dovada rămân. Testează termen la 60 de zile.
- [x] **I07 P2** Pentru sumarul de dimineață adaugă actualizare programată cu buget, deduplicare, jurnal și oprire. În lipsa actualizării afișează „Ultima verificare …”. Un serviciu indisponibil nu înseamnă „Nu există noutăți”.
- [ ] **I08 P2** Separă finanțările de urgențele fiscale. Pentru fiecare apel afișează autoritatea, ghidul și versiunea, corrigenda, regiunea, CAEN, cofinanțarea și data-limită cu fus orar. O sursă veche produce „De reconfirmat”.
- [ ] **I09 P2** În studioul de proiecte explică potrivirile și criteriile necunoscute. Recalculează bugetul și contribuția proprie la modificarea costurilor. La ghid nou invalidează doar răspunsurile afectate. Dosarul pregătit rămâne separat de confirmarea depunerii.

## J · Contabilitate, rapoarte și migrare

- [ ] **J01 P1** Decide pe firmă ce sistem ține registrul contabil de referință. Etichetează ciornele Harvest și importurile din SAGA cu sursă și dată. O ciornă și documentul ei nu dublează cheltuiala în raport.
- [x] **J02 P1** La onboarding importă întâi o previzualizare. Recunoaște CUI cu sau fără RO, zerouri relevante, forme juridice, diacritice și duplicate. Fiecare rând respins are explicație. Reimportul aceluiași fișier nu creează clienți noi.
- [ ] **J03 P1** La preluarea unui cabinet salvează balanța inițială, soldurile pe partener, operațiunile deschise, activele și ultima perioadă închisă. Compară totalurile cu sistemul precedent și păstrează lotul reversibil până la aprobare.
- [x] **J04 P1** Pentru note contabile verifică egalitatea debit–credit, conturile active, documentul suport și perioada deschisă. Corecția unei operațiuni confirmate păstrează traseul anterior. Testează diferența de un ban.
- [ ] **J05 P1** Pentru PFA/II oferă registre și categorii doar după confirmarea regimului aplicabil. Compară încasările și plățile cu documentele și banca. Retragerile titularului nu devin automat cheltuieli deductibile.
- [x] **J06 P1** În registrul de casă urmărește soldul zilnic, documentele lipsă, transferurile și soldul negativ. Diferențiază numerarul de POS. Soldul de închidere trebuie să corespundă deschiderii următoare.
- [ ] **J07 P1** Din balanță, jurnal, fișă de cont și vechime solduri permite revenirea la fiecare document. Include perioada, sursa și starea datelor la export. Totalurile din ecran, fișier și raport se reconciliază.
- [ ] **J08 P2** Active — urmărește punerea în funcțiune, amortizarea contabilă și fiscală, modificările și ieșirea. Testează vânzarea înainte de amortizare completă și reconciliază fișa cu balanța.
- [ ] **J09 P2** Stocuri — leagă recepția, transferul, consumul, inventarul și ajustarea aprobată. Testează unități diferite, retur, lipsă și stoc negativ. Returul nu majorează din nou vânzările.
- [ ] **J10 P2** Pentru retail, producție și comerț online activează modulele numai în profilurile relevante. Reconciliază decontul platformei cu vânzări, comisioane, retururi și bancă. Explică marja până la documentele incluse.
- [x] **J11 P1** La final de an oferă o listă separată pentru inventariere, confirmări solduri, amortizări, regularizări, închidere, situații financiare și report. Exercițiul nou păstrează legătura cu soldurile finale aprobate.

## K · Protecția datelor, performanță și lansare

- [x] **K01 P0** Documentează diferența dintre pilotul public, cabinetul privat și planurile comerciale. [Planurile](https://github.com/qwandz/harvest/blob/c4ab792173face69927e7bd8e30107d395d81d83/src/plans.js) descriu interes comercial, iar [înregistrarea](https://github.com/qwandz/harvest/blob/c4ab792173face69927e7bd8e30107d395d81d83/src/worker.js#L293) creează pilot. Verifică accesul existent și condițiile din [planul de pilot](https://github.com/qwandz/harvest/blob/main/PILOT_READINESS.md) înainte de extinderea utilizării cu date reale.
- [x] **K02 P0** Matrice de drepturi pentru proprietar, manager, contabil, colaborator și client. Testează cu două cabinete sintetice documente, mesaje, descărcări, rapoarte, salarii, exporturi și schimbarea responsabilului. Revocarea oprește și sesiunile relevante.
- [x] **K03 P0** Verifică autentificarea în doi pași pentru rolurile privilegiate, recuperarea, invitațiile expirate, istoricul accesului și rotația secretelor. Exersează pierderea telefonului și plecarea unui angajat fără a trimite parole prin email.
- [ ] **K04 P0** Inventariază datele personale, scopul, furnizorii, accesul, retenția pe categorie și temeiul validat. Maschează CNP, salarii și conturi în jurnale și capturi. Testează cererea de acces, export și ștergere cu excepții de arhivare revizuite juridic.
- [ ] **K05 P0** Exersează restaurarea împreună a bazei D1, originalelor R2, reviziilor și recipiselor într-un mediu izolat. Verifică număr, integritate, drepturi și două dosare complete. Măsoară timpul și pierderea maximă de date acceptată de cabinet.
- [x] **K06 P0** Pentru fișier lipsă, încărcare întreruptă sau eroare între stocare și baza de date, creează incident vizibil și reluare controlată. Nu închide dosarul pe baza unei simple înregistrări fără original.
- [x] **K07 P1** [app.js](https://github.com/qwandz/harvest/blob/c4ab792173face69927e7bd8e30107d395d81d83/src/app.js) are 479.607 octeți în Git, 202 importuri statice, inclusiv 66 CSS. Măsoară separat bundle-ul livrat. Încarcă la cerere OCR, finanțări și instrumentele rare. Verifică faptul că intrarea clientului nu descarcă modulele grele ale contabilului.
- [x] **K08 P1** [refresh](https://github.com/qwandz/harvest/blob/c4ab792173face69927e7bd8e30107d395d81d83/src/app.js#L276) încarcă succesiv mai multe grupuri de date. Separă actualizarea documentelor de starea conexiunilor. Dacă SAGA răspunde lent, accesul la mesajele și documentele deja disponibile continuă.
- [ ] **K09 P1** Extrage treptat din app.js și worker.js modulele pentru dosar, export și sincronizare. Înainte de fiecare separare fixează testele pentru rute, permisiuni și răspunsuri. Evită rescrierea simultană a interfeței și a regulilor contabile.
- [x] **K10 P1** Adaugă în CI teste de browser pentru client și contabil, capturi de regresie și o bază sintetică populată înainte de migrări. Măsoară timpii pe telefon și laptop modest. Țintă propusă pentru prima acțiune utilă sub 3 secunde pe profilul de test convenit.
- [x] **K11 P1** Publică în panoul administratorului revizia activă, ultima migrare, starea serviciilor și erorile cu identificator de suport. Compară versiunea instalată cu cea testată. O verificare verde pe GitHub nu confirmă publicarea.
- [x] **K12 P1** Monitorizează costurile pentru stocare, citiri, OCR și sincronizări. Stabilește alerte înaintea pragurilor convenite. Dacă se oprește o automatizare, rămân accesibile originalele și procedura manuală.
- [x] **K13 P1** Verifică pagina de prețuri, înscrierea și mesajele pentru oferta de lansare. Testează 31 ianuarie și 1 februarie 2027, al zecelea și al unsprezecelea beneficiar. Solicitarea de interes nu produce factură sau abonament.
- [ ] **K14 P2** Pe pagina publică prezintă un flux real cu date fictive marcate, apoi limitele și compatibilitatea. Testează traseul vizitator → cont gratuit → prima firmă → prima solicitare. Promisiunile despre ANAF și programe trebuie să coincidă cu matricea verificată.
