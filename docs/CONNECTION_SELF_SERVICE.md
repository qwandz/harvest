# Conexiuni · ghiduri individuale

Conexiuni → Adaugă o conexiune: catalog cu categorii, căutare, 45 servicii
distincte, metodă de acces și pași specifici. Pagina principală păstrează
numai accesul salvat și îndemnul ANAF dacă lipsește. Ghidurile se deschid
individual, au linkuri oficiale și se pot descărca integral fără date despre
cabinet. FGO, Oblio, SmartBill Facturare au formular direct pentru firma aleasă:
cheie criptată → verificare → previzualizare, revocare locală. Cheia stocată
nu înseamnă acces verificat. SmartBill Conta nu folosește tokenul Facturare.

Surse reverificate la 29.12.2026:
- FGO v2 [primii pași](https://api.fgo.ro/docs/ghiduri/inceput-rapid):
  eCommerce → API → Chei API; selectează firma, drepturile și abonamentul.
- Oblio [autorizare](https://www.oblio.eu/api/): email și secret din Setări →
  Date Cont; verificarea confirmă CUI exact și nomenclatorul.
- SmartBill [integrare](https://ajutor.smartbill.ro/article/196-integrare-api),
  [V3](https://api.smartbill.ro/), [Conta](https://ajutorconta.smartbill.ro/article/1276-integrare-api-smartbill-conta):
  Contul meu → Integrări → API; documentație v3 separat de Conta.
- Microsoft [înrolare Entra](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app),
  [permisiuni Graph](https://learn.microsoft.com/en-us/graph/permissions-reference).
  URI-ul de redirecționare exact se afișează în ghidul Harvest. Configurație
  single-tenant server-side, nu formular de secrete Microsoft pentru contabil.
- Celelalte servicii folosesc sursele oficiale individuale din
  connection-service-catalog.js și connection-setup-guide.js; revizuirea
  instituțională anterioară rămâne în CONNECTION_STUDIO.md.

Pentru portalurile fără API public verificat sau serviciile cu acces real
neactivat, ghidul explică ruta oficială și importul/fișierul aplicabil. Nu
colectăm parole sau chei nefolosibile, nu marcăm acces fără verificare, nu
depunem automat. Nu se ascund limitele și nu se prezintă exemple fictive
în fluxul privat de conectare. Testele sunt interne, cu conturi sintetice,
furnizori simulați în test și nicio cheie reală sau cerere live.
