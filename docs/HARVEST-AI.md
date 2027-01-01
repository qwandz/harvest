# Harvest AI

O pagină proprie în meniul principal, pentru contabil și pentru client. Colaboratorii nu au acces.

## Cum răspunde

1. Caută întâi un răspuns aprobat de cabinet.
2. Caută în textele oficiale publicate de ANAF: Codul fiscal cu norme și Codul de procedură fiscală, plus legile noi din `src/law-watch.js`.
3. Citește starea lucrărilor, numai pentru firmele la care contul are drept.
4. Modelul de limbaj formulează răspunsul și indică sursa. Dacă scrie o cifră care nu există în surse, răspunsul lui este înlocuit cu textul sursei.

Când modelul este oprit, indisponibil sau limita zilei s-a atins, utilizatorul primește direct textul de lege și datele din Harvest.

## Cum învață

Clientul poate trimite o întrebare contabilului. Contabilul răspunde o dată: clientul primește mesajul, iar răspunsul se folosește la întrebările asemănătoare. Contabilul poate corecta orice răspuns. Fiecare răspuns se reverifică după șase luni; după termen nu se mai folosește.

Modelul nu este antrenat cu date din Harvest. Răspunsurile unui cabinet nu ajung la alt cabinet.

## Finanțări

Contabilul poate întreba ce finanțare se potrivește unei firme. Harvest AI răspunde din aceeași listă ca pagina „Finanțări” și scrie, secțiune cu secțiune, planul de afaceri sau nota din dosar. Primește numai condițiile programului, datele firmei fără nume și CUI și răspunsurile contabilului. Ce lipsește apare „[de completat: …]”. O secțiune cu o cifră nedată este înlocuită cu răspunsurile contabilului.

## Date și cost

- Pleacă la Cloudflare Workers AI: întrebarea, textele de lege și starea lucrărilor, fără numele și CUI-ul firmelor din portofoliu, CNP, IBAN, email sau telefon. Un nume de persoană scris în întrebare nu poate fi recunoscut automat. Procesarea poate avea loc în afara UE. Titularul poate opri trimiterea.
- Conversația nu se păstrează pe server.
- Cloudflare oferă gratuit 10.000 de neuroni pe zi. Harvest se oprește la 8.000 în total și 4.000 pe cabinet, adică aproximativ 180 de răspunsuri pe zi în total.

## Actualizarea legilor

La o ediție nouă a codurilor: descarcă cele două fișiere ANAF, rulează `node scripts/law-index.mjs <folder>`, apoi `node --test test/law-library.test.js`. După publicare, textele noi înlocuiesc pe cele vechi numai când sunt complete.

Verificarea modelului real: acțiunea manuală `assistant-eval.yml`.

Nu acoperă încă: Codul muncii, Legea contabilității, reglementările contabile și ordinele ANAF.
