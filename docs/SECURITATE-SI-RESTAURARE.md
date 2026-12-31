# Securitate, date personale și restaurare

## Roluri
Titular (vede tot cabinetul), coleg (numai firmele atribuite, citire), client (numai firma lui). Nu există un rol separat de manager: responsabilitatea de manager aparține titularului. `test/rights-matrix.test.js` verifică toate rutele API pentru fiecare rol și pentru alt cabinet.

## Telefon pierdut
1. Persoana intră cu un cod de recuperare și își generează altele din Securitatea contului.
2. Fără coduri: titularul verifică identitatea persoanei prin alt canal, apoi folosește **Originale și date personale → Telefon pierdut**. Se cere parola titularului; toate sesiunile persoanei se închid. Nu se trimit parole prin email.
3. Titularul care pierde și telefonul, și codurile nu are resetare automată. Păstrează codurile separat de telefon.

## Plecarea unui angajat
Echipă → dezactivează contul. Sesiunile existente și autentificarea sunt respinse imediat. Istoricul rămâne pe numele contului.

## Schimbarea cheii de criptare
`TOKEN_ENCRYPTION_KEY` criptează autorizările ANAF, cheile conectorilor, 2FA și fișele confidențiale.
1. Salvează vechea valoare ca secret `TOKEN_ENCRYPTION_KEY_PREVIOUS`, apoi pune cheia nouă în `TOKEN_ENCRYPTION_KEY`.
2. Valorile vechi se citesc cu cheia anterioară; orice salvare folosește cheia nouă.
3. Șterge cheia anterioară numai după ce autorizările și 2FA au fost reînnoite. Valorile nerescrise devin ilizibile. Nu există încă o rescriere automată în masă.

## Inventarul datelor personale
| Categorie | Unde | Scop | Cine vede |
|---|---|---|---|
| Nume, email, utilizator | D1 `users` | acces | persoana, titularul |
| Facturi, bonuri, extrase | R2, D1 `documents` | evidență contabilă | titularul, coleg atribuit, clientul firmei |
| CNP, IBAN, telefon, note | D1 `client_confidential`, criptat | lucru intern | titularul, cu jurnal la fiecare afișare |
| Mesaje și solicitări | D1 | colaborare | titularul, clientul firmei |
| Jurnal de acțiuni | D1 `audit` | trasabilitate | titularul |

Furnizor de găzduire: Cloudflare (Worker, D1, R2). Jurnalul de erori păstrează cod, metodă, rută mascată și tip, fără conținut, 90 de zile.

**De stabilit de cabinet cu un jurist:** temeiul și termenul de păstrare pe categorie, contractele cu furnizorii, răspunsul la cererile de ștergere pentru documente cu termen legal. Aplicația nu șterge documente contabile la o cerere de date personale.

## Restaurare
`test/restore-drill.test.js` copiază baza și fișierele a două firme, distruge originalul, redeschide copia și verifică numărul rândurilor, legăturile, amprenta fiecărui original și drepturile. În mediul de test verificarea a durat câteva secunde; durata reală depinde de volum.

În producție: D1 are restaurare la un moment anterior (Time Travel, perioada depinde de planul Cloudflare). Originalele au o a doua copie privată în UE, în `harvest-documents-copy`.

**Pierderea maximă acceptată: 15 minute de acte încărcate.** Stabilită de titularul Harvest la 31 decembrie 2026. Fiecare act se copiază imediat după încărcare; rularea de la 15 minute reia ce a eșuat, câte 15 fișiere. Facturile importate din ANAF în bloc intră în copie numai prin aceste rulări, deci un import mare poate depăși limita. Dacă un document așteaptă copia de peste 30 de minute, contabilul primește o notificare urgentă.

După orice restaurare: **Originale și date personale → Verifică originalele**, pentru fiecare firmă.
