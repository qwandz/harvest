# Harvest — următoarele 20 de lacune utile (programul II)

Bază verificată `6d16ea14149c0b3b3ec76b7ef34d95340f402861`, 75 funcții și 276 teste; distinct de COMPETITOR_GAPS_20.md și cele trei livrări de migrare, SAF-T și integritate. Plan de lucru, nu promisiune de funcții deja lansate. Funcțiile apar în catalog numai după implementare și testare. Scope-ul fiecărei livrări poate fi clarificat la verificarea codului.

| # | Lot | Funcționalitate | Sursă de produs | Limita |
|---:|---|---|---|---|
| 1 | A — Echipă | Responsabil principal și rezervă pe firmă | [Zafirok](https://accounting.zafirok.com/functionalitati) | Nu acordă drepturi |
| 2 | A | Responsabil pe sarcină existentă și coadă privată | [ManagerConta](https://ajutorconta.smartbill.ro/article/804-managerconta-meniul-principal-si-pagina-acasa) | Grant eligibil existent, fără schimbare stare sarcină |
| 3 | A | Capacitate lunară pe colaborator și sarcină declarată | [Zafirok ERP](https://accounting.zafirok.com/blog/erp-pentru-firma-de-contabilitate) | Minute explicite, nu salariu |
| 4 | A | Predare de responsabilitate pentru absențe planificate | [Brivio](https://brivio.ro/preturi) | Flux privat de confirmare, fără schimbare de permisiuni |
| 5 | B — Input salarizare | Referințe pseudonime salariați și contract declarat | [NextUp HR](https://nextup.ro/articole/ce-module-are-un-erp-si-cum-alegi-ce-ai-nevoie/) | Fără CNP, registru oficial ori calcul legal |
| 6 | B | Pontaje și absențe lunare, minute exacte | [NextUp HR](https://nextup.ro/articole/ce-module-are-un-erp-si-cum-alegi-ce-ai-nevoie/) | Input declarat, fără stat salarial |
| 7 | B | Control dovezi absență/concediu și cantități declarate | [NextUp HR](https://nextup.ro/articole/ce-module-are-un-erp-si-cum-alegi-ce-ai-nevoie/) | Fără drepturi calculate sau date medicale |
| 8 | B | Predare input salarizare și excepții, CSV de lucru | [SAGA](https://manual.sagasoft.ro/sagac/search.php?cauta=E+SERV&page=1) | Fără D112, salarii sau REGES |
| 9 | C — Bancă | Registru conturi bancare așteptate și acoperire | [SAGA Casa-Banca](https://manual.sagasoft.ro/sagac/topic-45-casa-banca-deconturi.html) | Nu interoghează bănci |
| 10 | C | Control sold final vs sold inițial + rulaje | [SmartBill Jurnal banca](https://ajutorconta.smartbill.ro/article/712-jurnal-de-banca) | O monedă, dovezi declarate |
| 11 | C | Continuitate între extrase, suprapuneri și goluri | [Nexus contabilitate](https://www.nexuserp.ro/program-de-contabilitate) | Nu dovedește acoperire bancară completă |
| 12 | C | Revizuire excepții tranzacții nealocate | [SmartBill Jurnal banca](https://ajutorconta.smartbill.ro/article/712-jurnal-de-banca) | Nu alocă plăți și nu postează |
| 13 | D — Dovezi | Manifest control pachet export SAGA | [SAGA Import](https://manual.sagasoft.ro/sagac/topic-76-import-date.html) | Identități și hash, fără trimitere |
| 14 | D | Comparație manuală rezultat import SAGA | [SAGA Import](https://manual.sagasoft.ro/sagac/topic-76-import-date.html) | Nu confirmă postarea |
| 15 | D | Audit discrepanțe e-Factura locală și înregistrare revizuită | [SmartBill Conta](https://www.smartbill.ro/preturi/contabilitate) | Nu contactează SPV, nu certifică |
| 16 | D | Pregătire pachet de raportare lunară pe dovezi salvate | [ManagerConta](https://www.smartbill.ro/produse/managerconta) | Previzualizare și confirmare fără publicare/expediere |
| 17 | E — Comercial | Program recurent comercial cu previzualizare | [Oblio](https://www.oblio.eu/intrebari-frecvente/cum-emit-o-factura-recurenta-lunara-pe-baza-de-abonament) | Nu generează facturi fiscal și nu trimite |
| 18 | E | Fișă de consum și calcul tarif pe indici declarați | [Nexus](https://www.docs.nexuserp.ro/articol/facturare-recurenta-indecsi-contoare/4249) | Exact, fără facturare |
| 19 | E | Evidență distinctă a onorariilor cabinetului și încasărilor declarate | [Zafirok](https://accounting.zafirok.com/functionalitati) | Nu transformă planul de onorariu în venit real |
| 20 | E | Coada deciziilor de reînnoire contracte, cu surse/date | [ManagerConta](https://www.smartbill.ro/produse/managerconta) | Fără semnare, prelungire ori comunicare automată |

## Reutilizare responsabilă
[Kanboard MIT](https://github.com/kanboard/kanboard/blob/main/LICENSE), [Frappe HR GPL-3.0](https://github.com/frappe/hrms/blob/develop/package.json), [OCA România AGPL-3.0 / per modul](https://github.com/OCA/l10n-romania), [SolidInvoice MIT](https://github.com/solidinvoice/solidinvoice), [PHIVE Apache-2.0](https://github.com/phax/phive). Referințe conceptuale, fără copiere de cod sau noi dependențe. Sursa oficială ANAF este autoritativă pentru formulare/validare. Nu înlocuim contabilitatea, salarizarea, validarea sau depunerea oficială.

## Verificare
Drepturile existente nu se extind implicit; proprietar/tenant și revizii exacte, date sintetice, limite explicite fără trunchiere tăcută, CLI CI + D1 și browser real mobil/desktop, catalog și preseturi. Nicio cheltuială nouă, comunicare externă, postare/plată/depunere automată sau date reale. Registrul implementării se actualizează după fiecare lot.

- Lot A: responsabil principal/rezervă, responsabil sarcină, plan capacitate cu estimări explicite pe sarcină și predări planificate cu revizuire. Responsabilitatea este privată și nu este permisiune. Colaboratorul vede numai marcajul propriu în sarcinile deja autorizate. Limite 25 rânduri/pagină, maximum 100 colaboratori eligibili, 50 firme comune (fără afișare parțială) și 20 firme/predare, 1000 predări/spațiu. Starea de aprobare este decizie internă, nu confirmare a accesului viitor. Nu se calculează salarii/ore legale și nu se contactează persoane.

- Lot B: referințe pseudonime, pontaje lunare, minute de absență declarate și dosar de predare, CSV și excepții. Minute întregi, nu calcul de salariu sau drepturi legale. D112/REGES rămân procese externe autorizate. Datele și dosarul sunt private, nu conțin CNP, nume salariat sau informații medicale. Limitele disponibile sunt explicite (500 referințe/firmă, pagini, 240 luni/referință), fără pretenție de completitudine fiscală.

- Lot C: conturi bancare așteptate, control de sold aritmetic RON, continuitate intervale observate și revizuire poziții nealocate. Intervalele datei tranzacțiilor nu sunt perioada oficială a extrasului; golurile și suprapunerile sunt observații locale, nu dovezi de completitudine. Nu se modifică extrasul, asocierile/plățile ori contabilitatea. Audit fără detalii financiare, revizii și amprentă de sursă.

- Lot D: control pachet export SAGA pe original local și identități salvate, rezultat extern declarat manual pe identități, comparație UBL locală cu date revizuite (fără unitatea de măsură implicită, validare fiscală sau SPV), pachet lunar fotografiat pe artefacte selectate, verificat amprenta și stare. Verificări ETag/versiune/bytes, observație de moment, nu garanție atomică între D1/R2; anteriorul export nu are hash istoric așteptat. Nicio expediere, publicare ori actualizare contabilă. Surse [Cloudflare R2](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/), [fast-xml-parser MIT](https://github.com/NaturalIntelligence/fast-xml-parser/blob/master/LICENSE) deja folosit cu gard de parsing; PHIVE conceptual, fără reguli copiate.

- Lot E: revizuiri ale aparițiilor recurente proiectate din contracte deja existente, fișe de consum pe indici/rată cu referințe independente și exactitate în bani, registru privat distinct al onorariilor cabinetului și încasărilor declarate, decizii de reînnoire cu date explicite și stare neactuală la sursă modificată. Fără contract executat, factură emisă, plată, postare, semnare sau mesaj. [ERPNext GPL-3.0](https://github.com/frappe/erpnext/blob/develop/erpnext/accounts/doctype/subscription/subscription.py) conceptual; nimic copiat. Cele 20 funcții sunt implementări distincte la finalul loturilor, fără afirmație de superioritate absolută sau conformitate fiscală.

## Registrul implementării
- Lot A (1–4): [PR59](https://github.com/qwandz/harvest/pull/59), testat 282/282.
- Lot B (5–8): [PR60](https://github.com/qwandz/harvest/pull/60), testat 286/286.
- Lot C (9–12): [PR61](https://github.com/qwandz/harvest/pull/61), testat 290/290.
- Lot D (13–16): [PR62](https://github.com/qwandz/harvest/pull/62), testat 299/299.
- Lot E (17–20): revizuiri recurente, consum/tarif, onorarii și reînnoiri; verificarea exactă a livrării și publicarea sunt condiționate de CI/teste native și verificarea post-deploy.
