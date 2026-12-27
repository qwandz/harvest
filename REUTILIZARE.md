# Componente existente (fără licențe plătite pentru biblioteci)
Harvest folosește biblioteci verificate pentru componentele generice; logica de validare și legătura contabil-client rămân specifice proiectului.

| Componentă | Proiect / serviciu | Decizie |
| --- | --- | --- |
| OCR | [Tesseract.js](https://github.com/naptha/tesseract.js) + modele ron/eng | Integrat. Rulează în browser cu modele găzduite local, nu trimite documentele la servicii externe. |
| PDF | [PDF.js](https://github.com/mozilla/pdf.js) | Integrat: extrage textul existent și imaginea pentru OCR. |
| XML / ZIP | [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser), [fflate](https://github.com/101arrowz/fflate) | Integrate; XML validat structural, arhive originale păstrate. |
| ANAF SPV | [anaf-js (MIT)](https://github.com/lost-pixels-software/anaf-js) | Integrate utilitarele SPV pure pentru data/ora României și limita de 60 de zile. Pentru autentificare și descărcare folosim contractul oficial și fetch; SDK-ul complet include Node/Bun/fișiere locale, deci nu-l importăm pe Worker. |
| Registru firme | [ANAF servicii publice](https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/servicii_sincron.html) | Integrat la adăugarea clientului, fără abonament suplimentar sau certificat. |
| SAGA WEB | [API oficial](https://web.sagasoft.ro/DocumentatieAPI) | Integrat pentru coada de import, fără import automat. Gratuit suplimentar pentru utilizatorii SAGA WEB; abonamentul SAGA existent rămâne separat. |
| Interogare ANAF asistată | [ts-anaf (MIT)](https://github.com/florin-szilagyi/ts-anaf) | SDK/CLI/MCP util pentru teste autorizate. Nu instalăm MCP cu drept de transmitere fiscală pentru portal. |
| Scanare/crop | [jscanify (MIT)](https://github.com/puffinsoft/jscanify) | De evaluat cu poze Z. Necesită OpenCV.js și testare pe telefoane; nu adăugăm pachetul mare înainte să măsurăm efectul. |
| Autentificare | [Better Auth](https://better-auth.com/blog/1-5) | Suport nativ D1; candidat pentru securizarea producției (MFA, recuperare cont, sesiuni). Migrarea conturilor înainte de lansare necesită testare dedicată. |
| Extragere pe șabloane | [invoice2data (MIT)](https://github.com/invoice-x/invoice2data) | Candidat pentru șabloane pe furnizori/rapoarte Z; Python, necesită o gazdă separată. Nu înlocuiește procesarea locală gratuită din prima versiune. |
| Arhivă documente | [Paperless-ngx](https://github.com/paperless-ngx/paperless-ngx) | Sistem matur self-hosted. Necesită server/container, procesor OCR, bază de date proprie; opțional pentru o instalare locală, nu Worker nativ. |
| OCR avansat | [PaddleOCR (Apache 2.0)](https://github.com/PaddlePaddle/PaddleOCR) | Evaluare ulterioară pe poze dificile; rulează Python/model pe hardware propriu sau serviciu separat, deci gratuitatea codului nu înseamnă găzduire gratuită. |

Nu introducem secrete sau documente reale în teste. Pentru facturi românești, prioritatea rămâne XML-ul ANAF, nu OCR. Pentru Z, cerem originalul A4200 când este disponibil; nu fabricăm documente fiscale.

## Reconciliere bancară
- [Papa Parse (MIT)](https://github.com/mholt/PapaParse), versiunea 5.5.3: integrat pentru citire CSV în browser și pe Worker (același parser pentru previzualizare și validare), maparea coloanelor, separatori locali, export cu protecție împotriva formulelor.
- [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser): reutilizat pentru extrase ISO 20022 camt.053, un singur IBAN RON, intrări individuale contabilizate. Intrările grupate/stornate și valutele străine nu sunt importate automat.
- [Actual Budget](https://github.com/actualbudget/actual): model de flux (previzualizare, import, evitarea dublurilor, reconciliere); nu integrăm serverul separat de buget personal. Dublurile identice de extras sunt omise, suprapunerile cer confirmare explicită; nu deduplicăm tranzacții doar după sumă.
- [ERPNext](https://github.com/frappe/erpnext) (GPL-3.0) și [Libre Accounting](https://github.com/libre-accounting/libre-accounting) (fork GPLv3): soluții contabile complete, nu pachete Cloudflare Worker; [Akaunting](https://github.com/akaunting/akaunting) are acum licență BSL, cu restricții de utilizare. Nu copiem cod din aceste produse și nu înlocuim SAGA. Pentru Harvest preferăm componente mici, licențe compatibile și procesare în contul existent.

Asocierile sunt sugestii pentru facturi RON aprobate/exportate, validate manual, fără a modifica statutul de plată al facturii sau a trimite operațiuni la SAGA. Centralizatorul CSV este pentru verificare, nu import contabil SAGA. Originalele încărcate de clienți rămân în R2; sursa textuală a extrasului importat este stocată privat în D1 și disponibilă în UTF-8. Limite: 500 KB, 500 rânduri, fără plăți parțiale sau grupate, fără acces direct la bancă, fără validare de sold.

## Colectarea documentelor de pe telefon și rapoarte Z taxi
- [Tesseract.js](https://github.com/naptha/tesseract.js/blob/master/docs/performance.md): un singur worker OCR reutilizat pentru fiecare lot de fotografii, redimensionare/contrast local pentru bonuri, fără serviciu OCR extern. Originalele se păstrează; citirea se poate omite și repeta în cabinet. HEIC original poate fi păstrat, iar citirea depinde de suportul dispozitivului.
- [ANAF A4202 (taximetrie)](https://static.anaf.ro/static/10/Anaf/Declaratii_R/4202.html): format electronic distinct pentru aparatele fiscale de taxi. Harvest păstrează fișierele fiscale originale încărcate ca „Alt document”; nu generează A4202 din poze și nu face o validare fiscală.
- [Norme AMEF, HG 804/2017, art. 65](https://static.anaf.ro/static/10/Anaf/legislatie/HG_804_2017.pdf): raportul Z de taximetrie poate conține curse, distanțe, total încasat, TVA și serii fiscale; nu presupunem că defalcarea numerar/card este tipărită. Un raport X este diferit de Z. Contabilul verifică datele și tipul în original.
- [SAGA C, introducerea raportului Z](https://manual.sagasoft.ro/sagac/topic-97-introducerea-raportului-fiscal-z.html): centralizator CSV pentru verificarea lunară, nu înregistrare contabilă automată din OCR. Confirmarea dosarului din portal nu este depunere fiscală; originalele se păstrează conform indicațiilor contabilului.

### Scadențe și fișe parteneri

- [ERPNext Accounts Receivable](https://github.com/frappe/erpnext/blob/develop/erpnext/accounts/report/accounts_receivable/accounts_receivable.py), [GPLv3](https://github.com/frappe/erpnext/blob/develop/license.txt): inspirație pentru tranșele de vechime și separarea plăților confirmate de cele viitoare. Nu se copiază implementarea.
- [Odoo Customer Invoices](https://www.odoo.com/documentation/master/applications/finance/accounting/customer_invoices/overview.html), [LGPLv3](https://github.com/odoo/odoo/blob/20.0/LICENSE): inspirație pentru fișa de partener distinctă de raportul de scadențe. Nu se importă cod sau servicii.
- Se reutilizează intern registrul partenerilor, conversia exactă a sumelor, validarea calendarului și sursele existente D1. Nu se construiește un registru contabil sau sold istoric: urmărirea manuală și diferențele alocărilor bancare nu se însumează; suprapunerile și asocierile vechi sunt excluse. Notele de credit, dublurile și sursele nevalidate necesită revizuire. Ciorna este text privat efemer, fără trimitere.

### Biroul de lucru zilnic

- [TaxDome Inbox+](https://help.taxdome.com/article/inbox-notification-types) și [chat](https://en-gb.help.taxdome.com/article/1487-chats-overview): inspirație pentru o coadă privată cu legături directe spre surse și ciorne de text reutilizabile; fără automatizare de mesaje ori import de cod.
- [Jetpack Workflow](https://jetpackworkflow.com/how-it-works/): inspirație pentru prioritizarea operațională a sarcinilor cu termene salvate și obstacole; nu se copiază implementarea.
- [Paperless-ngx usage](https://docs.paperless-ngx.com/usage/), [repo GPLv3](https://github.com/paperless-ngx/paperless-ngx/blob/dev/LICENSE): model de inbox pentru documente care necesită atenție; nu se importă cod sau servicii. Reutilizare internă: stările documentelor, dovezile legate de solicitări, cursorul existent de citire al conversației, data civilă București și controalele de acces. Nicio stare sau obligație fiscală nu se deduce, nicio acțiune automată nu se efectuează. Ciornele sunt temporare, editabile și nu se trimit.

### Planul cabinetului și jurnalul de timp

- [Karbon Time & Budgets](https://karbonhq.com/resources/introducing-time-and-budgets-embedded-in-your-workflow/) și [TaxDome Time Entries](https://en-gb.help.taxdome.com/article/1529-track-time-overview): inspirație pentru estimare versus timp declarat și jurnal manual pe client. Nu se reproduce fluxul comercial, facturarea sau integrarea externă.
- [Kimai](https://github.com/kimai/kimai), [AGPLv3](https://github.com/kimai/kimai/blob/main/LICENSE), și [ERPNext Timesheets](https://docs.frappe.io/erpnext/timesheets), [GPLv3](https://github.com/frappe/erpnext/blob/develop/license.txt): inspirație pentru activități, proiecte și rapoarte. Nu se importă cod sau servicii. Se reutilizează tiparele Harvest D1 de firmă/perioadă, validarea datei și a sumelor în unități minore, istoricul de revizii, controlul de acces și auditul. Planurile cabinetului sunt separate de estimările comerciale și centrele de cost ale clientului; nu sunt contracte, facturi, venituri, salarii sau creanțe. Copierea lunii anterioare este explicită, numai în formular; nu există recurență automată.
