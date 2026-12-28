# Import istoric și control de evidențe

## Delimitare
Harvest este spațiul privat de pregătire și verificare a cabinetului, nu sistem fiscal certificat. Această etapă utilizează o schemă text explicită Harvest; nu este o restaurare proprietară SAGA, SQL/FDB ori baza contabilă oficială. Contabilul confirmă firma, sursa, perioada, moneda și proveniența. Compararea soldurilor declarate nu dovedește independența, integralitatea sau conformitatea sursei. Nu se modifică note, facturi, plăți, conturi, exporturi ori declarații existente.

## Referințe
- [Manual SAGA import date](https://manual.sagasoft.ro/sagac/topic-76-import-date.html), [API SAGA WEB](https://web.sagasoft.ro/DocumentatieAPI) — importul SAGA documentat nu este format universal de backup.
- [ANAF D406](https://static.anaf.ro/static/10/Anaf/Informatii_R/saf_t.htm), [schema și validator oficial](https://static.anaf.ro/static/10/Anaf/Declaratii_R/406.html) — viitoarea etapă de evidențe fiscale; simpla comparație a balanțelor nu validează D406.
- [OCA l10n-romania](https://github.com/OCA/l10n-romania) (AGPL-3.0, licențe per modul): referință conceptuală pentru închidere și extrase, nu cod copiat.
- [PHIVE](https://github.com/phax/phive) (Apache-2.0) și [regulile PHIVE](https://github.com/phax/phive-rules) (artefacte cu NOTICE distinct): motor Java de validare util pentru teste ulterioare; nu componentă Worker instalată.

## Criterii
Fișierele sunt procesate numai ca date text cu limite declarate, fără executare. Valori în unități minore, dată și monedă explicită, verificări pe cont și tranzacție, diferențe vizibile, fără presupuneri de sold. Firmele mari folosesc selecții și loturi controlate; depășirile limitelor se resping, nu se trunchiază în tăcere. Date sintetice pentru toate verificările. Nicio cerere către ANAF, SAGA, bancă ori model extern.

## Schema implementată (versiunea 1)
- Sold inițial și sold final: `source,date,account,currency,debit_minor,credit_minor`.
- Mișcări: `source,transaction_id,line_id,date,account,currency,debit_minor,credit_minor`.
- Exclusiv RON în bani întregi, date ISO, identificatori ASCII conform șablonului. Conturile au rând explicit în ambele balanțe, inclusiv zero; fiecare tranzacție trebuie să aibă debit=credit și minimum două linii identificabile. Ambele balanțe trebuie să se echilibreze. Diferențele se compară pe fiecare cont, nu după totalul net care se anulează.
- Limite pilot: 500.000 octeți/fișier, 640.000 octeți pentru corpul cererii, 2.000 rânduri, 500 conturi, 200 dosare/workspace, 25/pagină, maximum 50 revizii/dosar. Limitele sunt explicite, fără trunchiere. Cabinetele cu volum peste limite trebuie să păstreze verificarea completă în software-ul contabil existent; nu separa artificial tranzacții ori conturi pentru a obține o concordanță aparentă.
- Proiecția locală înainte de depunere nu modifică nimic. Serverul recalculează integral și verifică amprentele SHA-256 ale textelor. Identitatea fișierului firmei este declarată; unicitatea CUI în cabinet se verifică. Dosarul depus are surse imuabile, revizii și stări private. Diferențele ne-reconciliate pot fi consemnate, nu marcate concordante.
- Corectarea prin înlocuirea sau suprascrierea unui import depus NU este disponibilă în această etapă; respingerea îl păstrează în istoric. Nu redenumi sursa ori modifica amprentele pentru a ocoli controlul dublurilor. Un dosar cu surse identice într-o singură zi fără mișcări poate fi valid aritmetic numai dacă sunt două fișiere declarate separat; acest fapt nu dovedește independența.
- [RFC 4180](https://www.rfc-editor.org/rfc/rfc4180.html) — subset CSV strict și delimitat, nu parser universal. [gregnavis/ledger](https://github.com/gregnavis/ledger) (MIT) — referință conceptuală pentru aritmetică exactă, fără cod reutilizat.
