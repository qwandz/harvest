# Motor de partidă dublă RON — pilot sintetic, fără registre statutare

## Referințe consultate (29 decembrie 2026)
- [Legea contabilității nr. 82/1991, fișier ANAF](https://static.anaf.ro/static/10/Anaf/legislatie/Legea_82_1991.pdf), art. 1–6, 20–22: pentru entitățile vizate contabilitatea financiară în partidă dublă este cronologică, sistematică, bazată pe documente justificative și verificabilă; sunt prevăzute registre și balanța de verificare. Pentru persoane fizice regimul poate fi diferit. Fișierul este o referință publicată, nu o confirmare a tuturor modificărilor consolidate până astăzi; în special nu preluăm termenele istorice de arhivare.
- [OMFP 2634/2015, ANAF](https://static.anaf.ro/static/10/Anaf/legislatie/OMFP_2634_2015.pdf), anexa 1, pct. 45–49 și 52: registrul-jurnal 14-1-1, inventar 14-1-2, Cartea mare 14-1-3, balanța; documentele pentru partida simplă diferă (OMFP 170/2015). Originalele, informațiile obligatorii, circuitul și procedura de corecție trebuie verificate.
- [OMFP 1802/2014, ANAF](https://static.anaf.ro/static/10/Anaf/legislatie/OMFP_1802_2014.pdf), cap. 14–16: referință pentru planul general și funcțiunea conturilor; conturi analitice, recunoaștere/evaluare și contexte distincte. Nu importăm planul dintr-o versiune istorică neverificată și nu deducem natura contului din prefix.
- [ANAF SAF-T](https://static.anaf.ro/static/10/Anaf/Informatii_R/saf_t.htm): raportarea D406 are o schemă și validare proprie; balanța acestui motor nu este un fișier D406 ori o declarație.

## Contract fără dependențe
`src/native-ledger-model.js` exportă `createNativeLedger(config)`, `appendNativeLedger(state,event)`, `projectNativeLedger(state,month)`, `NativeLedgerError` (cod explicit) și `NATIVE_LEDGER_LIMITS`. Fără I/O, internet, SQL, efecte externe sau modificare a ciornelor. Conturile fictive se aleg explicit; `createNativeLedger` cere un instantaneu fix de plan, revizii și solduri inițiale explicite pentru TOATE conturile, inclusiv zero. Exemplu integral în test.

Config:
```
{ledger_id,firm_id,chart_revision,start_month:"2026-01",
 accounts:[{id,revision,code,name},...],
 opening:[{account_id,account_revision,debit_bani,credit_bani},...],
 opening_confirmed:true}
```
Toate sumele sunt numere întregi în bani RON, nu lei fracționari, fără conversie implicită; debit/credit inițial nu pot fi simultan pozitive pe același cont. Sumele inițiale se echilibrează. Identificatorii sunt ASCII de 1–80 caractere; codurile conturilor 1–32 caractere ASCII majuscule/cifre și delimitatori limitați.

Evenimentele sunt independente, cu ID unic:
```
{id,type:"post",date:"2026-01-15",description,source_ref,
 lines:[{account_id,account_revision,side:"debit"|"credit",amount_bani},...]}
{id,type:"reverse",date:"2026-02-03",target_id,reason}
{id,type:"close",month:"2026-01",review_note}
```
O notă trebuie să utilizeze cel puțin două conturi și să aibă debit=credit. `source_ref` este o referință unică de înregistrare/evidență, nu afirmație că documentul justificativ a fost verificat (dacă un document susține mai multe înregistrări, fiecare are nevoie de o referință de proveniență distinctă autorizată; nu se inventează referințe pentru a eluda controlul dublurilor). Nu se poate edita/șterge nota postată, nici postarea într-o lună finalizată. Corecția este o înregistrare inversă distinctă, cu sumă pozitivă pe partea opusă, permisă o singură dată pentru nota originală; nu este o implementare a tuturor metodelor legale de stornare/rectificare. Luna următoare se deschide numai după închiderea explicită a lunii active; data postării nu poate regresa în luna activă. Închiderea este internă, nu închidere fiscală.

Starea JSON de versiune 1 `{version,config,events}` este reprocesată integral de fiecare operațiune; intrările sunt normalizate, copii profunde și obiecte înghețate. Nu accepta starea integrală de la client drept autoritate. `appendNativeLedger` adaugă un eveniment la starea autentică din server, nu poate elimina istoricul. Orice istoric alternativ matematic valid poate fi construit din nou de un atacator dacă are drepturi de scriere; modelul NU autentifică istoric, titular sau drept de postare.

`projectNativeLedger` returnează `journal` (evenimente contabile, ordine/zi, sursă, linii), `general_ledger` (instantanee de cont, sold inițial, rulaj, sold după fiecare linie și sold final), `trial_balance` (aceleași solduri fără linii), `totals`, `period_state`, `close`, `active_month` și acoperire. Inclusiv conturile fără mișcare; lunile închise se pot consulta fără modificare. Soldul final se propagă exact în luna succesivă, iar totalurile debit/credit sunt comparate pentru sold inițial, rulaj și sold final. O lună goală nu atestă inactivitate. `coverage.statement_complete:false`, `statutory:false`, `externally_verified:false` rămân întotdeauna explicite. Aceste proiecții pe evenimentele înregistrate nu sunt formulare legale, registru-inventar, balanță cu toate coloanele statutare, situații financiare sau raport fiscal.

## Limite și condiții de integrare
200 conturi, 500 evenimente, 20 linii/note, 9.999.999.999 bani/linie/sold, 600.000 octeți UTF-8/stare. Depășirile se refuză, nu se trunchiază. Conturile fixe nu se arhivează sau redenumesc în pilot; planul extins, analiticele, moneda străină, operațiunile recurente, soldurile bifuncționale/contra-conturi, clasificările și metodele de evaluare/depreciere/amortizare/inventariere, TVA și salarii sunt etape distincte. Nu sparge artificial registre pentru a evita limita.

Integrarea serverului trebuie să verifice cabinetul, firma și rolul (proprietarul contabil), reviziile reale ale conturilor/documentelor, un identificator unic de dosar, confirmarea deschiderii, data, dreptul și proveniența fiecărei note. Starea trebuie citită din depozitul autentic, cu protecție atomică CAS contra dublurilor/concurenței, jurnal append-only verificabil, secvențe strict monotone, actor/data de server, referințe fixate, audit și backup/restore. Revocarea sesiunii/mandatului trebuie verificată atomic. Nu trimiteți date sensibile în jurnaluri. Nu oferiți opțiune de rescriere a istoricului. Un ecran local de test poate lucra numai cu exemple fictive. Date reale și registre legale necesită validarea independentă a planului/regimului, a rulajelor/soldurilor, a înregistrărilor, a formulelor și a formatelor actuale de Beni/contabil calificat (inclusiv test comparativ cu contabilitatea SAGA), securitate și politici de păstrare verificate, precum și acord separat. Nicio cheie, autorizare ANAF, date personale sau depunere oficială.

Test: `node --test test/native-ledger-model.test.js`. Cazuri sintetice: sold explicit pentru fiecare cont; egalitate exactă, respingere revizie greșită/dublură; calendar și închidere; sold propagat, corecție fără mutare a lunii precedente; refuz limită; proiecții și avertismente.

### Persistența pilot (D1)
Migrarea 0100 și `handleNativeLedger(req,env,u,h)` implementează câte un registru de simulare separat pe firmă/cabinet, numai proprietarului contabil cu sesiune activă. Se permite în ambele moduri de acces, dar operațiile cer explicit `pilot_confirmed:true` de fiecare dată; sistemul nu poate garanta că utilizatorul respectă această declarație, iar interfața trebuie să afișeze permanent limitarea exclusiv la date fictive. Nu se importă automat tranzacții sau documente reale.

- GET `/api/native-ledger?client=<UUID>&month=<YYYY-MM>` (luna opțională, implicit luna activă; ultima lună disponibilă la capătul calendarului). Returnează `{ledger,accounts,projection,limits,pilot:true,statutory:false}`. Înainte de creare, `ledger` și `projection` sunt nule și `accounts` reprezintă conturile de lucru active pentru firma exactă.
- POST `/api/native-ledger`: `{client,start_month,opening,pilot_confirmed:true}`. Serverul capturează planul activ la o singură citire și compară instantaneul exact înainte de inserare atomică. Generează ID de registru, revizie inițială și revizie de plan; conturile devin instantanee de simulare separate de conturile de lucru editabile.
- POST `/api/native-ledger/append`: `{client,revision,event,pilot_confirmed:true}`. Citire unică cu toate evenimentele, replay, apoi inserare sub condiție de sesiune/titular, firmă și revizie curentă. Fiecare eveniment are revizie proprie, revizie anterioară, actor, secvență și dată server. Triggerele refuză modificările și ștergerile, secvența necontinuă și revizia anterioară diferită. Audit minimal fără conținutul notei, atomic cu inserarea. Cazul necunoscut/răspuns pierdut se reverifică prin GET; nu se retrimite automat.
- Răspunsurile de succes POST sunt 201 cu fotografia curentă; conflictul 409 nu postează din nou. Accesul străin, rolurile secundare, cererile neconfirmate și revocarea sesiunii sunt refuzate. Fără posibilitate de resetare/ștergere prin acest API. Starea maximă rămâne limitată; nicio operare externă.

Testul `node --test test/native-ledger-api.test.js test/native-ledger-model.test.js` aplică migrările într-o instanță D1 Miniflare nouă, execută handler-ul cu serviciile autentificării/persistenței injectate și verifică izolarea, reviziile concurente, imutabilitatea SQL, închiderea/inversarea și revocarea chiar înainte de scriere. Integrarea rutei Worker și testul de browser rămân sarcina integratorului.
