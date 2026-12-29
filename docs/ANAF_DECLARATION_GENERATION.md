# Generarea candidaților XML ANAF · pilot

Verificat 29.12.2026. Scopul este să trecem de la simpla inspecție a unui fișier
la construirea efectivă a unui **candidat XML** din valori declarate de contabil.
Nu este un motor fiscal, semnătură, conversie oficială PDF, depunere, recipisă,
confirmare de acceptare sau afirmație că aceste exemple sunt declarații fiscale
valide. Fără transmitere de date în acest modul. Pilot numai date fictive.

## Contractul modulului

`src/anaf-declaration-generation.js` exportă:

- `ANAF_GENERATION_CATALOG`: inventar cu surse ANAF, revizie și limită clară
  pe 16 coduri; doar D100 și D300 au generator candidat.
- `D100_CANDIDATE_CODES`: opțiunile foarte limitate 121, 150, 604 și 605.
- `D300_GENERATION_FIELDS`: 122 câmpuri după scăderea celor 8 câmpuri comune
  de identificare/perioadă din XSD v12 (130 atribute). `required` este marcajul
  XSD; `required_for_checks` marchează câmpurile suplimentare cerute pentru controalele locale.
- `generateAnafDeclaration(input)`: funcție sincronă pură, fără stocare
  sau rețea; validează input și produce XML. În caz de neconcordanțe aruncă
  eroare fără rezultat. Rezultat: form, period, namespace, filename
  (sufix **_CANDIDAT.xml**), xml, source_url, warnings,
  validation_status='schema-candidate-needs-official-validation'.

Exemplu strict fictiv:

```js
const common = {
  period: '2026-03', reviewed: true,
  company: {cui: '12345678', name: 'FICTIV & TEST SRL', address: 'Str Fictiva 1'},
  declarant: {surname: 'Model', givenName: 'Ana', role: 'Contabil'}
};
generateAnafDeclaration({...common, form: 'D100',
  obligations: [{code: '121', amount: '1000'}, {code: '604', amount: '50'}]});
```

Pentru D300, aceeași identitate + period/reviewed, `form:'D300'` și
`fields: { ... }` cu numele exacte din `D300_GENERATION_FIELDS`. Nu acceptă
suprascrierea identității/perioadei, elemente sau atribute arbitrare,
valori JS Number, transformări de date de firmă, câmpuri necunoscute,
caractere XML de control, sau profiluri anterioare/ulterioare anului 2026.
R17_2, R28_2, R29_2, R30_2, R31_2, R32_2, R33_2, R34_2, R35_2, R36_2,
R37_2, R38_2, R39_2, R40_2, R41_2 și R42_2 sunt cerute explicit pentru
controalele locale; zero este introdus, nu presupus. Toate valorile numerice
trebuie să fie șiruri; sumele sunt lei întregi, nu bani sau valori în valută.
Controalele folosesc BigInt, fără floating point pentru sume. CUI-ul are
format structural; existența și apartenența fiscală nu sunt verificate.
Integrarea trebuie să lege firma de sesiune/cabinet și să autorizeze în
modul pilot explicit; `reviewed:true` singur nu este control de acces.

## Surse exacte, implementare și limite

### D100

