# Studioul privat de pregătire a finanțărilor

Acest spațiu intern extinde fișa de analiză firmă–apel existentă. Nu este formularul
oficial, nu scrie automat cererea, nu semnează și nu transmite către autorități.

1. Contabilul identifică ghidul, versiunea, data și clauzele relevante. Confirmă
   explicit că lista cerințelor este completă și că a consultat regulile aplicabile.
2. Dosarul documentar conține referințe către originale deja autorizate pentru
   aceeași firmă. Încărcarea folosește fluxul securizat existent; asocierea cu
   cerința este manuală. Nu transferăm documente la furnizori externi. Verificarea la sigilare confirmă doar prezența obiectelor private R2, nu recalculează hash-ul sau certifică documentul.
3. Proiectul conține exclusiv note și ipoteze introduse de utilizator. Dacă regulile
   de redactare proprie sunt necunoscute sau restrictive, utilizați spațiul pentru
   colectare și organizare, nu pentru textul cererii. Nu este asistent de redactare
   automată.
4. Bugetul condiționat de regulile declarate ale ghidului este separat de
   scenariile private de venituri, costuri și numerar. Valori necunoscute nu sunt
   zero. Moneda este explicită; fără conversii, taxe, procente sau garanții
   inventate. Calculul este limitat la o rată uniformă, un plafon și o regulă TVA comune pozițiilor eligibile; pentru scheme cu rate diferențiate sau formule speciale, nu declara o rată unică și păstrează calculul oficial separat. Condițiile și estimările sunt responsabilitatea contabilului.
5. Revizuirea finală cere și potrivirea documentată actuală, cu același ghid, versiune și dată; fișa, potrivirea și metadatele dovezilor sunt legate de revizii. Produce un manifest privat sigilat de pregătire, nu un
   formular oficial completat. Utilizatorul verifică originalele și completează
   separat șabloanele și portalul specific apelului. Nicio depunere automată.

## Documentare de proiectare

- [Comisia Europeană: Get prepared](https://webgate.ec.europa.eu/funding-tenders-opportunities/spaces/OM/pages/1867942/Get%2Bprepared)
  — condițiile apelului, planul de lucru, bugetul detaliat, anexe și dovezi.
- [Comisia Europeană: Submit a proposal](https://webgate.ec.europa.eu/funding-tenders-opportunities/spaces/OM/pages/1867927/Submit%2Ba%2Bproposal%2B%E2%80%94%2BElectronic%2BSubmission%2BSystem)
  — părțile A/B și documentele cerute în sistemul oficial; șabloanele sunt
  specifice programului și trebuie obținute din portal.
- [Manual MySMIS2021](https://dwh4smis.fonduri-ue.ro/ords/f?p=105%3A0%3A7922003909510%3AAPPLICATION_PROCESS%3DP_PDF%3A%3A%3AFILE_ID%3A153885372949750921)
  — sistemul oficial de ciclul proiectelor, documente justificative și autoritate.
- [FastGrants](https://github.com/predictivelabsai/FastGrants) (MIT declarat în
  proiect): referință conceptuală pentru dosare și etape, nu reutilizăm modelul
  autorității de plată sau procentele generice.
- [GrantSource](https://github.com/ballipongala/GrantSource) (MIT declarat în
  README): comparat conceptual pentru documente/proiect, fără preluare de cod,
  integrarea AI externă sau cheie plătită.

Aceste surse au fost consultate pentru structura experienței, nu pentru
precompletarea regulilor vreunui apel. Ghidul efectiv și eventualele modificări
prevalează. Nu se afirmă eligibilitate, conformitate fiscală, validarea oficială
a costurilor sau rezultatul finanțării.


## Pachet local de pregătire (ZIP)

În etapa Verificare finală, proprietarul poate previzualiza un dosar sigilat
**actual** și confirma descărcarea privată. Pachetul conține manifestul sigilat,
criteriile/condițiile declarate în revizia potrivirii, raportul HTML imprimabil,
patru tabele CSV (cerințe, criterii, buget, prognoză) și exact originalele asociate.
Fișierele au căi deterministe `originale/<ID>.<extensie permisă>`; numele
original consemnat este în inventar, nu este folosit ca o cale de arhivă.
Raportul indică și identitatea firmei din cabinet la momentul previzualizării (date curente declarate, nu parte a sigiliului istoric și nu validare oficială). HTML este fără scripturi sau resurse externe; textul este tratat ca date, CSV
neutralizează prefixele de formule. Bugetul și prognoza sunt distincte, în moneda
declarată, cu valori necunoscute explicite; fără conversii sau deducții inventate.

Limită: 20 originale, 20 MiB însumat și cel mult 10.000.000 octeți per original.
Serverul verifică proprietarul, firma, sigiliul, revizia fișei și potrivirii,
actualitatea apelului, referințele și metadatele originale, apoi HEAD R2
pentru dimensiune/ETag. Fiecare original este transmis doar prin accesul privat
condiționat de ETag și revizie. Browserul limitează octeții primiți, compară din
nou previzualizarea și verifică SHA-256 exact față de sigiliu. Abia după toate
verificările creează arhiva fără compresie în memoria locală, folosind dependența
existentă [fflate (MIT)](https://github.com/101arrowz/fflate/blob/master/LICENSE),
fără încărcare într-un serviciu nou. [R2 API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
oferă acces condiționat la obiect; [limitele Workers](https://developers.cloudflare.com/workers/platform/limits/)
motivează pachetul local și limita strictă. Web Crypto SHA-256 pe HTTPS verifică
octeții, nu scanează malware și nu certifică autenticitatea documentului.

Dacă originalul lipsește, metadatele / ETag-ul / hash-ul s-au schimbat, apelul
sau potrivirea nu este actuală ori dimensiunea depășește limitele, nu se creează
un ZIP parțial. Manifestul istoric rămâne disponibil, iar documentele individuale
pot fi consultate prin fluxul privat existent, cu reverificare; nu le prezentăm
ca un pachet actual verificat. Versiunea sigilată nu se rescrie. Pentru un ghid
modificat creează o nouă fișă de grant și un nou studio. Arhiva descărcată este
sensibilă și necriptată: păstreaz-o în siguranță. Nu este pachet oficial de
depunere, nu trimitem documentele și nu garantăm eligibilitatea.
