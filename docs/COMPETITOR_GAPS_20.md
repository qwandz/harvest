# Harvest — program comparativ de 20 de funcționalități

Baza verificată: `64e555eeef67aee0f6b0ae3818aafb4c21e68f69` (52 funcții publicate, 222 teste; șabloane de spațiu de lucru). Lista indică **planul** pe 5 livrări, nu funcții publicate în avans. Catalogul public se actualizează numai odată cu funcționalitatea implementată și testată. Nu am copiat cod protejat și nu adăugăm servicii plătite ori modele externe.

| # | Livrare | Lacună / funcționalitate reală | Referință oficială de produs | Delimitare Harvest |
|---:|---|---|---|---|
| 1 | 1 — Aprovizionare | Compararea ofertelor furnizorilor pentru același articol, cantitate, UOM și monedă | [ERPNext Supplier Quotation](https://docs.frappe.io/erpnext/supplier-quotation) | Alegere explicită, fără trimitere/comandă |
| 2 | 1 | Angajamente private de cumpărare, termen și sursă de ofertă | [Nexus comenzi furnizori](https://www.docs.nexuserp.ro/articol/comenzi-pentru-furnizori/2867) | Nu sunt propunerile de reaprovizionare existente; nu se cumpără |
| 3 | 1 | Recepții declarate parțiale, cantități acceptate/respinse și rest | [SmartBill recepție furnizor](https://ajutorgestiune.smartbill.ro/article/291-informatii-necesare-pentru-completarea-receptiei-de-la-furnizor) | Nu este NIR, inventar sau mișcare stoc |
| 4 | 1 | Control comandă–recepție–factură aprobată și diferențe | [ERPNext Purchase Invoice](https://docs.frappe.io/erpnext/purchase-invoice) | Legături verificate; fără postare sau plată |
| 5 | 2 — Stocuri și bunuri | Observații lot/expirare, cantitate și sursă per gestiune | [Nexus trasabilitate](https://www.docs.nexuserp.ro/articol/verificare-trasabilitate-produse-finite/4961), [ERPNext batch](https://docs.frappe.io/erpnext/batch) | Fără alocarea automată ori afirmații de trasabilitate oficială |
| 6 | 2 | Repartizarea declarativă exactă a costurilor accesorii pe poziții | [ERPNext landed cost](https://docs.frappe.io/erpnext/landed-cost-voucher) | Simulare pe aceeași monedă, fără evaluare stoc |
| 7 | 2 | Predare/primire și istoric custodie bunuri | [WinMENTOR fișa mijlocului fix](https://portal.winmentor.ro/wme/suport/help/fisa-mijlocului-fix/), [ERPNext asset movement](https://docs.frappe.io/erpnext/asset-movement) | Nu schimbă dreptul de proprietate, amortizare sau fișa oficială |
| 8 | 2 | Jurnal vehicule kilometraj/combustibil și consum calculat | [WinMENTOR WME, cap. parc auto](https://download.winmentor.ro/WMEnterprise/Documentatie/PREZENTARE%20WME/Avantaje%20WME%20fata%20de%20WM/WME%20-%20Avantaje%20WME%20pana%20la%20vers.25.091.pdf#page=29) | Date manuale; nu este foaie de parcurs fiscală, fără deductibilitate |
| 9 | 3 — Finanțe | Tranșe și scadențe planificate pentru factura urmărită | [ERPNext Payment Terms](https://docs.frappe.io/erpnext/payment-terms) | Nu alocă încasări și nu schimbă scadența reală |
| 10 | 3 | Scenarii de flux de numerar cu sold inițial declarat | [FGO buget cash-flow](https://www.fgo.ro/blog/cum-iti-faci-un-buget-de-cash-flow-pentru-urmatoarele-6-luni/) | Proiecții, nu sold bancar sau promisiune |
| 11 | 3 | Comparație valutară pe curs și valori declarate | [WinMENTOR IFRS](https://download.winmentor.ro/WMEnterprise/Documentatie/IFRS/WME%20-%20Documentatie%20IFRS.pdf#page=6), [ERPNext Currency Exchange](https://docs.frappe.io/erpnext/currency-exchange) | Fără deducție de curs/gain-loss și fără note contabile |
| 12 | 3 | Confirmarea externă declarată a soldului partenerului și diferențe la fotografia internă | [SAGA situații clienți/furnizori](https://manual.sagasoft.ro/sagac/topic-60-situatii-clienti---furnizori.html) | Fără expediere, compensare sau alterarea urmăririi |
| 13 | 4 — Comercial | Comenzi clienți și progres livrare declarat | [Oblio bon comandă](https://www.oblio.eu/intrebari-frecvente/cum-emit-oferta-deviz-bon-comanda), [ERPNext Sales Order](https://docs.frappe.io/erpnext/sales-order) | Nu sunt estimări; fără rezervări, facturare ori livrare executată |
| 14 | 4 | Liste private de prețuri partener/articol/valabilitate și simulare discount | [SmartBill liste speciale](https://ajutor.smartbill.ro/article/247-ce-sunt-listele-de-preturi-speciale) | Nu modifică retroactiv catalogul/ciornele; fără TVA sau emitere |
| 15 | 4 | Loturi private de propuneri de plată cu verificare pe facturi eligibile | [SmartBill situația plăților](https://ajutorgestiune.smartbill.ro/article/359-actiuni-in-situatia-platilor) | Fără ordin de plată, transmitere, transfer sau stare 'plătit' |
| 16 | 4 | Pipeline privat de prospecte/cereri de colaborare | [Clio opportunities](https://help.clio.com/hc/en-us/articles/10272935235099-Track-Prospective-Clients-With-Opportunities-in-Clio-Grow) | Fără colectare externă ori conversie/cont automat; nu este dosar juridic |
| 17 | 5 — Cabinet | Proiecte/fișe de lucru private pe firmă, independente de lună | [Nexus proiecte](https://www.docs.nexuserp.ro/articol/proiecte-in-nexus-erp/5380), [ERPNext Project](https://docs.frappe.io/erpnext/project) | Nu sunt dosare judiciare sau acte legale |
| 18 | 5 | Șabloane de pași și jaloane pe proiect, previzualizare/confirmare explicită | [Clio task lists](https://help.clio.com/hc/en-us/articles/9206286672155-Task-Lists), [ERPNext project template](https://docs.frappe.io/erpnext/project-template) | Separat de profiluri lunare/fiscale; fără termene legale calculate |
| 19 | 5 | Buget de proiect și comparații exacte timp/onorariu/cost declarat | [ERPNext project costing](https://docs.frappe.io/erpnext/project-costing) | Fără facturare sau profit contabil; evită dublarea dovezilor |
| 20 | 5 | Fișă de control al calității lunare, proprietar confirmă criterii/surse/versiuni | [ERPNext Quality Review](https://docs.frappe.io/erpnext/quality_review) | Nu modifică aprobările, nu dovedește conformitate sau închidere fiscală |

## Reutilizare responsabilă

Proiecte consultate pentru concepte, nu preluarea de cod: [InvenTree MIT](https://github.com/inventree/InvenTree), [SolidInvoice MIT](https://github.com/SolidInvoice/SolidInvoice), [Frappe MIT](https://github.com/frappe/frappe/blob/develop/pyproject.toml), [ERPNext GPL-3.0](https://github.com/frappe/erpnext), [Dolibarr GPL-3+](https://github.com/dolibarr/Dolibarr), [Kanboard MIT](https://github.com/kanboard/kanboard), [Frappe CRM AGPL-3.0](https://github.com/frappe/crm). Surse consultate pentru limita funcțiilor și analogii, nu sfat contabil/juridic.

## Criterii de fiecare livrare

Acces doar proprietar autorizat, verificare tenant/firmă, validări exacte de dată și unitate, revizii/atomicitate și istoric, niciun efect contabil/fiscal/plată involuntară. UX română, date sintetice, toate instrumentele disponibile independent de șablon; teste native D1 și interfață, catalog public doar pentru funcții livrate. Nicio informație privilegiată sau reală în pilot.

## Registrul implementării

- Livrarea 1: [PR 51](https://github.com/qwandz/harvest/pull/51) — oferte, angajamente, recepții și control facturi.
- Livrarea 2: [PR 52](https://github.com/qwandz/harvest/pull/52) — loturi, costuri accesorii, custodie și kilometraj.
- Livrarea 3: [PR 53](https://github.com/qwandz/harvest/pull/53) — tranșe, scenarii de numerar, comparații valutare și confirmări sold.
- Livrarea 4: [PR 54](https://github.com/qwandz/harvest/pull/54) — comenzi clienți, liste de prețuri, propuneri de plată și prospecte.
- Livrarea 5: proiecte, modele de pași/jaloane, buget și timp de proiect, revizuire lunară privată; legătură directă din centrul de control către firma și luna alese. Toate cele 20 de lacune au implementări separate, fără afirmație de echivalență cu un ERP fiscal ori de superioritate a produsului. Publicarea fiecărui lot rămâne supusă CI, testelor și verificării după deploy.
