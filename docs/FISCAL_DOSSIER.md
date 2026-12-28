# Dosar fiscal · Centru de raportare (pilot)

Acesta este un flux de **pregătire și control intern**, nu un program contabil
statutar certificat, un validator ANAF, o declarație calculată, o depunere,
o semnătură, o declarație oficială generată sau o confirmare de acceptare.

## Zece capacități noi într-un singur centru

1. **Inventar de referințe oficiale pe versiuni**: formulare și linkuri ANAF,
   ordine/revizii publicate, perioada descrisă de sursă, data consultării și
   diferența dintre profil local, istoric sau numai referință. Sursele sunt un
   instantaneu consultat la 28.12.2026; peste 30 de zile sau dată necunoscută
   avertizăm ca depășit. Nu deducem obligația sau termenul unei firme.
2. **Inspecție structurală XML pe profil**: perechi namespace/rădăcină
   documentate pentru D100, D112, D300, D390 și D394 istoric. Parser XML
   restrâns, fără DTD/entități externe, fără executare sau reconstituire.
   Namespace-ul nu identifică întotdeauna revizia exactă a schemei.
3. **Comparație identitate și perioadă**: comparație explicită CUI de firmă
   (nu CNP) și lună calendaristică din antetul XML cu fișa aleasă.
   Pentru alte tipuri de perioadă nu presupunem echivalența; neconcordanțele,
   versiunea istorică și sursa neacoperită rămân distincte. Pentru D394 istoric
   verificăm explicit tipul lunar (L); tipurile T/S/A și tipul necunoscut
   rămân necomparabile cu o lună, chiar dacă luna terminală coincide.
4. **Dovezi sigilate pentru originale și recipise**: comparație exactă
   SHA-256, dimensiune, identitate/stare/metadata D1, ETag/versiune R2 și
   revizie a fișei; istoric imuabil. PDF: doar antet de container, nu
   extragere XFA/XML, semnătură sau interpretarea recipisei. Recipisă XML:
   identificare original, nu interpretarea autorității. Lista istorică
   nu pretinde că a reverificat R2. Maximum 2 MiB/original.
5. **Rezultat de validator extern consemnat** (non-D406): observație manuală
   cu instrument, versiune, dată, referință și original separat încărcat
   de titular; comparație sursă/revizie și dovezi exacte. Nu executăm DUK,
   nu interogăm ANAF și nu schimbăm starea declarației/recipisei.
   D406 folosește fluxul SAF-T dedicat deja existent.
6. **Acoperire segmente D406**: pe originalele asociate și inspectate explicit
   pentru aceeași perioadă, comparăm indexuri, total declarat, monedă/versiune,
   diferențe, duplicate și lipsuri; R2/metadata curente reverificate înainte
   de comparație. Nu deducem validarea tuturor secțiunilor. Maximum 12 fișe.
7. **Control de delimitare D300/D394**: compară data înscrisă a facturii și
   luna de primire pentru documente aprobate/exportate și perioada exactă
   a fișei. Date absente/nevalide și diferențe rămân excepții, nu mutăm
   documente și nu stabilim exigibilitatea sau deducerea TVA.
8. **Comparație parteneri D394**: reutilizează aceleași facturi normale
   eligibile și verificări exacte ale datelor/direcției/monedei, grupează
   pe partener/sens/monedă și permite un control independent declarat
   (număr, net/TVA/total în bani întregi). Dacă există surse excluse,
   nu pretindem totaluri complete sau diferențe definitive. Fără TVA de
   plată/deductibilitate, fără clasificare legală D394.
9. **Control predare D112**: rezumate ale pontajului și capturilor private de
   predare existente pentru cel mult trei luni explicite; excepții și
   existența capturii semnate intern cu sursă actuală. Fără angajați
   nominali/CNP, stat salarial, contribuții sau D112 generat.
10. **Control secțiuni D406**: contabilul alege explicit secțiunile așteptate
    (Header, MasterFiles, GeneralLedgerEntries, SourceDocuments); observăm
    numai prezența top-level în sursele comparabile, nu conținutul sau
    raportarea activelor/stocurilor specifică.

