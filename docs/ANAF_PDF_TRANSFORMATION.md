# ANAF · transformare XML în PDF și validare DAC9 (pilot)

Surse oficiale consultate 29.12.2026:
- [Specificația serviciilor web, p. 2–4](https://www.anaf.ro/declaratii/doc/prezentare_api_declaratii.pdf)
- [Lista codurilor](https://www.anaf.ro/declaratii/listacoduri) (consultare GET a paginii publice, fără date de contribuabil)
- [SAF-T și DUKIntegrator](https://static.anaf.ro/static/10/Anaf/Informatii_R/saf_t.htm): validator republicat la 19.02.2026, comenzi validate/creare PDF documentate pentru D406.
- [DUKIntegrator, distribuție](https://static.anaf.ro/static/DUKIntegrator/DUKIntegrator.htm)

## Contract, coduri și limitări

Transformare oficială: POST către https://webservicesp.anaf.ro/decl/transformare/rest/v1/{tip_declaratie}, corpul XML original și Content-Type application/xml. Nu solicită autentificare. Rezultatul documentat este PDF binar sau eroare JSON. Lista generală verificată este C168, D177, D181, D182, D183, D184, D212, D213, D214, D230, D390, D708, N015, N016, S1079. Nu include D100, D112, D300, D394 sau D406. DAC9 are două rute distincte, nu se introduce în ruta generică:

- transformare: https://webservicesp.anaf.ro/decl/transformare/rest/v1/wsdac9transformare/api/v1/transformare
- validare: https://webservicesp.anaf.ro/decl/validare/rest/v1/wsdac9/api/v1/validate

Contractul de validare generală existent nu se schimbă. Pentru DAC9, exemplele oficiale folosesc atât trace_id hexazecimal de 32 caractere cât și UUID. Se păstrează doar stare, număr erori și trace_id verificat, nu mesajele care pot reflecta date personale. Un rezultat nok poate fi și o eroare de apel. Nu presupunem existența mediului sandbox, nu transmitem date reale nici măcar pentru verificare tehnică și nu confundăm transformarea cu validarea, semnarea, depunerea sau recipisa.

## Implementare și protecții

- `src/anaf-pdf-foundation.js`: preflight XML UTF-8 și structură sigură (2 MiB), copie exactă și SHA-256, scop+consimțământ unic legat de cabinet, firmă, CUI, cod, ID original, revizie, acțiune, hash, dimensiune, confirmare și expirare la cel mult 5 min. Configurația și consimțământul se construiesc exclusiv pe server. Fără transport implicit. Mock-ul nu apelează nici transport injectat și nu fabrică documente PDF; rezultatul local este explicit fără confirmare ANAF.
- `src/anaf-pdf-api.js` și migrarea `0101_anaf_pdf_challenges.sql`: proprietar cabinet, sesiune activă, exact firma și originalul selectat, XML din categoria Alte documente, nerevocat, metadate D1 și referință canonică R2; verificare ETag, versiune, mime, mărime și SHA. Preview-ul nu trimite nimic. Consimțământul se consumă atomic prin DELETE RETURNING; orice schimbare a firmei, documentului, reviziei, sesiunii, acțiunii sau fișierului impune reînceperea previzualizării. R2 și drepturile se reverifică atât înainte de transmitere cât și înainte de eliberarea răspunsului. Un rezultat incert nu determină retransmitere automată.
- Activări distincte **dezactivate implicit** pentru transformare (`ANAF_PDF_ENABLED` și `ANAF_PDF_PROD_ENABLED`) și validare DAC9 (`ANAF_DAC9_VALIDATOR_ENABLED` și `ANAF_DAC9_VALIDATOR_PROD_ENABLED`). Pilotul rulează exclusiv exemplul local fix. Transmiterile oficiale folosesc limită conservatoare comună cu validatorul existent: una/minut global. Audit minimal la încercare (ID document, cod, acțiune), fără XML/mesaje/PDF sau identificatori din fișier în audit. Nu presupunem că apartenența dosarului dovedește identitatea din document; proprietarul confirmă explicit originalul și titularul.
- Răspuns PDF: limită locală 8 MiB, MIME application/pdf, antet PDF, marcaj final EOF, dimensiune conformă dacă este declarată, digest SHA-256 al octeților exacți. Nu preluăm numele furnizorului: atașament cu nume determinist și sigur, fără cache și fără salvare automată. Aceasta este verificare de container, **nu** scan antivirus, verificare XML încorporat, validare semnătură, validitate fiscală sau garanție că PDF-ul se deschide în orice cititor. Un PDF rezultat nu se tratează ca recipisă și nu se afișează automat inline.
- Răspuns JSON: 128 KiB, UTF-8 strict, schemă răspuns limitată, fără redirecționări, fără retry și fără divulgarea textului furnizorului. Nu se generează ori calculează declarația oficială pornind din evidența contabilă; fișierul XML este intrarea explicită.

## Interfața API

GET /api/anaf-pdf/status, GET /api/anaf-pdf/documents?client_id=..., POST /api/anaf-pdf/preview și POST /api/anaf-pdf/run.

Preview: client_id, mode mock/production, code, action pdf/dac9-validation, document_id obligatoriu doar în production. Run repetă exact contextul și include challenge, sha256, source_version, confirm=true, acknowledgement (synthetic-no-network, original-xml-to-anaf-pdf sau original-xml-to-anaf-dac9-validation). Pentru production, attest_owner=true confirmă titularul și originalul. UI-ul trebuie să afișeze acțiunea, destinația, originalul și hash-ul înainte de confirmare. Erorile și rezultatele de validare sunt JSON; succesul transformării oficiale este atașament application/pdf, antete X-Harvest-Pdf-Sha256, X-Harvest-Source-Sha256, X-Harvest-Source-Version, X-Harvest-Signed (not-checked), X-Harvest-Filed (false). Nu trata corpul binar ca JSON. Folosește descărcare explicită, nu previzualizare inline. Revocarea accesului înainte de răspuns oprește eliberarea documentului.

## D406 local (operatorul folosește validatorul oficial)

ANAF publică exemplul exact de comandă cu an și lună. Funcția `planD406DukLocal({action:'validate'|'pdf',year,month})` produce doar programul Java și argumentele documentate prin listă, fără cale arbitrară, shell, PIN, cheie sau mod de semnare. Numele private de lucru sunt DUKIntegrator_AnLunaUI.jar, declaratie-D406.xml și declaratie-D406.pdf. Exemplu pentru perioada 08/2025:

    java -jar DUKIntegrator_AnLunaUI.jar -v D406 declaratie-D406.xml "$" "$" an=2025 luna=8
    java -jar DUKIntegrator_AnLunaUI.jar -p D406 declaratie-D406.xml "$" 0 0 declaratie-D406.pdf an=2025 luna=8

Nu rulează Java în Worker, nu distribuie/reîmpachetează validatorul și nu execută binare terțe descărcate. Contabilul selectează manual versiunea și perioada aplicabile, descarcă programul de pe site-ul oficial și lucrează offline pe calculatorul propriu într-un dosar privat separat. Verificarea identității și integrității distribuției, condițiile de licență/runtime și un test sintetic independent cu validatorul oficial sunt condiții înainte de automatizare locală. Comanda planificată nu dovedește că perioada / formularul sunt aplicabile, că a fost generat PDF sau că XML-ul trece regulile ANAF. Semnarea are loc numai de titular în aplicația oficială, fără încărcarea certificatului/PIN în Harvest.

## Activare, testare și lucru rămas

Testele sintetice ale transporturilor și rutei verifică exact URL, bytes, hash, gate, proprietar/firmă, expirare/concurență, răspunsuri malițioase/greșite, limite, descărcare privată, R2 modificat și proveniență. Nicio cerere POST la ANAF și nicio autentificare, semnare sau depunere reală nu au fost efectuate. Înainte de activare: documentație actuală, termeni/retentie și GDPR, mandat exact, confirmare profesionist, test autorizat cu date fictive, verificare răspunsuri reale și a PDF-ului (structură, atașament XML etc.), configurare explicită separată. Codurile neacoperite rămân în fluxul formelor oficiale / DUK / SAGA, fără promisiune de generare automată.
