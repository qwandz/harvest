# Ce primește cabinetul după înscriere

| Situație | Ce se schimbă | Ce verifică administratorul |
| --- | --- | --- |
| Înscriere publică, inclusiv de pe un plan plătit | Se creează un cabinet pilot cu acces gratuit. Alegerea comercială se păstrează separat. | Folosește numai date fictive sau anonimizate. Nu introduce certificate, chei sau documente reale. |
| Pilot existent | Poate schimba opțiunea de interes. Limitele rămân cele ale pilotului. | 10 firme, 100 documente, 75 MB de stocare rezervată, 20 de extrase și 20 de exporturi. Verifică limitele înaintea unui import. |
| Cabinet privat existent | Își păstrează accesul. Cererea de interes pentru pilot este respinsă. | Verifică rolul, firma, mandatul, configurarea serviciului și ultima probă reușită. Un cabinet privat nu are automat acces la ANAF. |
| Start, Cabinet sau Pro | Pachete comerciale planificate. Selectarea lor nu emite factură, nu rezervă reducerea și nu activează plata. | Confirmă separat, înaintea lansării, mecanismul de activare și numărătoarea beneficiarilor. |

## Oferta de lansare

Perioada configurată este 29 decembrie 2026 – 31 ianuarie 2027 inclusiv, ora României. Reducerea de 90% timp de trei luni se aplică primelor zece cabinete plătitoare în total, indiferent de planul plătit. Din luna a patra se aplică prețul standard. Funcția de eligibilitate evaluează poziția plătitorului primită ca argument. Nu există o rezervare la înscriere.

## Verificări înainte de date reale

1. Verifică mediul instalat și migrațiile, apoi aplică lista din [PILOT_READINESS.md](../PILOT_READINESS.md).
2. Repetă izolarea pe două cabinete sintetice. Confirmă că modificarea interesului comercial nu schimbă accesul sau limitele.
3. Testează restaurarea originalelor împreună cu baza de date. Documentează ce s-a verificat și cine aprobă prelucrarea reală.
4. Confirmă separat fiecare furnizor și firmă. Nu trata o bifă în catalog, un preț sau un test automat ca autorizare de transmitere.

Dovezi în cod și teste — src/plans.js, src/worker.js, test/launch-pricing.test.js, test/client-import.test.js și test/pilot-cabinet-acceptance.test.js.
