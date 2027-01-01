# Finanțări pe firmă

Contabilul deschide „Finanțări” de pe rândul firmei. Clientul și colaboratorii nu au acces.

1. **Întrebări.** Harvest ia forma juridică și județul din datele firmei, când sunt clare. Restul se întreabă o singură dată.
2. **Doar ce se potrivește.** Un program apare când toate condițiile cunoscute sunt îndeplinite. O condiție neîndeplinită îl ascunde. Un răspuns lipsă devine întrebare, niciodată presupunere.
3. **Dosarul.** Acte de la firmă, cu cerere trimisă clientului; acte de la contabil; documentul scris cu Harvest AI și descărcat în Word; condițiile de verificat; unde, cum și până când se depune.
4. **Depunerea.** Se consemnează data și numărul primit, apoi răspunsul. Harvest nu depune cereri și nu promite eligibilitate.

## Fonduri europene

- **Potrivite:** programele cu `kind:'eu'` au condițiile citite în anunțul oficial și trec prin aceleași întrebări. `eu` este numărul apelului pe portalul UE.
- **De verificat:** `src/eu-calls.js` citește o dată pe zi apelurile deschise de pe portalul UE și le păstrează pe cele pentru firme. Bursele, stagiile și apelurile pentru firme din altă țară sunt scoase. Apar separat, pentru că nimeni nu le-a verificat condițiile.
- **„Explică în română”** folosește Harvest AI o singură dată pentru fiecare anunț. Un răspuns cu o cifră care nu este în anunț se respinge.
- La verificarea zilnică: un apel bun din listă se citește în ghid și se mută în `src/funding-programmes.js`.

## Lista de programe

`src/funding-programmes.js` conține programele, apelurile anunțate și instituțiile. Fiecare condiție a fost citită pe pagina oficială din `source`, la data din `checked`. Un program văzut doar în presă nu se adaugă.

La verificarea zilnică:

- recitește paginile sursă și compară suma, condițiile, actele și termenul; actualizează `checked` numai pentru paginile citite;
- adaugă apelurile deschise pentru firme, cu ghid publicat, și mută apelurile din `SOON` când se deschid;
- rulează `node --test test/funding.test.js`.

## Limite

- Cererile europene se depun în engleză; Harvest AI scrie ciorna în română.
- Suma Eurostars pentru firmele din România și lista regiunilor NASCHA nu au fost citite; sunt la condițiile de verificat.
- Apelul SECURE 2 are două termene diferite în anunț, deci apare numai la „de verificat”.
- Verificate la 1 ianuarie 2027: ANOFM, FNGCIMM, ADR Nord-Vest, calendarul București-Ilfov, lista Sud-Muntenia, lista AFIR (nicio sesiune deschisă) și Ministerul Finanțelor.
- Resping citirea automată: ADR Centru, Vest, Nord-Est și Sud-Vest Oltenia, APIA, AFM, Ministerul Economiei, oportunitati-ue.gov.ro. Sunt în listă cu „se verifică manual”; apelurile lor pot lipsi.
- Schema HG 486/2026, pentru investiții de cel puțin 50 de milioane de lei, și TechUp România nu sunt în potrivire.
- CAEN nu se verifică automat; exclusiunile sunt în lista de verificat.
- Documentul scris de Harvest AI este ciornă. Modelul nu este antrenat cu dosare reale.