[Pagina ANAF](https://static.anaf.ro/static/10/Anaf/Declaratii_R/100.html)
publică OPANAF 57/19.01.2026, PDF actualizat 27.11.2026, soft J și anexă
14.09.2026, dar reutilizează [XSD v2 din 24.02.2022](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/d100_24022022.xsd).
[Anexa din 14.09.2026](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/structura_D100-D710_0126_140926.pdf)
include coduri și câmpuri absente din XSD, de exemplu
`bifa_impozit_minim`, noul cod 704 și email-ul diferă (`mail` în anexă,
`mai` în XSD). **Nu reconciliem arbitrar conflictul** și nu pretindem
compatibilitatea validatorului actual. Candidat generat numai pentru
intersecția de câmpuri documentată în XSD, fără cazuri speciale.

- Anexa: modelul 1# pentru 150, 604, 605; modelul 9# pentru 121.
- Pentru 121, opțiune strict limitată fără deduceri/reduceri/sponsorizări/AMEF,
  trimestru calendaristic 03/06/09/12 în 2026; `cota=1` potrivit anexei.
- Toate patru codurile: cont bugetar 5503 (anexa actualizează 20470101),
  completat cu X până la 10 caractere; nominal 25LU și calcul exact
  nr_evid (pozițiile 1–21, apoi suma cifrelor modulo 100). Pentru decembrie
  2026, nominal ianuarie 2027. Nu efectuăm calendarul zilelor nelucrătoare
  sau determinarea termenului legal; compară indicațiile autorității pentru
  situația exactă.
- Suma datorată este introdusă explicit. Pentru modelul restrâns, suma
  de plată este egală cu suma datorată; dedus/restituit 0. Control
  `totalPlata_A` este suma datorat + plată, iar celelalte sume admise în
  formula anexei sunt zero. Nu calculăm taxa din venituri.
- Nu funcționează pentru rectificative, succesor, modificare an fiscal,
  dizolvare, accize, cote speciale, alte perioade sau obligații.

### D300

[Pagina ANAF](https://static.anaf.ro/static/10/Anaf/Declaratii_R/300.html)
publică OPANAF 174/2026 pentru ianuarie 2026 și ulterior. Link-ul
[schemă XSD v12](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/d300_v12_11022026.xml)
are extensia XML dar conține XSD; descărcare HTTPS directă confirmată.
[Anexa v12](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/structura_D300_v12.0.0_10022026.pdf)
conține neconcordanțe cu schema inclusiv rânduri R69–R73 și R74+ care nu
sunt în XSD, iar antetul anexei păstrează mențiunea august 2025. Aceste
rânduri **nu sunt ghicite sau fabricate**. Catalogul de tipuri/câmpuri
este derivat din XSD descărcat, fără a pretinde implementarea tuturor
restricțiilor fiscale din anexă.

- Verificăm câmpuri obligatorii, limite, enumerări (incl. 615 valori CAEN
  în lista publicată), structură CUI, proporție 0–100 și tipuri de perioadă.
- Nr_evid introdus manual: tip L/T/S/A corespunde codurilor 301–304;
  verificăm identificatorul perioadei, data calendaristică, poziții fixe
  și suma de control a cifrelor. Nu alegem scadența fiscală.
- Control subset anexa: R32_2 = R28_2+R29_2+R30_2+R31_2, diferențele
  R33_2/R34_2, exclusivitatea soldurilor pozitive R35_2/R38_2,
  agregările R37_2/R40_2, soldurile R41_2/R42_2, condiția de solicitare
  rambursare cu sold <5000. Acestea sunt **verificări**, nu calcularea
  bazei impozabile/TVA sau determinarea dreptului de deducere/rambursare.
- `totalPlata_A` rămâne explicit introdus, nu calculat: diferențele
  anexă/XSD împiedică o garanție a tuturor rândurilor. Dacă o informație
  necesară nu are câmp în XSD, nu eliminați informația; utilizați softul
  oficial până la reconcilierea surselor și validarea profesionistă.
- Nu aplicăm complet formulele rândurilor, rotunjiri, situații de TVA la
  încasare/regularizări, validare perioadă exactă, etc. Respingem explicit grup fiscal, temei special, succesor; verificăm V_1 pentru metoda simplificată.

### Restul declarațiilor (doar inventar)

D101 (impozit profit), D112 (salarii/contribuții), D212 (unică), D390
(intracomunitar), D394 (național), D406 (SAF-T), D700 (vector fiscal),
D710 (rectificativă), A4202/F4109 (AMEF), S1002–S1005 (bilanț) sunt
în inventarul cu pagini oficiale. Nu se poate genera doar pentru că
există un formular sau un buton. [XSD D394 publicat 17.09.2025](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/d394_20250917.xml) s-a descărcat direct (SHA-256 d803ea37d4c17430729f3244b93087357c2be71ea488cf299b78fb83ab4822bd); namespace v5, root declaratie394, compilare lxml reușită. [XSD D101 14.02.2025](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/d101_20250214.xsd) nu se poate parsa: eroare de sintaxă linia 115 col.31. Nu corectăm arbitrar schema oficială. D390 are conflict documentat: în
[XSD v3](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/d390_12022021.xsd)
`cos` este obligatoriu, câmpurile den_m1/den_m2 lipsesc, în timp ce
[anexa actuală](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/structura_D390_2020_300424.pdf)
permite zero apariții și cere den_m1 pentru înregistrările prezente;
nu emitem fișiere cu șiruri fictive doar pentru satisfacerea XSD.
A4202 rămâne fișier provenit efectiv de la aparat, niciodată reconstruit din
fotografie. Pentru toate aceste surse verificăm versiunea/perioada și
regulile fiscale exacte înainte de orice generator.

## Test independent (fără date reale sau depunere)

`node --test test/anaf-declaration-generation.test.js` — șapte teste
deterministe (XSD field constraints + limite/aritmetică/period/escapare).
Descărcate direct 29.12.2026, fără executarea softului extern:

- D100 XSD SHA-256: `5dbd86cff78f90e5bfc1dcf737d89d97417648d7fa3de1d5dff56ccea2acd7a8`
- D100 anexă SHA-256: `e374389299342b5fbbd88ce8105b12b21d58f1d12586d5b18e1ea177553045a8`
- D300 XSD SHA-256: `92d5f4bcfcc85563518957d5b23d86f79cbafb94c1a8545586128186f412aeb6`
- D300 anexă SHA-256: `fedbf3b11b3e06e72a5f4be8be3c5b0fafd267a87d71de3261b0fd8af2a89b3e`

Folosind Python lxml 6.1.1 și XMLParser(no_network=True,
resolve_entities=False,load_dtd=False), compilarea schemei ANAF originale
a reușit și `XMLSchema(...).assertValid(...)` a acceptat două exemple
fictive generate: D100 688 bytes (micro + dividende) și D300 701 bytes
(sume explicit zero). Aceasta este dovada validării XSD pentru cele două
exemple, **nu** rezultatul softului J / DUK / serviciului ANAF, și nu dovedește
corectitudinea fiscală, compatibilitatea completă a tuturor cazurilor sau
acceptarea formularului. Nicio depunere, conversie PDF sau cerere externă.
