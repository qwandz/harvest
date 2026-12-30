# Conectarea ANAF e-Factura, pas cu pas

## 1. Administratorul cabinetului (o singură dată)

1. Intră în [portalul ANAF pentru dezvoltatori](https://spv.anaf.ro/public/autentificare_v2?language=ro), apoi în **Profil OAuth**.
2. Aplicația trebuie să aibă serviciul **E-Factura** și adresa de revenire exact cea afișată în Harvest, de regulă `https://harvestconta.ro/api/anaf/callback`. O diferență de domeniu, `www` sau bară finală oprește autorizarea.
3. Copiază Client ID și Client Secret în **Conexiuni → ANAF RO e-Factura → pasul 1**. Nu le trimite prin mesaje.

Un cont nou este în modul de probă și nu poate folosi ANAF real. Apasă **Solicită acces real**; administratorul Harvest aprobă din **Meniul contului → Starea platformei → Cabinete**.

## 2. Titularul certificatului

**Același calculator:** apasă **Conectează-te la ANAF**, alege certificatul și introdu PIN-ul pe pagina ANAF.

**Alt calculator (cazul contabilului extern):**

1. Administratorul apasă **Trimite link contabilului** și trimite linkul titularului certificatului.
2. Contabilul introduce tokenul în calculator și deschide linkul în browserul în care funcționează SPV.
3. Verifică numele cabinetului, bifează acordul și apasă **Continuă la ANAF**.
4. Termină autorizarea în același browser, în cel mult 30 de minute. Pagina finală spune dacă a reușit.

Linkul este valabil 24 de ore, pentru un singur cabinet și o singură autorizare reușită. Nu oferă acces în contul Harvest. Un link nou îl anulează pe cel vechi.

## 3. Verificarea fiecărei firme

La pasul 3 alege firma și apasă **Testează accesul ANAF**. Autorizarea poate reuși, dar o firmă poate rămâne neconfirmată dacă certificatul nu are drepturi SPV pentru CUI-ul ei.

## Dacă nu reușește

Pasul 2 afișează motivul ultimei încercări.

| Mesaj | Ce verifici |
|---|---|
| `invalid_client` | Client ID și Client Secret, copiate integral din același profil OAuth |
| `redirect_uri` sau adresă de revenire | Adresa din profilul ANAF este identică cu cea din Harvest |
| `access_denied` | Certificatul ales este cel înrolat în SPV și cererea a fost acceptată |
| Fără sesiune sau alt browser | Autorizarea s-a terminat în browserul în care a pornit |
| Pagina ANAF nu cere certificatul | Tokenul, driverul lui și deschiderea SPV în același browser |
