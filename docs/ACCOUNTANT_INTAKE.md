# Recepție acte la cabinet

În cabinet: Clienți și documente → Acte primite → Recepție acte la cabinet, sau
Preia acte din cardul unei firme. Link direct: `/#view=document-intake`.
Nu trebuie creată o invitație în portalul clientului.

1. Selectează firma exactă, luna dosarului și tipul inițial.
2. Fotografiază (camera din spate, dacă dispozitivul o permite) sau selectează
   fișierele de pe telefon/calculator. Maximum 60/lot, 10 MB/fișier. Lotul are
   firma și luna fixate până la eliminare sau încărcare; tipul fiecărui fișier
   rămâne ajustabil.
3. Opțional folosește OCR-ul existent pe dispozitiv, apoi încarcă prin fluxul
   standard `POST /api/documents`. Documentele nou încărcate intră în starea
   De verificat, cu originalul în aceeași stocare privată. Dublurile sunt
   raportate fără a rescrie originalul. Fișierele nereușite rămân în listă
   pentru corectare/reîncercare sau eliminare explicită.
4. Deschide documentele tocmai încărcate ori lista de verificare a firmei.
   Verificarea, aprobarea și eventualul export rămân în fluxurile existente.
   Recepția nu implică aprobare, înregistrare contabilă sau depunere.

Același sistem de autorizare cabinet/firmă și limite existente; nicio stocare
sau API paralelă. Nu se transmit solicitări/invitații clienților.
Pilotul păstrează restricțiile lui de date fictive/anonimizate.

Teste: 15 teste țintite de navigare și modul; test Chromium 390/1440 cu
Worker + D1/R2 local și două firme sintetice, fără cont portal. Fișierul original
și metadatele de destinație sunt verificate în D1/R2; lot cu eșec, dublură,
reîncărcare pe altă firmă și pagina reală de verificare. Camera este semnalată
prin atributul capture=environment; deschiderea camerei fizice depinde de
dispozitiv, neconfirmată în Chromium headless. OCR-ul existent e reutilizat,
dar pentru testul de încărcare rapidă a fost debifat.
