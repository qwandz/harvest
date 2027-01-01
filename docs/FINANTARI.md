# Finanțări pe firmă

Contabilul deschide „Finanțări” de pe rândul firmei. Clientul nu are acces. Colaboratorul vede, doar pentru citire, finanțările potrivite și pașii pentru firmele atribuite lui.

1. **Întrebări.** Harvest ia forma juridică și județul din datele firmei, când sunt clare. Restul se întreabă o singură dată.
2. **Doar ce se potrivește.** Un program apare când toate condițiile cunoscute sunt îndeplinite. O condiție neîndeplinită îl ascunde. Un răspuns lipsă devine întrebare, niciodată presupunere.
3. **Dosarul.** Acte de la firmă, cu cerere trimisă clientului; acte de la contabil; documentul scris cu Harvest AI și descărcat în Word; condițiile de verificat; unde, cum și până când se depune.
4. **Depunerea.** Se consemnează data și numărul primit, apoi răspunsul. Harvest nu depune cereri și nu promite eligibilitate.

## Căutarea automată

1. **Găsește.** În fiecare noapte Harvest citește apelurile UE (`src/eu-calls.js`) și lista națională MySMIS (`src/national-calls.js`, în trei părți, toate apelurile deschise ale programelor cu bani europeni). Titlurile pentru primării, școli, spitale, persoane și asistență tehnică sunt scoase.
2. **Compară.** După citire, `src/funding-match.js` trece fiecare firmă prin toate programele: mărime, județ, CAEN și răspunsurile date. Un răspuns lipsă nu este presupus.
3. **Anunță.** O potrivire nouă apare o singură dată în notificări, cu firma, termenul și persoana responsabilă de firmă. Dispare când se deschide pagina firmei. Un dosar început se anunță cu 10 zile înainte de termen.
4. **Arată pașii.** Pe cine întrebi, actele firmei, actele contabilului, documentul, condițiile, unde se depune și ce urmează. Contactele sunt în `src/funding-contacts.js`, citite pe paginile instituțiilor; unde pagina nu s-a putut citi, apare numai linkul.

Lista națională dă titlul, bugetul, banii deja ceruți și termenul, dar **nu spune cine poate depune**. De aceea aceste apeluri sunt „de verificat”. Când nu se știe dacă firmele pot depune (energie regenerabilă mică, clustere, parcuri), apelul este în listă, dar nu se potrivește cu nicio firmă și nu trimite alerte.

La verificarea zilnică: în pagina platformei, rulările „Apeluri naționale” trebuie să fie reușite; un apel bun se citește în ghid și se mută în `src/funding-programmes.js`, cu `ro` = codul din titlu, ca să nu apară de două ori.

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
- Verificate la 1 ianuarie 2027: ANOFM, FNGCIMM, ADR Nord-Vest, calendarul București-Ilfov, lista și calendarul Nord-Est, lista Sud-Muntenia, apelurile și calendarul Sud-Est, lista AFIR (nicio sesiune deschisă) și Ministerul Finanțelor.
- Resping citirea automată: ADR Centru, Vest și Sud-Vest Oltenia, APIA, AFM, Ministerul Economiei, oportunitati-ue.gov.ro. Sunt în listă cu „se verifică manual”; apelurile lor pot lipsi.
- La 1 ianuarie 2027 nu era deschis niciun apel pentru firme la ADR Nord-Est, iar apelurile deschise la Sud-Muntenia sunt pentru primării, consilii județene și clustere. La Sud-Est este deschis apelul pentru microîntreprinderi din Delta Dunării (până la 29 ianuarie 2027); apelul pentru parcuri industriale este pentru administratorii și fondatorii parcurilor, deci nu este în potrivire. Apelurile viitoare din Sud-Est depind de aprobarea schemelor de ajutor. De reverificat: PRECISEU Nord-Est (consultare încheiată).
- Schema HG 486/2026 (investiții de cel puțin 10 milioane de euro) a avut sesiunea închisă la 21 decembrie 2026. TechUp România (HG 643/2026) este la „Se deschid în curând”: schema există, sesiunea nu este anunțată.
- CAEN se folosește numai la apelurile pentru un domeniu anume (acvacultură, transport). Lista completă de coduri acceptate este în ghid.
- Programele naționale care nu trec prin MySMIS (AFM, Ministerul Economiei, APIA, AFIR) nu sunt în lista automată. Voucherele EUIPO pentru mărci se verifică manual.
- Documentul scris de Harvest AI este ciornă. Modelul nu este antrenat cu dosare reale.
