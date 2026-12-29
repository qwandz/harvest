# Control aritmetic fiscal cu versiuni - pilot, 29.12.2026

Acest modul este o fundație pură, fără dependențe noi, rețea, stocare, date reale,
postări contabile sau depuneri. **Nu este motor fiscal complet, certificat,
validator ANAF, stat de salarii sau decont fiscal.** Un rezultat aritmetic
corect nu dovedește încadrarea fiscală, eligibilitatea, completitudinea,
dreptul de deducere sau suma de plată. Nu se propun automat taxe sau obligații.

## Surse oficiale citite la 29.12.2026

- [Cod fiscal, ediția ANAF adnotată, ultima actualizare Legea 204/2026,
  norme metodologice HG 602/2025](https://static.anaf.ro/static/10/Anaf/legislatie/Cod_fiscal_norme_2023.htm):
  art. 291 alin. (1), (2), (4)-(6); art. 78 alin. (2) lit. b), 138 lit. a),
  139 alin. (1) lit. a), 156, 157 alin. (1) lit. a), 220^3 alin. (1),
  220^4 alin. (1) lit. a). Titlul URL nu reprezintă anul textului;
  antetul consultat afișează actualizarea 204/2026. Este o ediție informativă,
  nu republicare legislativă. Verificarea juridică profesională rămâne necesară.
