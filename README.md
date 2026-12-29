# Harvest 🌾
Portal pentru cabinetele de contabilitate din România și clienții lor. Cloudflare Workers + D1 + R2. Reduce introducerea manuală a documentelor, fără a înlocui contabilul sau SAGA.

## Flux de lucru
1. Contabilul adaugă o firmă (CUI, denumire, e-mail) și generează o invitație unică, valabilă 7 zile. Căutarea CUI completează denumirea firmei din registrul public ANAF, numai la solicitare.
2. Clientul își creează contul, intră în portalul adaptat pentru telefon și fotografiază sau încarcă facturi, bonuri fiscale, rapoarte Z, extrase sau alte documente. Vede exclusiv propriile documente și starea lor.
3. Originalele sunt păstrate într-un spațiu R2 privat. D1 păstrează câmpurile extrase, asocierile contabile, starea documentelor, amprentele SHA-256, jurnalul și istoricul exporturilor.
4. Facturile UBL sunt citite direct din XML sau arhivă ANAF. PDF.js extrage textul PDF; Tesseract recunoaște text românesc/englezesc din imagini local în browser, fără serviciu AI plătit. Maximum 10 pagini PDF pentru extragere automată. Originalul se păstrează și dacă extragerea eșuează.
5. Contabilul compară documentul cu datele extrase, completează conturile, verifică tratamentul TVA și aprobă. Asocierile aprobate pentru același furnizor și descriere se reutilizează ca sugestii. Totalurile RON trebuie să se reconcilieze.
6. Exportul generează XML conform structurii documentate de SAGA C pentru facturile RON acceptate. În SAGA: **Diverse → Import date**. Faceți copie de siguranță a unei firme de test înainte de import și verificați documentele înainte de validare. „Exportat” nu înseamnă „înregistrat în contabilitate”.
7. Opțional pentru SAGA WEB: configurați cheia de acces generată în **Utilizatori → Integrare API**. Harvest păstrează cheia criptată și trimite lotul aprobat direct în coada de import a SAGA numai după confirmarea contabilului. `importAutomat=false` este obligatoriu; importul și validarea se fac în SAGA. Verificați coada în aceeași zi, fiindcă fișierele încărcate și rapoartele sunt șterse în ziua următoare. Cheia rotită de SAGA este salvată securizat. Dacă rezultatul este incert, lotul nu se retrimite automat; verificați manual în SAGA și reautorizați dacă este necesar.
8. Rapoartele Z aprobate: total, bază, TVA, numerar, card, alte încasări; centralizator CSV pentru verificare. Nu transformați fotografii de rapoarte Z în facturi sau fișiere A4200 fabricate. Dacă aparatul fiscal furnizează A4200 original, utilizați importul nativ SAGA. Exportul contabil automat Z necesită configurarea și validarea defalcării pe cote TVA, tipuri de încasare, clienți fictivi și conturi.

## Instalare locală
Node 22+ (testat Node 24); nu este necesar un cont Cloudflare sau ANAF pentru date de test fictive.
```sh
npm ci
cp .dev.vars.example .dev.vars
# Înlocuiți valorile exemplu cu secrete generate aleatoriu.
npm run migrate
npm run dev
```
Deschideți în privat adresa afișată de Wrangler, urmată de fragmentul `/#setup=<cheia-inițială>` (înlocuiți marcajul cu cheia reală); creați primul cont de contabil cu un nume de utilizator unic și minimum 12 caractere la parolă. Autentificarea se face cu utilizator și parolă; emailul este păstrat ca adresă de contact. Nu partajați acest link. Configurarea inițială poate fi efectuată o singură dată.
```sh
npm test
```
Testul `node test/integration.mjs` se rulează doar pe o bază locală nouă, fictivă, cu serverul pe localhost:8788 și cheia locală de test din fișier. Nu îl rulați pe mediul de producție.

## Găzduire Cloudflare

