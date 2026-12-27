# Harvest Conta · lansare publică pilot

Pagina de prezentare în română este disponibilă la rădăcină pentru vizitatorii neautentificați (și la `/#prezentare` pentru conturile existente). `/#autentificare`, `/#inscriere` și linkurile de invitație sunt distincte.

## Prețuri propuse (fără încasări)
- Start: **50 lei/lună** pentru până la 10 firme.
- Cabinet: **129 lei/lună** pentru până la 35 firme.
- În pilot: gratuit fără card, spațiu separat pentru fiecare cabinet, 10 clienți fictivi, 100 documente / 75 MB în total, 20 extrase, 20 exporturi, acces la vizualizare după atingerea limitei. Capacitate inițială: 20 de cabinete pilot. Limitele sunt aplicate pe server, nu doar în UI; nu se creează resurse Cloudflare pentru fiecare cont.

Tarifele sunt propuneri, nu abonamente active. Nu am implementat plăți, facturare sau conversie automată din pilot. Verificăm costurile, condițiile comerciale și TVA înainte de activare. Referință de piață: [SmartBill Conta](https://www.smartbill.ro/preturi/contabilitate); Harvest este un portal complementar pentru documente, nu software contabil complet.

## Separarea cabinetelor
Migrarea 0008 păstrează accesul cabinetelor existente (`private`). Înregistrarea publică creează un ID de cabinet și un utilizator contabil noi, în tranzacție; nu reutilizează cabinetul inițial și nu solicită un email neverificat. Clienții pilot primesc invitații de test cu identificatori interni, fără trimitere de email. Numele de utilizator este unic. Accesul la liste și documente rămâne filtrat pe workspace și client; logarea într-un cont nu autorizează accesul la altul.

Conexiunile externe ANAF/SAGA și cheile reale sunt refuzate la server pentru cabinetele pilot. Configurația OAuth globală istorică rămâne numai pentru cabinetul privat inițial. În pilot se folosesc exclusiv date fictive sau anonimizate; formularul precizează lipsa recuperării automate a parolei. Înregistrările au limită pe IP/zi și limită globală, iar stocarea, exporturile, extrasele și scrierile sunt limitate pe cabinet. Niciun abonament plătit nu este activat.

## Înainte de lansarea comercială
Verificare de securitate și izolare independentă, recuperare cont verificată (MFA TOTP opțional și coduri de recuperare sunt implementate, dar recuperarea identității contului rămâne blocantă), verificarea emailului, proces de activare/administrare a cabinetelor, termeni și informare GDPR (inclusiv operator, contracte, retenție, ștergere și drepturi), măsurarea consumului și limitele planurilor comerciale, validarea fluxurilor ANAF/SAGA cu accesul legal al fiecărei firme, proces de facturare și plată. Nu încărcăm date fiscale reale în pilotul public. Cabinetul inițial nu este modificat de aceste limite.

## Audit și repetiție de restaurare
Vezi [Checklist de pregătire pilot](PILOT_READINESS.md). Limitele sunt cumulative; nu sunt planuri comerciale cu facturare lunară. Exercițiul de restaurare este exclusiv sintetic/local. Nu este autorizată folosirea datelor reale doar pentru că testele automate trec.