- [Legea 141/2025 publicată pe ANAF](https://static.anaf.ro/static/10/Anaf/legislatie/L_141_2025.pdf),
  art. II, III: cotele 21% și 11% începând cu 01.08.2025; regimurile
  tranzitorii distincte NU sunt acoperite.
- [Broșură ANAF cote TVA](https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Cotele_de_TVA_09.2025.pdf)
  și [material ANAF din 17.06.2026](https://static.anaf.ro/static/10/Iasi/material_informativ_17-06-2026.pdf):
  confirmă cotele și cazurile specifice condiționate. Exemplul normelor
  (miere NC 0409 00 00) ilustrează o situație de 11%; modulul nu clasifică
  bunuri/coduri NC din descriere. Testul 11% pe bază de 250 lei este sintetic,
  nu un exemplu monetar publicat.
- [D300, OPANAF 174/2026 - formular și instrucțiuni](https://static.anaf.ro/static/10/Anaf/formulare/D300_OPANAF_174_2026.pdf):
  rândurile 9/10 (p. 8-9 PDF), date din jurnalul vânzărilor pentru cotele
  21%/11%, cu alte situații și ajustări prevăzute; rândurile 24/25
  (p. 10) se referă la TVA deductibilă la achiziții, care nu se inferă aici.
  Din acest motiv modulul produce numai indicii de reconciliere pentru
  vânzările selectate, nu valorile finale ale rândurilor. Toate valorile
  sunt bani, fără să aplice conversie/rotunjire la lei pentru formular.
- [MF RO_CIUS și regula BR-RO-Z2](https://mfinante.gov.ro/static/10/eFactura/PrezentareE-factura.pdf)
  (limită de două zecimale pentru câmpurile de total, inclusiv BT-116/117).
  Rotunjirea la ban pe grupul de cotă folosită aici este convenție explicită
  de control al aritmeticii (half-up pe valori pozitive), nu o probă de
  validare completă EN16931/RO_CIUS. Nu se respinge drept fiscal nevalid
  un document în care rotunjirea diferă; se trimite la verificare.

## API și exemple sintetice

Import server sau browser:
```js
import {FISCAL_RULE_VERSIONS as V, FISCAL_REVIEW_LIMITS, fiscalRuleCatalog,
        reviewVatInvoice, reviewVatPeriod, reviewPayrollCase} from './fiscal-rule-review.js';
const inv = {
  rule_version: V.vat, client: 'firma-test', invoice_ref: 'factura-test-1',
  source_sha256: 'a'.repeat(64), // doar fixture; în integrare hash real din original
  issue_date: '2026-02-10', tax_point_date: '2026-02-10',
  direction: 'sale', currency: 'RON', treatment: 'ordinary-domestic-taxable',
  confirmed: true,
  groups: [{rate: 21, base_bani: 10000, vat_bani: 2100, treatment_confirmed: true},
           {rate: 11, base_bani: 25000, vat_bani: 2750, treatment_confirmed: true}],
  total_base_bani: 35000, total_vat_bani: 4850, total_gross_bani: 39850
};
const check = reviewVatInvoice(inv);
const report = reviewVatPeriod({
  rule_version: V.vat, client: 'firma-test', period: '2026-02',
  confirmed_selection: true, invoices: [inv]
});
const salary = reviewPayrollCase({
  rule_version: V.payroll, client: 'firma-test', period: '2026-11',
  employee_ref: 'TEST-EMP-1', source_sha256: 'b'.repeat(64),
  currency: 'RON', scenario: 'secondary-normal-full-taxable',
  gross_lei: 8000, confirmed: true
});
```

### TVA vers. RO-VAT-2025-08-01-2026-12-29-v1

Contabilul confirmă explicit impozabilitatea internă obișnuită, data
exigibilității și data emiterii identice, moneda RON, baza impozabilă deja
determinată și încadrarea fiecărei cote. Pentru 11% confirmarea se referă
la îndeplinirea condițiilor legale concrete din art. 291 alin. (2), fără
inferență automată. Aceeași cotă apare o singură dată în grupurile facturii.
Nu există valori implicite pentru confirmări. Câmpurile suplimentare sunt
refuzate. 01.08.2025–29.12.2026, inclusiv; nu extrapolează în viitor.
Limita de 2 grupuri, 500 facturi și 1.000.000.000.000 bani este de pilot,
nu legală. Valorile în bani sunt întregi siguri JS și calculul folosește
BigInt. Calculul nu mută diferențele în factură și nu modifică originalul.

`reviewVatInvoice` întoarce `status: 'arithmetic_match' | 'review_required'`,
`issues`, fiecare grup cu bază, TVA declarată și TVA aritmetic așteptată,
diferență și articol; totaluri declarate, sumă a grupurilor, total așteptat.
Fiecare eroare are cod și diferență în bani (declarat minus calculat).
Date/cazuri neacoperite aruncă eroare `code: unsupported_fiscal_case` cu
mesaj românesc. O diferență nu dovedește automat o factură nevalidă.

`reviewVatPeriod` reexecută formula pe intrările brute, refuză documente
din altă firmă/perioadă, referințe originale sau hash-uri duplicate, lista
goală și cele mai mult de 500 de facturi. Dacă oricare are diferențe,
`groups` și `d300_sales_evidence` sunt null (nu ascunde o populație parțial
agregată). În caz de potrivire, agregă exact TVA declarată pe fiecare
factură (nu recalculează TVA prin rotunjire globală a perioadei).
Rezultatul rămâne `observed_selection_only: true`,
`period_completeness_proven: false`. Pentru lunile 2026 doar,
`d300_sales_evidence` include **sumele observate** pentru rândurile 9/10
din OPANAF 174/2026, în bani, numai vânzări. Nu există rânduri de cumpărări
24/25 (TVA facturată ≠ TVA deductibilă), nu există TVA de plată, valori
finale de decont, XML sau semnare. În decembrie 2026 se inspectează datele
de până la 29, nu se presupune finalizarea lunii.

Sunt neacoperite: cote istorice și tranzitorii, TVA la încasare, taxare
inversă, scutiri, importuri/exporturi/tranzacții intracomunitare, avansuri,
facturi rectificative, regularizări, pro-rata, curs valutar, reguli de
deducere, încadrare produs, orice obligație de declarare sau scadență.

### Salariu vers. RO-PAYROLL-SECONDARY-2026-v1

**Caz limitat:** contabilul trebuie să confirme toate condițiile simultan:
salariat în România cu contract individual de muncă secundar (nu funcție
de bază), luna completă, condiții normale, contribuții datorate conform
regulilor obișnuite în România, fără regim special, fără plafon/minim de
ajustare sau orice excepție, brut în bani integral inclus în bazele
CAS/CASS/CAM, fără deduceri/rețineri suplimentare, concedii,
indemnizații, avantaje în natură, tichete ori alte venituri. Nu se deduce
eligibilitatea din salariu. Interval de pilot 8.000–1.000.000 lei, multiplu
de 400 lei; nu prag legal. Această limită asigură că fiecare valoare
aritmetică CAS/CASS/impozit/CAM are lei întregi; nu implementăm aici
rotunjirea D112 sau cazurile cu fracțiuni. Perioada 01–11/2026 (luni complete
trecute la data consultării). Nu se colectează CNP sau nume angajat;
referință pseudonimă și dovadă sursă.

Formule aritmetice pentru acest caz: CAS 25% din brut (art. 138 lit. a și
139), CASS 10% din brut (156 și 157), impozit 10% din brut minus CAS/CASS
(78 alin. (2) lit. b), CAM 2,25% din brut (220^3 și 220^4). Exemplul sintetic
8.000 lei -> 2.000 CAS, 800 CASS, bază impozit 5.200, impozit 520, CAM 180,
net aritmetic 4.680, cost aritmetic 8.180 lei. CAM este aici o alocare
aritmetică individuală, nu suma CAM declarabilă pentru angajator.
Nicio obligație/scadență/stare fiscală nu se deduce. Fără D112, stat de
salarii, popriri, contribuții speciale, REGES sau plăți.

## Integrare obligatorie

- Funcțiile pure nu autentifică și nu citesc/decriptează originalul; serverul
  trebuie să verifice sesiunea și rolul proprietarului, accesul la firma
  selectată și SHA-256 calculat pe bytes originale/fișier de test, folosind
  referința canonică și revizia documentului, nu să pretindă că hash-ul furnizat
  de apelant este autentic. Confirmarea trebuie să fie nouă la orice
  schimbare de valori/sursă/versiune. Pentru pilotul UI fără original real,
  etichetează explicit inputul ca exemplu sintetic și nu ca observație
  verificată. Nu există operațiuni de scriere.
- Nu preselecta cote, regim, eligibilitate, perioade sau casete de confirmare
  pentru date reale. Nu folosi `arithmetic_match` ca stare ANAF.
- Afișează explicit limitarea `pilot_only`, `legal_validation:false`,
  `statutory_filing:false`, versiune și data ultimei verificări.
- `fiscalRuleCatalog` este catalogul versiunilor acestui modul, NU lista
  completă ANAF și nu descrie alte module/integrații ale Harvest. Formularele
  D100, D101, D205, D207, D212, D390, D406, D700, A4200/A4202, S1002–S1005
  rămân fără motor de calcul aici; D300/D394/D112 sunt controale parțiale.
- Resursele și regulile sunt instantanee; o nouă versiune explicită, teste
  și verificare contabilă sunt necesare după orice schimbare legislativă.
  Nu muta data de valabilitate fără surse. Nu se activează servicii externe,
  chei, certificate, transmisii, date reale sau abonamente.

Teste: `node --test test/fiscal-rule-review.test.js` (13 teste, numai
fixture fictive și aritmetică exactă; fără ANAF/DUK live, fără test interfață
în acest modul izolat). Nu sunt exemple monetare oficial acceptate.