### Lansare ghidată prin GitHub Actions (recomandat)
1. În [Cloudflare API Tokens](https://dash.cloudflare.com/profile/api-tokens), creați un token cu șablonul **Edit Cloudflare Workers**, apoi adăugați, dacă nu există deja, permisiunile pentru cont **D1: Edit** și **Workers R2 Storage: Edit**. Limitați la un singur cont Cloudflare. Nu folosiți Global API Key. Verificați că R2 este deja activat și că există un subdomeniu workers.dev; fluxul nu activează facturarea sau un plan plătit.
2. Accesați [GitHub → Settings → Secrets and variables → Actions](https://github.com/qwandz/harvest/settings/secrets/actions) și adăugați două *repository secrets* (plus ID de cont dacă sunt mai multe conturi) (nu fișiere, issues sau variabile publice):
   - `CLOUDFLARE_ACCOUNT_ID` — Opțional dacă tokenul permite accesul la un singur cont. Obligatoriu dacă mai multe conturi sunt vizibile.
   - `CLOUDFLARE_API_TOKEN` — tokenul cu permisiunile limitate de mai sus.
   - `HARVEST_BOOTSTRAP_SECRET` — cheie aleatorie proprie de 32–128 caractere, pe care o păstrați într-un manager de parole pentru a configura primul cont de contabil. Nu o introduceți în discuții publice.
3. În [Actions → Publică Harvest în Cloudflare](https://github.com/qwandz/harvest/actions/workflows/cloudflare-deploy.yml), alegeți **Run workflow**, ramura `main`, și bifați confirmarea creării resurselor UE. Acțiunea verifică testele, creează sau reutilizează numai D1 UE și R2 UE privat, aplică migrările, publică Worker-ul, generează o cheie de criptare unică dacă lipsește, configurează cheia inițială și verifică endpointul de sănătate. Adresa rezultată apare în rezumatul rulării.
4. Deschideți linkul privat de activare: adresa publicată, urmată de `/#setup=<cheia-inițială>`. Cheia nu se stochează în cod și dispare din bara de adrese după citire. Creați contul de contabil. Folosiți doar date fictive sau anonimizate până la verificările de securitate și contabilitate. Revocarea tokenului după lansare elimină accesul GitHub la Cloudflare, dar nu oprește Worker-ul deja publicat.

Fluxul se execută exclusiv la solicitare, din ramura principală, nu la fiecare commit sau pull request. Nu trimite cheile la ANAF/SAGA, nu șterge date, refuză resursele cu jurisdicție sau acces public neconform și nu suprascrie un Worker omonim cu alte legături. Prima execuție reală depinde de permisiunile contului. D1 și R2 oferă cote gratuite; utilizarea în afara cotelor poate avea costuri. Limitați volumul documentelor înainte de lansare.

### Alternativă: configurare manuală cu Wrangler
Contul Cloudflare și înregistrarea aplicației ANAF nu sunt disponibile încă. Nu sunt create automat resurse cu costuri.
- Workers Static Assets pentru portal, D1 pentru date structurate, R2 privat pentru documente originale.
- Creați D1 și R2 cu jurisdicție UE, conform cerințelor de protecție a datelor. Nu publicați domeniul R2.
- D1 și R2 au cote gratuite, dar depășirea limitelor poate produce costuri. Verificați limitele, volumul și configurația de facturare. Nu activați automat funcții plătite.
```sh
npx wrangler d1 create harvest-db --jurisdiction eu
npx wrangler r2 bucket create harvest-documents --jurisdiction eu
# Completați ID-ul real D1 în wrangler.jsonc (ID-ul zero este intenționat).
npx wrangler d1 migrations apply DB --remote
npx wrangler secret put BOOTSTRAP_SECRET
npx wrangler secret put TOKEN_ENCRYPTION_KEY
npm run deploy
```
Secrete aleatorii, diferite, minimum 32 caractere; nu le includeți în Git. Eliminați cheia inițială după crearea contului. Conectați repository-ul GitHub privat în Workers Builds după validarea configurației.
- [Locația datelor D1](https://developers.cloudflare.com/d1/configuration/data-location/)
- [Locația datelor R2](https://developers.cloudflare.com/r2/reference/data-location/)
- [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/)
- Stocarea în UE nu garantează singură conformitatea GDPR. Verificați acordurile de prelucrare, retenția, ștergerea, controalele de acces, copiile de siguranță și răspunsul la incidente înainte de utilizarea datelor reale.

## Conectare ANAF / SPV (doar preluare)
Înregistrați Harvest ca aplicație de dezvoltator la ANAF. Configurați secretele OAuth și adresa HTTPS de revenire exactă:
```sh
npx wrangler secret put ANAF_CLIENT_ID
npx wrangler secret put ANAF_CLIENT_SECRET
npx wrangler secret put ANAF_REDIRECT_URI
# https://<domeniu-harvest>/api/anaf/callback
```
Contabilul accesează **ANAF / SPV → Conectează ANAF** și se autorizează cu certificatul digital calificat înrolat pentru firmele corespunzătoare. Nu solicitați sau partajați PIN-ul, parola certificatului, cheia privată sau tokenul în chat. Utilizăm stare OAuth de unică folosință, tokenuri criptate, reîmprospătarea tokenului la expirare, și interogare pentru CUI selectat. Loturi de maximum 20 mesaje noi per rulare. Nicio transmitere de facturi sau declarații fiscale la ANAF. Deconectarea șterge tokenul local, nu revocă automat autorizarea la ANAF. Testarea în sistemul real este posibilă numai cu înregistrare și certificat autorizat. Procesarea UBL a fost testată cu structură sintetică; CII și notele de credit necesită verificare separată. Semnătura calificată MF/ANAF din arhivă se păstrează, dar nu este validată independent.
- [Documentație OAuth ANAF](https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/servicii_oauth.html)
- [Specificații e-Factura](https://mfinante.gov.ro/ro/web/efactura/informatii-tehnice)
- [SAGA e-Factura](https://manual.sagasoft.ro/sagac/topic-89-e-factura.html)
- [Import XML SAGA](https://manual.sagasoft.ro/sagac/topic-76-import-date.html)
- [Rapoarte Z în SAGA](https://manual.sagasoft.ro/sagac/topic-97-introducerea-raportului-fiscal-z.html)
- [API SAGA WEB](https://web.sagasoft.ro/DocumentatieAPI)

## Verificări înainte de utilizarea cu date reale
Versiune inițială, nu software contabil complet sau certificat. Testați mai întâi cu documente sintetice ori anonimizate corespunzător. Confirmați ediția SAGA, importul real într-o firmă de test, semnăturile digitale, excepțiile fiscale, acte în valută, note de credit, discounturi, cote TVA multiple, rotunjiri, TVA la încasare, taxare inversă și deductibilitatea bonurilor. Testați fotografii reale reprezentative, fără date confidențiale; înregistrarea contabilă rămâne sub controlul contabilului. Pentru producție: analiză de securitate, autentificare multifactor, recuperare cont, revocare sesiuni, retenție/ștergere/export, monitorizare, copii și restaurare, cote documente, control acces, verificare datelor personale. Confirmați modul de lucru al contabilului înainte de automatizarea înregistrărilor.

## Componente reutilizate
Vezi [REUTILIZARE.md](REUTILIZARE.md).

## Închidere lunară și solicitări

Alege perioada contabilă în pagina **Închidere lunară**, generează lista internă orientativă pe client și completează termenele verificate în calendarul fiscal oficial ANAF. Nu sunt calculate automat obligații sau termene fiscale. Solicitările cu tip de document apar exclusiv în portalul firmei selectate; încărcările sunt legate de solicitare, iar contabilul verifică originalele și marchează finalizarea. Dosarul lunar nu înlocuiește declarațiile fiscale sau validarea din SAGA. Panoul principal evidențiază termenele depășite și apropiate din toate perioadele.

Pentru configurarea și verificarea conexiunilor, deschide pagina **Conexiuni** și urmează [ghidul de integrare](INTEGRARI.md).

## Inbox de cabinet
Carantină criptată pentru redirecționarea către o adresă dedicată cabinetului (neconfigurată până la activarea separată a rutei). Import EML local și clasare explicită a unui atașament spre verificare; conexiune Microsoft Graph de lucru condiționată de configurare autorizată, exclusiv citire. [Configurare și limite](docs/MAIL_INBOX.md). Nu acceptă credențiale în chat, nu activează conexiuni reale în pilot, nu trimite mesaje și nu clasează automat. Nu este activată nicio conectare reală în producție.

## Deconturi retail și online

Import generic CSV explicit pentru borderouri ramburs și deconturi marketplace, cu sumele exacte și sursa fixată; comparație cu poziții bancare eligibile RON selectate și revizuire privată. Control numerar/card/altele declarate vs raport Z standard aprobat. Nu alocă plăți, nu emite bonuri/facturi, nu execută retururi și nu conectează curieri sau marketplace. [Matrice competitivă și priorități](docs/COMPETITOR_MASTER_MATRIX.md).

## Control închidere și evidențe fiscale declarate
Vederi reutilizabile ale ciornelor, control rulaje/valori inițiale și finale declarate separat, comparații ROL/Trezorerie și evidență notificări/mandate SPV cu date confirmate manual. Fără închidere oficială, legalitate, postare sau conexiuni reale. [Surse, utilizare și limite](docs/CURRENT_CLOSE_EVIDENCE.md).

## Cabinet · sugestii, tarif și instrucțiuni
Sugestii conservatoare din furnizori observați anterior, tarif pe volum de documente stocate și anexă estimativă, cronometru explicit al titularului pe sarcină, dovezi angajamente și instrucțiuni permanente versionate pe firmă. Fără cereri automate, facturare, salarii, supraveghere, efect juridic sau schimbări de acces. [Surse și limite](docs/PRACTICE_EVIDENCE_CONTROLS.md).

## Vânzări și urmărire creanțe · dovezi private
Cazuri persistente de urmărire creanțe, control comandă–livrare–factură, observații picking/packing și inspecție retururi. Fără mesaje, alocări, plăți, stoc, livrări, credit note sau efecte fiscale. [Surse și limite](docs/SALES_EVIDENCE_CONTROLS.md).

## Producție de lucru, contribuție, digest și input salarial variabil
Comparație rețetă/consum/rezultat declarat, contribuție aritmetică pe produs din surse selectate independente, digest lunar privat de referințe și anexe salariale variabile pseudonime. Fără FIFO/profit oficial, producție/stoc, publicare/AI, salarii sau efecte fiscale. [Surse și limite](docs/PRODUCTION_CLIENT_PAYROLL_EVIDENCE.md).

## Instrumente de plată declarate și revizuire securitate documente
Cecuri/bilete la ordin: valori, date și rezultate declarate, fără efect juridic sau plată. Observații de securitate declarate extern și coadă manuală privată; nu există scanner antivirus, verificare fișier curat, carantină sau blocare acces. [Surse și limite](docs/FINAL_PRIVATE_EVIDENCE.md), [matrice și praguri de lansare](docs/COMPETITOR_MASTER_MATRIX.md).

## Studio fiscal ghidat (pilot)
Conexiuni → Raportare fiscală: registru RON de lucru persistent, modele OMFP, controale aritmetice TVA/salarizare, candidați XML D100/D300, transformare PDF ANAF dezactivată real și dosar de semnare/depunere/recipise consemnate manual. Exclusiv fictiv; nu contabilitate statutară, validare legală sau depunere. [Acoperire și praguri de acceptare](docs/STATUTORY_STUDIO.md).
