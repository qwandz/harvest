# Registrul legislativ

Verificat automat în zilele lucrătoare, numai din surse oficiale. Un proiect de act nu schimbă niciodată calculele. Fiecare regulă nouă se aplică pe perioade: lunile vechi păstrează regula veche.

| Verificat | Act | În vigoare | Pe cine privește | Efect în Harvest | Stare |
|---|---|---|---|---|---|
| 2027-01-01 | [OUG 8/2026, art. 7](https://static.anaf.ro/static/10/Anaf/legislatie/OUG_8_2026.pdf), procedura [OMF 987/2026](https://static.anaf.ro/static/10/Anaf/legislatie/OMF_987_2026.pdf) | 25 februarie 2026; [deciziile se comunică în SPV](https://mfinante.gov.ro/ro/despre-minister/-/asset_publisher/uwgr/content/id/21030198) din decembrie 2026 | Firme cu impozit pe profit sau micro, pentru anul 2025 | Bonificație de 3%, acordată din oficiu și compensată cu obligațiile fiscale. Harvest nu o calculează | Anunțat în aplicație |
| 2027-01-01 | [Legea 162/2026, comunicatul Ministerului Finanțelor](https://mfinante.gov.ro/ro/despre-minister/-/asset_publisher/uwgr/content/id/21040093) | 1–15 ianuarie 2027 | Cumpărători de motorină | Reducerea accizei scade de la 10% la 5%. Se reevaluează la două săptămâni; fără calcul în Harvest | Informativ |
| 2027-01-01 | Paginile ANAF pentru D100, D112, D205, D300, D390, D394 și D406 | – | Toate firmele | Toate fișierele folosite de Harvest pentru D100, D112, D300 și D394 sunt încă publicate; niciun fișier pentru 2027. Codurile au aceleași ediții | Fără modificare de cod |
| 2026-12-31 | [OUG 54/2026, art. 60](https://static.anaf.ro/static/10/Anaf/legislatie/OUG_54_2026.pdf) | 1 ianuarie – 31 decembrie 2027 | Salariați cu normă întreagă, la funcția de bază, cu salariul de bază egal cu minimul brut | 200 lei/lună (ianuarie–iunie) și 100 lei/lună (iulie–decembrie) fără impozit și contribuții, dacă venitul brut nu depășește 4.600, respectiv 4.800 lei. Controlul salarial din Harvest acoperă numai contractul secundar, deci formula nu se schimbă | Anunțat în aplicație |
| 2026-12-31 | [OUG 54/2026, art. 12 pct. 3–5](https://static.anaf.ro/static/10/Anaf/legislatie/OUG_54_2026.pdf) | 19 decembrie 2026; art. 69 nu fixează alt termen pentru aceste puncte | Firme obligate să transmită facturi prin RO e-Factura | Caz nou de inactivitate: a emis facturi, dar nu a transmis niciuna în ultimele 3 luni consecutive; declararea se face după 5 zile de la notificare | Anunțat în aplicație |
| 2026-12-31 | [OUG 54/2026, art. 12 pct. 1–2](https://static.anaf.ro/static/10/Anaf/legislatie/OUG_54_2026.pdf) | 1 ianuarie 2027; afișarea în SPV de la 1 iulie 2027 | Toți contribuabilii | Clasă de risc fiscal stabilită periodic de ANAF. Fără calcul în Harvest | Informativ |
| 2026-12-31 | [OUG 52/2026, art. I pct. 1](https://static.anaf.ro/static/10/Anaf/legislatie/OUG_52_2026.pdf) | 11 decembrie 2026 | Plătitori de TVA cu taxare inversă | Taxarea inversă de la art. 331 alin. (2) lit. c)–f) și i)–l) se aplică până la 31 decembrie 2030. Harvest lasă aceste facturi la verificarea contabilului | Anunțat în aplicație |
| 2026-12-31 | [Codul fiscal, art. 282, ediția ANAF](https://static.anaf.ro/static/10/Anaf/legislatie/Cod_fiscal_norme_2023.htm) | 1 ianuarie 2027 | Firme cu TVA la încasare | Plafonul crește de la 5.000.000 la 5.500.000 lei. Harvest nu are un plafon în cod | Anunțat în aplicație |
| 2026-12-31 | [Codul fiscal, art. 291, ediția ANAF](https://static.anaf.ro/static/10/Anaf/legislatie/Cod_fiscal_norme_2023.htm) | În vigoare | Plătitori de TVA | Cotele sunt 21% și 11%; OUG 52 și OUG 54/2026 nu le modifică | Fără modificare de cod |
| 2026-12-31 | [HG 146/2026](https://static.anaf.ro/static/10/Anaf/legislatie/HG_146_2026.pdf) | 1 iulie 2026 | Angajatori | Salariul minim brut este 4.325 lei. Nu a fost găsită o hotărâre nouă pentru 2027 în sursele accesibile | De reverificat |
| 2026-12-30 | [D300, OPANAF 174/2026, structura v12](https://static.anaf.ro/static/10/Anaf/Declaratii_R/300.html) | ianuarie 2026 | Plătitori de TVA | Rândurile 9, 10, 24 și 25 se completează din facturi; totalurile urmează anexa ANAF | Aplicat |

## De verificat

- Ianuarie 2027: cote, plafoane, formulare și termene. Regulile din aplicație sunt verificate numai până la 29 decembrie 2026.
- D300 pentru ianuarie 2027 (termen 25 februarie 2027): validatorul ANAF curent, J12.0.1, nu respinge anul 2027, dar ANAF a publicat în februarie 2025 și 2026 câte o versiune nouă. Perioadele 2027 rămân închise în generator până la confirmarea formularului; după publicare se actualizează `src/fiscal-coverage.js`, `src/anaf-releases.js` și testele. De verificat zilnic din 20 ianuarie.
- La 1 ianuarie 2027, portalul legislativ nu a răspuns, iar oportunitati-ue.gov.ro refuză citirea automată. Sumarul Monitorului Oficial nu a fost citit act cu act. Pot exista modificări neobservate.

## Cum apare o lege în aplicație

Modificările care îi privesc pe contabili se adaugă în `src/law-watch.js`, cu sursa oficială, data de aplicare și data până la care rămân afișate. Apar în „Noutăți fiscale” și în notificări. Un proiect de act nu se adaugă.

Codurile citate de Harvest AI se reconstruiesc cu `scripts/law-index.mjs` când ANAF publică o ediție nouă; pașii sunt în `docs/HARVEST-AI.md`.

## Finanțări

La fiecare verificare se recitesc și programele din `src/funding-programmes.js`; regulile sunt în `docs/FINANTARI.md`.
