# REGES-ONLINE – verificare prudentă a metadatelor (fără conector activ)

**Stadiu:** fundament local, izolat, testat numai cu UUID-uri fictive. Nicio rută din aplicație, nicio conectare la REGES (nici DEV, nici producție), niciun token, niciun fișier personal și nicio depunere. Nu poate indica „Conectat” și nu dovedește depunere sau conformitate.

## Documentație oficială verificată la 28 decembrie 2026

* [ITM Satu Mare - REGES Online](https://itmsatumare.ro/ro/activitatea-itm/registrul-salariatilor/reges-online/) publică linkul către [repository-ul de integrare](https://github.com/reges-ro/integrare), precum și adresele de producție și test.
* Revizia consultată: [8b8021b9806a00f4760fc257aceae7617ec1dfe4](https://github.com/reges-ro/integrare/commit/8b8021b9806a00f4760fc257aceae7617ec1dfe4).
  * [README, secțiunile 2, 6 și 7](https://github.com/reges-ro/integrare/blob/8b8021b9806a00f4760fc257aceae7617ec1dfe4/README.md).
  * [Schema REGES XSD](https://github.com/reges-ro/integrare/blob/8b8021b9806a00f4760fc257aceae7617ec1dfe4/Schema%20reges.xsd), blob 809cd4b890a0958426a0fee83d64b9a9becfa6f4: GUID, Header.AuthorId, MessageResponse, MessageResult, Result, Referinta, ExportDate.
  * [Colecție Postman](https://github.com/reges-ro/integrare/blob/8b8021b9806a00f4760fc257aceae7617ec1dfe4/Events.postman_collection.json), blob 4afb75f545f5fb36ff47e8f803cb193eede6ba1d. Nu am copiat sau folosit valorile de autentificare din demonstrații.
* [Swagger v1 DEV](https://api.dev.inspectiamuncii.org/swagger/v1/swagger.json) descrie GET /api/Profile, dar răspunsul 200 nu are schema sau exemplul structurii returnate. Swagger de producție nu a fost accesibil ca documentație publică în verificarea efectuată.
* [Acces angajator](https://reges.inspectiamuncii.ro/ajutor/cum-accesez-angajator/) și [Setări / Angajator / Utile](https://reges.inspectiamuncii.ro/ajutor/ghid-utilizare-aplicatie-angajator/setari-angajator/setari-angajator-utile/). Acestea sunt ghidurile operaționale actuale, nu pașii vechi pentru DEV.

## Ce trebuie să facă contabilul

1. Accesează [REGES-ONLINE oficial](https://reges.inspectiamuncii.ro/), registrul pentru angajatori, cu RoEID sau semnătură digitală confirmată la ANAF.
2. Verifică registrul firmei pentru care este autorizat; dacă accesul lipsește, solicită-l în secțiunea Registre / Cerere acces, numai cu calitatea și mandatul reale. Reprezentantul firmei poate acorda delegarea conform procedurii portalului.
3. Selectează strict angajatorul autorizat. În Setări / Angajator / Utile, sunt afișate ID utilizator și ID angajator; în Acces sistem extern există comanda pentru credențiale. **Nu genera și nu transmite aceste credențiale către Harvest înainte de verificarea conectorului și autorizarea explicită.** Nicio parolă, PIN, cheie privată, token ori secret în chat/e-mail.
4. Alternativa actuală: în același meniu, Export entitate din baza de date, alege formatul JSON și exportul de contracte sau salariați necesar. Păstrează fișierul în mediul tău autorizat. Nu este încă un import acceptat de Harvest: nu încărca CNP-uri, salarii, adrese sau fișiere reale în pilot. Un exemplu sintetic, redactat la sursă, trebuie obținut separat.
5. Când se schimbă mandatul, verifică accesul și delegarea în portal; oprește/revocă local integrarea și credențialele externe prin mecanismul furnizorului confirmat. Nu presupunem existența sau efectul unei anumite comenzi API de revocare.

## Granița DEV / producție

Documentația indică API de producție pe hostul api.inspectiamuncii.ro, un token asociat unui angajator/CUI, și un mediu de test separat pe api.dev.inspectiamuncii.org, cu portal reges.dev.inspectiamuncii.org. Exemplul din Postman autentifică prin hostul SSO **DEV**, folosind grant password și parametrii pentru client/utilizator. Acest exemplu nu confirmă URL-ul/tokenul/secretul/fluxul de producție și nu trebuie extrapolat sau reutilizat; nu implementăm autentificarea și nu stocăm credențiale.

| Funcție documentată | Ce demonstrează / de ce nu este activată |
| --- | --- |
| GET /api/Profile | Lectură profil angajator. Schema XSD face trimitere la câmpul referintaAngajator din profil (sau authorId din token) pentru identificatorul angajatorului; nici XSD, nici Postman, nici Swagger DEV nu stabilesc forma completă a corpului JSON Profile, tipul/locul exact al CUI-ului sau dovada dreptului. Nu ghicim proprietăți JSON ori structuri alternative. |
| ReadMessage / ReadBatch (POST) | Citire poziție curentă a cozii fără avans explicit; pot expune mesaje ale altor aplicații sau date cu caracter personal. Nicio citire de coadă. |
| PollMessage / PollBatch (POST) | Pot consuma răspunsuri și avansa poziția; nu sunt endpoint-uri de verificare read-only. |
| CommitRead / CommitReadBatch (POST) | Avansează poziția unui consumator; pentru un batch se confirmă exact numărul primit, nu numărul solicitat; niciun ACK automat. |
| consumerId | Consumator separat poate reda coada de la început; este necesară asociere exactă cu mesajele emise de aplicație, nu o autorizare suplimentară asupra conținutului. |
| Salariat / Contract / detașare / mutare | Mutații de registru, nu sunt activate și nu sunt simulate cu date de persoane. |
| ExportDate (XSD) | Definește o comandă și formate JSON/XML/EXCELOPENXML, nu structura fișierului exportat în portal. Nu există dovada unui contract complet de răspuns sau că exportul prin API ar fi o lectură fără mutații. Nu apelăm exportul sau coada și nu inventăm import. |

## Urme publice privind înrolarea integratorului (nu procedură finală)

În repository, [subiectul #382](https://github.com/reges-ro/integrare/issues/382) descrie o procedură de notificare a dezvoltatorilor în vederea obținerii Client ID/Secret de producție, dar o numește explicit proiect pentru feedback; anexa sa nu a putut fi consultată în verificarea noastră. [#780](https://github.com/reges-ro/integrare/issues/780) relatează acces funcțional în DEV, dar autentificare de producție respinsă; subiectul a fost închis automat, fără răspuns oficial confirmat. [#778](https://github.com/reges-ro/integrare/issues/778) relatează erori la operații de export în DEV, iar un participant menționează certificarea integratorului. Acestea sunt relatări ale participanților, nu documentație normativă și nici dovadă asupra funcționării actuale.

Responsabilul tehnic Harvest, nu contabilul, trebuie să confirme procedura actuală de notificare/certificare, planul de testare acceptat și credențialele de producție prin [suportul oficial REGES](https://reges.inspectiamuncii.ro/suport-tehnic/), cu aprobarea titularului înaintea oricărui contact sau înrolare. Nu recomandăm copierea URL-urilor, credentialelor sau linkurilor de documente neconfirmate din comentarii. Nu am contactat autoritatea.

## Ce implementează acest PR

Modulul pur src/reges-evidence.js clasifică **doar metadate normalizate anterior și fictive în teste**, pe baza XSD public. Nu parsează răspunsuri JSON/XML reale, nu extrage date din JWT și nu este apelat din aplicație.

* Tipul GUID admite forma canonică și forma în acolade; GUID nul nu poate reprezenta identitatea angajatorului/mesajului.
* Comparația referinței angajatorului (scop local) nu înseamnă CUI sau mandat verificat.
* MessageResponse cu ResponseId nenul semnalează numai intrarea în coadă; valoarea nulă este documentată ca respingere a structurii în batch. Niciuna nu semnifică depunere validă.
* Pentru o singură dovadă MessageResult deja asociată, distinge perechile XSD SUCCES/SUCCES, SUCCES/WARNING, FAIL/ERROR. Un rezultat cu RelatedResultsExpected=true rămâne intermediar. Codurile, tipurile sau relațiile necunoscute nu sunt acceptate.
* Cerem o potrivire explicită de angajator, mesaj și, conservator, recipisă. Dacă în producție corelarea identificatorilor de răspuns este diferită, regula trebuie înlocuită în urma unei validări independente, nu relaxată pe ghicite.
* Verificările nu returnează identificatori sau corpul răspunsului, nu interpretează Description/Ref/SecRef, nu persistă nimic și nu pot porni retransmiterea. Nici măcar un rezultat final raportat nu este concluzie asupra întregului istoric sau probă legală de depunere.

## Ce lipsește înainte de orice conectare

1. Contract oficial confirmat pentru credentialele și autentificarea de producție (issuer/audience, autorizare, expirare, revocare, scopuri).
2. Confirmarea pe fixture sintetic autorizat a structurii exacte Profile și a corespondenței dintre ID-ul angajatorului, CUI-ul ales și mandatul utilizatorului. Un HTTP 200 singur nu dovedește accesul la firma cerută.
3. Contract documentat pentru formatul exporturilor de portal/API, exemplu sintetic cu angajatorul identificabil și reguli de minimizare; fără fișiere reale până la validări separate.
4. Model explicit de autorizare și izolarea pe cabinet și firmă, criptarea/rotația/revocarea oricăror credențiale, limite de volum și retenție, revizuire GDPR și teste negative. Pentru cozi, verificați separat identificatorii de consumator, filtrarea mesajelor aplicației, controlul de ACK și idempotency înainte de orice funcție mutabilă.
5. Acordul titularului și validare în mediu de test pe date fictive; activare în producție doar separat, cu drepturi confirmate și fără depunere automată.

Acest PR nu modifică aplicația, catalogul sau migrațiile și nu trebuie prezentat ca o integrare funcțională.