**Flux unificat (+1):** alege firma/luna de lucru (separată de perioada
raportării), deschide fișa existentă sau profilul de declarații, verifică
originalul și versiunea, rulează controalele corespunzătoare fișei, consemnează
dovezile externe distincte și revino la registrul existent. Stările legale,
scadențele și depunerea rămân confirmări/proceduri externe manuale. Nicio
acțiune nu consultă ANAF sau transmite date în exterior.

## Surse primare și decizii

- [Index declarații ANAF](https://static.anaf.ro/static/10/Anaf/Declaratii_R/descarcare_declaratii.htm) și
  [catalog formulare](https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Toateformularele/Toate_Formularele.html),
  [calendar oficial](https://www.anaf.ro/anaf/internet/ANAF/asistenta_contribuabili/info_obligatii_fiscale/calendar_obligatii_fiscale).
- [D100](https://static.anaf.ro/static/10/Anaf/Declaratii_R/100.html): XSD
  24.02.2022 namespace v2; pagina și reviziile din 2026 nu identifică univoc
  perioada exactă după namespace. Nu presupunem versiunea aplicabilă.
- [D112](https://static.anaf.ro/static/10/Anaf/Declaratii_R/112.html): namespace
  v6/v7 din surse, revizii distincte; angajator CIF din elementul direct,
  perioadă explicită, fără CNP. Nu deducem modelul de contribuții.
- [D300](https://static.anaf.ro/static/10/Anaf/Declaratii_R/300.html): OPANAF
  174/2026, revizia v12 din anexă publică; v10/v11 intervale istorice distincte.
  Nu tratăm anexa ca validare XSD completă.
- [D390](https://static.anaf.ro/static/10/Anaf/Declaratii_R/390.html): namespace
  v3 din XSD publicat. [D394](https://static.anaf.ro/static/10/Anaf/Declaratii_R/394.html):
  profil v4 istoric până în iulie 2025; sursa pentru august 2025 are indicații
  namespace care cer verificare suplimentară. Nu declarăm compatibilitatea curentă.
- [D406](https://static.anaf.ro/static/10/Anaf/Declaratii_R/406.html),
  [SAF-T](https://static.anaf.ro/static/10/Anaf/Informatii_R/saf_t.htm),
  [DUKIntegrator](https://static.anaf.ro/static/DUKIntegrator/DUKIntegrator.htm).
  DUK este doar referință spre validator extern; integrări, versiuni și condiții
  de licență/mediu trebuie verificate distinct.
- [A4202 taxi](https://static.anaf.ro/static/10/Anaf/Declaratii_R/4202.html)
  și [AMEF](https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Calendar/Calendar_obligatii_AMEF.htm):
  referințe, nu generare XML din poze/rapoarte Z; nu confundăm A4202 cu A4203.
- [Situații financiare 2025](https://static.anaf.ro/static/10/Anaf/Declaratii_R/1002_5_2025.html):
  S1002/3/4/5, exercițiu explicit, fără extrapolare. [OMFP 2634 anexe](https://www.mfinante.gov.ro/static/10/Mfp/noutati_legislative/anexe2_3ordin2634_2015.pdf):
  registru-jurnal/inventar/cartea mare; ciornele Harvest nu sunt registre statutare.
- [DUKIntegrator wrapper](https://github.com/mihaikelemen/DUKIntegrator)
  (MIT declarat în proiect): analizat conceptual, fără copiere, rulare binare
  externe sau dependențe. Parser local restrâns și modulele de evidență Harvest
  existente sunt suficiente pentru aceste verificări.

## Ce validăm cu un contabil înainte de orice funcție statutară

Tipurile de firme și vector fiscal confirmat, perioade și rectificative, fiecare
versiune exactă XML/PDF/XSD și anexă de validare autorizată, exemple sintetice
independent verificate în DUK/ANAF, conturi și registru-jurnal/inventar/cartea
mare, reguli de postare/inchidere, tratamentul TVA și excepțiile/rotunjirile,
stat salarial și contribuții, AMEF taxi original export/recipisă, acces SPV
și semnătură autorizată. Nu folosim date reale, nu contactăm autorități și nu
completăm formule fiscale până la validarea profesională, tehnică și acordul
explicit. Nu confundăm structura XML cu validitatea fiscală.
