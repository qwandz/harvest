# Conexiuni și verificări

## ANAF – registru public
- `POST https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva`, cu CUI și data interogării; nu cere certificat. Testul din Conexiuni folosește firma selectată, respectă limita de interogare și păstrează doar rezultatul verificării.
- [Documentație oficială](https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/servicii_sincron.html).

## RO e-Factura – OAuth și acces pe CUI
- Ghid pentru cabinet și contabil, inclusiv autorizarea de pe alt calculator: [docs/ANAF-CONECTARE.md](docs/ANAF-CONECTARE.md).
- [Înregistrare aplicație](https://spv.anaf.ro/public/inregistrare_v2?language=ro&pasActivId=PAS2_DEV) și [autentificare](https://spv.anaf.ro/public/autentificare_v2?language=ro), apoi [ghid oficial OAuth](https://static.anaf.ro/static/10/Anaf/Informatii_R/API/Oauth_procedura_inregistrare_aplicatii_portal_ANAF.pdf).
- Din Conexiuni, copiază callback-ul aplicației, generează Client ID / Client Secret la ANAF, introdu-le în Harvest. Cheile sunt criptate cu AES-GCM pe server; nu se întorc în API sau în jurnal.
- Autorizează certificatul calificat la `logincert.anaf.ro`, cu drepturi SPV pentru firma reprezentată. Callback-ul validează starea temporară de unică folosință și versiunea configurației.
- Tokenurile se obțin prin `POST /anaf-oauth2/v1/token` cu Basic Auth și authorization code, respectiv refresh token.
- Testul din Conexiuni apelează serviciul oficial `GET https://api.anaf.ro/TestOauth/jaxrs/hello` și lista e-Factura pentru CUI-ul selectat. Răspunsul Hello poate reflecta antete secrete, astfel încât nu este jurnalizat, salvat sau returnat în browser. O listă fără mesaje poate fi validă; refuzul accesului nu este tratat ca listă goală.
- Importul citește `GET /prod/FCTEL/rest/listaMesajeFactura` și `GET /prod/FCTEL/rest/descarcare`. Validează arhiva și părțile facturii. Niciun upload sau depunere fiscală nu se face către ANAF.
- [Specificații e-Factura](https://mfinante.gov.ro/web/efactura/informatii-tehnice).

## SAGA WEB
- [Documentație oficială](https://web.sagasoft.ro/DocumentatieAPI). Din contul de administrator, Utilizatori → Integrare API → Generează cheie de acces. Salvează cheia doar în Conexiuni.
- Testul citește un sold existent, `GET /api/v20260225/Situatii/GetSoldCont`, pentru firma, contul, data și tipul selectate. Valoarea nu este salvată sau afișată. Se păstrează rezultatul verificării, iar cheia rotită din `X-Saga-Refresh-Token` este criptată imediat. Testul și trimiterea loturilor sunt serializate pentru a evita folosirea unei chei vechi.
- `POST /api/v20260225/Import` este disponibil doar pentru exporturi confirmate explicit și folosește `importAutomat=false`; contabilul validează manual lotul în SAGA în ziua încărcării. Nu se probează printr-un import real.
- SAGA Desktop: export XML și import manual fără cheie web.

## Ce nu este conectat
SPV general (recipise, fișă fiscală, documente) are servicii separate cu certificat calificat; nu se promite acces prin tokenul e-Factura. RO e-TVA și e-Transport necesită integrare și autorizare distinctă. Harvest nu solicită PIN/fișierul cheii private a certificatului.

## Verificare
`npm test`: contracte și scenarii simulate pentru autorizare, revocare locală, separare între cabinete, acces pe CUI și rotația tokenurilor. `node scripts/probe-integrations.mjs <URL Harvest>`: verificare HTTP fără credențiale; un răspuns 401/403 confirmă doar o barieră de autentificare, nu accesul contului. Testul real pe fiecare firmă se face după autorizarea contabilului în Conexiuni. Nu se efectuează importuri de probă cu date reale.

### Referință valutară BNR
Panoul contabilului afișează EUR, USD și GBP față de RON, cu **data exactă a publicării** din fișierul oficial zilnic al BNR, `https://curs.bnr.ro/nbrfxrates.xml` (subdomeniul indicat de BNR în informarea din 6 august 2026). Cache comun fără date de cabinet, actualizat la cerere cel mult o dată la 30 de minute; la eroare se păstrează ultima publicație identificată sau se afișează indisponibilitatea. Nu se fac conversii contabile, nu se modifică documentele și nu sunt necesare credențiale terțe.
