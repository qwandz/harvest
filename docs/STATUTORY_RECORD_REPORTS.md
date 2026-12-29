# Modele locale de registre financiar-contabile (pilot)

**Limite:** acestea sunt proiecții și modele de lucru pentru verificare, nu registre
contabile oficiale, documente semnate ori declarații ANAF. Nu se postează nimic,
nu se calculează TVA/impozite, nu se transmit date, nu se presupune aplicabilitatea
regimului, nu se arhivează legal. Numai date fictive (referințe `DEMO-…` și
confirmare explicită). Nu există validare criptografică a documentelor indicate,
a apartenenței sursei în afara inputului sau a revizuirii declarate. Cifrele
rezultă exclusiv din pozițiile furnizate; un exemplu corect matematic nu înseamnă
o contabilitate corectă ori completă.

## Surse oficiale și modele

Consultate 29.12.2026 (modelele și normele publicate de autoritate, nu o verificare
juridică exhaustivă a formei consolidate aplicabile fiecărui exercițiu):

- [OMFP 170/2015, publicat pe ANAF](https://static.anaf.ro/static/10/Anaf/legislatie/OMFP_170_2015.pdf),
  articolele 2–5 și cap. V secțiunea a 2-a, p. 8–10. Pentru persoane/entități
  cu regim de partidă simplă aplicabil, selectat explicit. Nu toate PFA sunt
  automat partidă simplă; regimul/opțiunea și norma de venit vs. sistem real
  nu se deduc din forma juridică. Art. 5 descrie și opțiunea de partidă dublă
  până la balanță pentru anumite persoane; nu presupune obligație de bilanț.
- [OMFP 2634/2015, textul și anexa 1 pe ANAF](https://static.anaf.ro/static/10/Anaf/legislatie/OMFP_2634_2015.pdf),
  pct. 44–57, inclusiv registrele, formele de înregistrare și criterii
  informatice. Nu se aplică aici termenele istorice de retenție din PDF.
- [Anexele 2 și 3, modele și norme specifice MF](https://www.mfinante.gov.ro/static/10/Mfp/noutati_legislative/anexe2_3ordin2634_2015.pdf).
  Paginile relevante au fost verificabile prin extragerile indexate ale PDF-ului
  oficial (3–4, 11, 15, 17–19, 44, 56). Descărcarea directă a anexelor a dat HTTP
  503 la verificarea locală; nu susținem verificarea binară completă a PDF-ului.
- [Informare ANAF privind modificarea prin OMF 1447/2023](https://static.anaf.ro/static/3/Galati/20230530141244_reglem_conta.pdf).
  Cerințele actuale de arhivare și reconstituire trebuie verificate distinct,
  în special versiunea consolidată și excepțiile pe tip de document și regim.
- [ANAF Întrebare-răspuns privind înregistrarea sumelor cu TVA în RJIP](https://chat.anaf.ro/ANAFI.nsf/0/7E94308619871E23C2257E970040919D).
  Valoarea se preia brut din document, inclusiv TVA când este cazul; nu se
  determină automat venitul fiscal.

| ID | Cod / sursă | Câmpuri și reguli verificate în model |
| --- | --- | --- |
| `pfa-receipts-payments` | 14-1-1/b, OMFP 170 p. 9 | Nr. crt., data operațiunii, fel/număr document, explicații, încasări numerar/bancă, plăți numerar/bancă; totaluri lunare și total selecție. Un rând reprezintă o operațiune distinctă. |
| `pfa-inventory` | 14-1-2/b, OMFP 170 p. 10 | Nr. crt., denumirea elementului inventariat, valoarea de inventar declarată; data și motivul inventarului. Nu însumează active, creanțe, datorii ca valoare netă. |
| `double-journal` | 14-1-1, OMFP 2634 anexa 3 p. 17 | Nr. crt., data înregistrării, fel/nr./data documentului, explicații, simboluri debit/credit, sume debit/credit; un articol simplu echilibrat. Articolele compuse nu se împart arbitrar. |
| `double-inventory` | 14-1-2, anexa 3 p. 18 | Nr. crt., element/cont, valoare contabilă, valoare inventar, diferență exactă col. 3−4, cauză; fără ajustare contabilă. |
| `double-cash` | 14-4-7A, anexa 3 p. 44 | Entitate/zi/cont casă, sold anterior cu referință, Nr. crt., Nr. act casă, Nr. anexe, explicații, încasări/plăți numerar, total cu sold precedent și sold rezultat. Nu admite sold negativ în secvența furnizată. |
| `double-trial-balance` | 14-6-30, anexa 3 p. 56 | Simbol/denumire, solduri inițiale, rulaje lună, total sume, solduri finale (fiecare debit/credit); patru egalități diagnostice. Modelul tratează soldul net de început de lună pe un singur cont, nu totaluri cumulate YTD/alte variante. |
| `double-general-ledger` | 14-1-3, anexa 3 p. 19 | Un cont sintetic, sold de la 1 ianuarie, fiecare lună explicită până la luna selectată, defalcarea rulajului debitor pe conturi corespondente creditoare, rulaj creditor total, sold rezultat. Maximum 10 corespondente. |

Nu s-au implementat aici alte variante de balanță, Cartea mare șah, fișele de
cont analitice, registrele specifice altor entități, registrele fiscale distincte,
evaluarea stocurilor, bilanțurile anuale, salarizarea sau depunerea electronică.
Formele au etichetele și câmpurile surselor, nu reproducerea grafică identică a
formularului tipărit și nu numerotarea legală a volumelor/paginilor. Câmpurile
adiționale de pilot (identificator de sursă, limite, stare, perioadă) sunt
separate de coloanele modelului. Browserul poate tipări/salva PDF local.

## Contract de integrare

Modul pur ESM `src/statutory-record-reports.js` funcționează în browser și Node.
Nu depinde de biblioteci noi. Pentru UI, montați doar o cale locală de lucru,
fără stocarea automată a datelor și fără date reale; dacă va fi introdus un
endpoint ulterior, autentificarea/tenant isolation și verificarea server-side
a inputului/sursei sunt obligatorii.

- `STATUTORY_RECORD_CATALOG`: array de modele, `id,title,code,regime,periodKind,sourceUrl,sourceDate,signers`.
- `sampleStatutoryRecordInput(id)`: input fictiv editabil pentru fiecare model.
- `buildStatutoryRecordReport(input)`: validează forma exactă și calculează
  proiecția. Returnează metadate și coloane `{title,money,group}`, rânduri
  `{id,sourceRef,cells}` (RJIP include și `group` lună), `summaries`, `totals`,
  opțional `opening` și `checks.equalities`, `notes` și watermark.
- `renderStatutoryRecordHtml(input)`: HTML standalone escapate, CSP fără
  resurse/rețea, watermark și în antetul tabelului repetat la tipărire.
- `renderStatutoryRecordCsv(input)`: export UTF-8 BOM, delimitator punct și
  virgulă, valori RON cu virgulă zecimală, referințe și watermark în fiecare rând,
  neutralizare formule în celulele text. Nu este format de import SAGA/ANAF.

Input comun obligatoriu:

```js
{
  kind: 'pfa-receipts-payments', pilot: true,
  entity: {id:'DEMO-PFA',name:'PFA Fictiv',regime:'single',regimeConfirmed:true},
  period: {start:'2026-11-01',end:'2026-11-30'},
  coverage: 'selected', // alternativ complete-declared; fără certificare independentă
  rows: [
    {id:'DEMO-R1',entityId:'DEMO-PFA',sourceRef:'DEMO-D1',reviewed:true,
     number:1,date:'2026-11-02',documentType:'Chitanță',documentNumber:'DEMO-001',
     description:'Încasare fictivă',channel:'cash',direction:'receipt',amountBani:12345}
  ],
  options: {}
}
```

Folosiți exemplele generate ca schemă pentru fiecare raport. Sumele de intrare
sunt numere întregi de bani (nici flotanți, nici șiruri ambigue), valori nenegative
în limita declarată și totaluri sigure. Se refuză cheile necunoscute, regimul
greșit, referințele care nu încep cu DEMO-, rânduri neconfirmate, entități
diferite, duplicate de ID și de număr registru, date nevalide/în afara perioadei,
cronologie inconsistentă, conturi nevalide, perioade greșite. Nu se pretinde
detectarea tuturor dublurilor economice; același document poate justifica mai multe
poziții și trebuie verificat de contabil. Limite conservative: 1000 poziții,
1 trilion bani/valoare, date începând cu 2016, un an calendaristic, simpla partidă
pe un an sau lună; pentru date efective/alte exerciții sunt necesare verificări.
Datele de inventar/registrele de casă pe zi se selectează explicit.

Test focalizat: `node --test test/statutory-record-reports.test.js`.
