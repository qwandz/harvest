# Activitatea mea · istoric personal

Pe Acasă, imediat după **Activitate nouă de la clienți**, apare un rezumat
al propriilor operațiuni de azi. Deschide „Tot istoricul” sau **Lucru și
termene → Ce fac azi? → Activitatea mea** pentru o zi anterioară.

- Filtrare pe zi calendaristică în fusul orar Europe/Bucharest, inclusiv
  zilele de 23/25 ore la schimbarea orei. Ora fiecărui eveniment este afișată
  la secundă, împreună cu offsetul UTC. Gruparea este pe firma exactă.
- Surse: jurnalul `audit` existent, filtrat după cabinet și utilizatorul
  autentificat; referințele sunt legate prin tipul explicit al operațiunii
  numai de rândurile actuale din aceeași firmă/cabinet. Documente
  aprobate/actualizate/respinse/încărcate; mesaje trimise; sarcini create,
  marcate finalizate/redeschise/neaplicabile și termene modificate; plus
  tipuri acoperite de fișe de declarații, exporturi, rapoarte, obligații,
  extrase, firme, profil și invitații.
- Acțiunile cu stare sunt etichetate din evenimentul înregistrat, nu din
  starea curentă a documentului/sarcinii. Totalurile sunt numere de
  **evenimente**, nu de obiecte unice sau ore de lucru. Linkurile deschid
  documentul, mesajul exact (chiar dacă nu mai este între ultimele 50),
  sarcina, fișa sau altă sursă autorizată, în starea actuală. Istoricul
  nu marchează conversațiile citite, nu modifică sursele și nu trimite
  mesaje.
- Endpoint proprietar contabil `GET /api/accountant/activity?day=AAAA-LL-ZZ`;
  50 evenimente/pagină, cursor criptat legat de sesiune, cabinet, actor, zi
  și fotografia rowid, expirare 15 minute. Accesul altui contabil,
  colaborator sau client nu returnează activitatea titularului. Datele
  sursă sunt consultați prin aceleași permisiuni existente.
- Nu returnează câmpurile brute audit.target/audit.detail, CUI, note,
  conținut mesaj, text OCR, valori, chei sau metadate de securitate.
  Titlurile curente ale surselor sunt limitate ca lungime și afișate numai
  ca text. Intrările fără firmă verificabilă, sursă eliminată sau tip
  acoperit nu se reconstruiesc; se afișează numărul lor și legătura către
  jurnalul cabinetului. Nu este o evidență exhaustivă a muncii efective
  ori a accesărilor care nu au fost auditate.

Testare cu date sintetice interne: Worker + DB local pentru acțiuni
reale, izolare actor/cabinet/portal/colaborator, ținte străine, ore de
vară/iarnă, paginare și mesaje istorice; Chromium cu Worker, D1 și R2
local la 390 și 1440 px, selectarea zilei, poziționarea pe Acasă și
deschiderea sursei exacte document/sarcină/mesaj. Nu au fost accesate
documente, conversații sau firme reale.
