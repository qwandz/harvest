# Integritatea referințelor și pregătirea restaurării

## Ce face Harvest
Titularul selectează explicit o firmă. Inventarul de metadate D1 include trei familii distincte: originale (inclusiv respinse), exporturi și rapoarte portal (inclusiv revocate, ale căror bytes rămân în R2). Verifică forma referințelor în raport cu cheile canonice și prezența/forma metadatelor SHA-256 și dimensiune. Exporturile istorice NU au hash ori dimensiune așteptată în D1; documentele originale au hash, dar nu dimensiune așteptată; rapoartele au ambele. ETag nu înlocuiește SHA-256.

Rezultatul nu conține chei de obiect, nume fișiere sau amprente brute, nu citește R2, nu confirmă existența, integritatea bytes-ilor ori o copie de siguranță. Numărul total pe familie este exact la cerere; paginile de maximum 100 folosesc cursor și o fotografie SQL per cerere, nu un instantaneu imuabil comun între pagini. Datele de pagină se pot schimba la operațiuni concurente; indicatorii de stare sunt pentru pagina afișată. Nicio modificare sau acțiune externă.

Cheile canonice se verifică înainte de citirea originalelor, exporturilor și rapoartelor și înainte de transmiterea deja existentă, explicit autorizată, către SAGA. Cheie incorectă ori lipsă: refuz cu eroare fixă, fără citirea unei alte referințe sau trimiterea la un furnizor. Asocierea client/cabinet este verificată prin join exact. Gardurile existente pentru colaborator, arhivă lunară și sursa D406 se păstrează.

## Repetiție locală (nu copie de siguranță în producție)
Testul nativ `test/recovery-manifest-three-family.test.js` verifică trei familii, inclusiv rapoarte revocate și două spații sintetice. Creează numai directoare temporare Miniflare D1/R2, închide scrierile înainte de copiere, construiește manifest SHA-256/dimensiune al bytes-ilor și stării persistate, restaurează în alt director, verifică schema/FK, acces și izolarea, absențe, fișiere orfane și modificări. Nu utilizează Cloudflare real, date reale, secrete sau backupul cabinetului. Restaurația de test revocă sesiuni și nu atinge copia salvată. Fără instrument de export/restore online sau garanție de recuperare.

## Surse și limite operaționale
- [Cloudflare D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/): restaurare D1, nu copie R2; retenția depinde de plan (verificați curent). Nu rulați restore peste date live fără procedură și autorizare.
- [D1 import/export](https://developers.cloudflare.com/d1/best-practices/import-export-data/): limite pentru tabele virtuale; Harvest include FTS5, deci export SQL generic nu este dovadă de restaurare.
- [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) și [prețuri](https://developers.cloudflare.com/r2/pricing/): list/head/get au operații contorizate; inventarul nou nu listează și nu citește obiecte. Nicio activare a unui plan plătit, dar folosirea serviciilor depinde de cote.
- [Restic](https://github.com/restic/restic) BSD-2-Clause — concepte de manifest/check/restore izolat; [Paperless-ngx](https://github.com/paperless-ngx/paperless-ngx/blob/dev/docs/administration.md) GPLv3 — concepte restore și credențiale separate. Nicio dependență sau cod preluat.

Înainte de utilizare cu date reale: plan de backup/restore D1+R2, verificare efectivă a bytes-ilor și retenției, copie autorizată independentă, test de restaurare completă, rotația secretelor și revocarea sesiunilor, GDPR și proceduri incidente. Acestea nu sunt înlocuite de un inventar de metadate.

## A doua copie a originalelor
- Bucket privat `harvest-documents-copy`, jurisdicție UE, creat la publicare. Aceleași controale ca la bucketul principal; publicarea se oprește dacă are acces public.
- Un act încărcat se copiază imediat. Rularea la 15 minute (la 5 minute noaptea) reia ce a rămas și copiază importurile ANAF, 15 fișiere pe rulare. Intră documentele, arhiva, exporturile și rapoartele. Carantina de email nu se copiază.
- Suma de control MD5 a originalului este verificată de stocare la scriere. La recuperare se compară SHA-256 cu amprenta de la primire.
- O copie veche de 7 zile este reverificată. Ștergerea definitivă cerută de cabinet elimină și copia. O copie al cărei document a dispărut din bază se păstrează 30 de zile.

## Ce faci dacă lipsesc originale
1. Protecția datelor → alege firma → „Verifică originalele”.
2. La fiecare incident apasă „Recuperează din copie”. Se acceptă numai fișierul identic cu cel primit.
3. Dacă și copia lipsește, încarcă fișierul original al firmei.

## Ce faci dacă baza de date este afectată
1. Oprește lucrul în Harvest și notează ora la care datele erau corecte.
2. Administratorul contului Cloudflare verifică punctul disponibil: `npx wrangler d1 time-travel info harvest-db --timestamp=<ora>`.
3. Restaurarea suprascrie baza curentă: `npx wrangler d1 time-travel restore harvest-db --timestamp=<ora>`. Păstrează semnul de carte afișat, pentru revenire.
4. Verifică numărul firmelor și al documentelor, apoi rulează „Verifică originalele” la fiecare firmă. Copiile actelor primite după ora aleasă rămân 30 de zile în al doilea bucket.

## Limite
Ambele copii sunt în același cont Cloudflare: pierderea contului le afectează pe amândouă. Baza de date nu are copie în afara Time Travel. Procedura nu a fost rulată pe producție.

## Repetiție pe Cloudflare real
GitHub → Actions → „Repetiție de restaurare” → Run workflow, cu confirmare. Creează o bază și două spații `harvest-rehearsal-…`, numai pentru acea rulare, cu două firme sintetice. Șterge toate originalele, strică baza, revine cu Time Travel, reface originalele din copie și compară conținutul fiecărui tabel, octeții și drepturile. La final șterge numai resursele create de rulare; dacă rămâne ceva, afișează numele. Nu citește și nu folosește baza sau fișierele de producție.
