# Conectarea cabinetului înainte de alegerea firmei

29.12.2026 · Interfață autonomă pentru ANAF e-Factura și SAGA WEB/Desktop. Contabilul nu creează un profil OAuth sau o cheie WEB pentru fiecare firmă. Autorizația/cheia este a cabinetului, iar verificarea se face separat pentru fiecare CUI cu mandat/drept. Acoperirea nu este dovedită prin simpla salvare a cheii.

## ANAF
- Administratorul înregistrează o aplicație E-Factura prin [portalul oficial](https://spv.anaf.ro/public/inregistrare_v2?language=ro&pasActivId=PAS2_DEV) / [autentificare](https://spv.anaf.ro/public/autentificare_v2?language=ro) și copiază exact Callback URL din Harvest. [Ghid OAuth](https://static.anaf.ro/static/10/Anaf/Informatii_R/API/Oauth_procedura_inregistrare_aplicatii_portal_ANAF.pdf), pp. 16–24. Client ID/Secret se introduc în câmpurile inline, fără firmă. Dacă profilul este configurat de administratorul Harvest, contabilul poate porni direct autorizarea fără să vadă secretul.
- Autorizarea se face în portal cu certificatul calificat înrolat; revenire în Harvest. Destinația URL este validată strict pe endpoint-ul ANAF și callback-ul exact. Se verifică starea reală a profilului local după fiecare operațiune.
- O firmă se selectează numai pentru testul explicit de citire al listei e-Factura. Nu se importă și nu se depun facturi. Accesul saved nu dovedește mandat pentru orice CUI și poate expira. Portofoliul afișează ultimul test pe fiecare firmă.

## SAGA
- [SAGA WEB API](https://web.sagasoft.ro/DocumentatieAPI): Admin → Utilizatori → Integrare API → Generează cheie de acces. O cheie se salvează la cabinet, endpoint-ul selectează firma cu X-Saga-Cod-Fiscal; rotația cheii rămâne gestionată de backend.
- Alegi ulterior firma, contul existent, data și tipul soldului, confirmi testul read-only. Nu se salvează suma. Dacă folosești Desktop (C/PS) se explică separat schimbul XML, fără solicitare de cheie și fără modificarea directă a bazei.
- Profilurile și cheile rămân criptate, nu se afișează după salvare, nu se folosesc credențiale în URL-uri/localStorage și nu se cere PIN-ul certificatului. Înlocuirea/ștergerea necesită confirmare explicită și elimină verificările/autorizarea locală conform backend-ului. Pilotul rămâne blocat pentru chei și operațiuni reale, inclusiv apel direct API.

Testare: UI accesibilă pe mobil/desktop; verificări de flux local sintetic, fără autorizare sau trafic real la ANAF/SAGA. Restul serviciilor și instituțiilor se păstrează în secțiunea expandabilă; RO e-Transport are profil separat și porți de activare, REGES/SPV nu solicită secrete nevalidate.

Actualizare UX: Conexiuni este acces direct în navigarea principală (și pe mobil), deschide un tablou cu conexiuni salvate, nu o grilă cu servicii neconectate. ANAF neautorizat are singura recomandare prominentă; celelalte servicii apar în „Adaugă conexiune”. Raportarea fiscală rămâne un buton separat. Metadatele conexiunilor existente pentru conectori și puntea Sorted/e-Transport se citesc din D1 doar în cabinetul autorizat; Microsoft folosește starea locală a sesiunii Graph. Nu există apeluri automate la furnizori pentru acest tablou.

Actualizare 19:00: „Raportare fiscală” afișează dosarul operațional al firmei și luna de lucru, pe baza fișelor și originalelor efectiv salvate; nu injectează exemple fictive. Fluxul conduce către preluarea autorizată e-Factura, export SAGA, dosarul fiscal, declarațiile și recipisele consemnate. Generatoarele candidate/salarizarea/registrul nativ neverificate rămân izolate de utilizarea operațională; nu folosim eticheta de conformitate și nu relaxăm restricțiile conturilor pilot. Baza de date reală, transmiterea și disponibilitatea calculului statutar necesită condițiile de securitate și validare profesională documentate în STATUTORY_STUDIO.md.
