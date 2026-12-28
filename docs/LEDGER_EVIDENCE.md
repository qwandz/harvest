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
