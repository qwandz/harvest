# D406 — inspecție locală limitată și dovezi manuale

## Surse oficiale
- [ANAF SAF-T](https://static.anaf.ro/static/10/Anaf/Informatii_R/saf_t.htm), [D406 software și schemă](https://static.anaf.ro/static/10/Anaf/Declaratii_R/406.html), [XSD disponibil public](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/Ro_SAFT_Schema_v249_2025.xsd). Versiuni și obligativitate se verifică la momentul folosirii. Nu pretindem că acest XSD este aplicabil oricărui raport.
- [ANAF AppVerifXML](https://static.anaf.ro/static/10/Anaf/Informatii_R/AppVerifXML.pdf#page=6): spațiul de nume normal D406 `mfp:anaf:dgti:d406:declaratie:v1`. Spațiul de nume exact `mfp:anaf:dgti:d406t:declaratie:v1` din schema de referință este identificat separat ca test, fără echivalare cu producția.
- [Ghid D406](https://static.anaf.ro/static/10/Anaf/Informatii_R/SAF_T_Ghidul_D406_1712021.pdf#page=10) și [consultare recipise](https://stare.anaf.ro/StareD112/). Indexul declarat și recipisa deja asociată sunt numai context local; nu se validează ori corelează automat.
- [PHIVE](https://github.com/phax/phive) Apache-2.0, Java; [PHIVE rules](https://github.com/phax/phive-rules) cu licențe/NOTICE individuale; [OCA România](https://github.com/OCA/l10n-romania) AGPL și licențe de modul. Cercetare conceptuală, nicio dependență ori cod preluat.

## Limite și flux
Selectare firmă și lună de lucru, fișă D406 existentă și document XML original deja asociat. Proprietar explicit; verificare tenant, revizie, cheie R2 exactă, metadate, octeți, SHA-256 și revalidare după citire. Parser reutilizează gardul XML existent, UTF-8 strict, spații de nume exacte, fără DTD/XXE sau acces extern. Extrage numai metadate limitate din antet; nu expune identificatorul brut ori conținutul fiscal. Compararea perioadei contabile numerice este literală și nu dovedește corespondența lunară. Limite locale 5.000.000 octeți, 20.000 noduri și adâncime 48; acestea NU sunt limite ANAF. Dacă documentul depășește limitele, folosiți validatorul oficial separat.

Inspecția este read-only, `official_validation: not_run`. Nu rulează XSD/DUK/Soft J, nu verifică semnături, calcule fiscale ori completitudine. Nu modifică declarația, indexul, recipisa sau alte registre și nu contactează ANAF.

Consemnare manuală separată: titularul selectează un raport PDF/XML existent, distinct de sursă și recipisă, raportează rezultatul observat, versiunea și data. Dovada este imuabilă; se marchează neactuală când revizia, sursa ori metadatele documentelor se schimbă. Aceasta nu dovedește rezultatul validatorului oficial, acceptarea ANAF sau existența bytes-ilor din raport. Vizibilitatea originalului în Documente nu se schimbă. Limite 30 dovezi/fișă, 1000/spațiu, 25 documente/pagină. Nicio transmitere externă.

Verificare doar cu date sintetice. Înainte de utilizare reală: expert contabil, validatorul ANAF curent, format real anonim autorizat și verificarea originalelor, inclusiv fișiere segmentate/mari; fișele existente rămân sursa manuală. Nu se pretinde compatibilitate fiscală completă.

## Controale aritmetice contabile D406 (v249, 29.12.2026)

Din aceeași inspecție a originalului, Harvest reconciliază pozițiile din
`MasterFiles/GeneralLedgerAccounts/Account` și
`GeneralLedgerEntries/Journal/Transaction/TransactionLine` folosind sumele
`DebitAmount/Amount` sau `CreditAmount/Amount` (moneda implicită,
nu `CurrencyAmount`). Confirmă concordanța literală a firmei și perioadei
calendaristice înainte de calcul; se acceptă numai namespace normal și un
singur segment, fără secțiuni repetate. XSD public v2.4.9, SHA-256
`80ad7eaaf2aafd656a6e3c0e69e3a8fcdb23262640287ebba6383ff3014dccc2`.
Schema publicată are namespace de test, nu certifică schema de producție.

Verifică numărul de note (Transaction), totalurile declarate debit/credit,
diferențele debit-credit pe notă, data GLPostingDate față de perioada
selectată, linii cu AccountID absent din planul din XML și reconcilierea
soldului inițial + debit - credit = sold final pe fiecare cont. Sume exacte
în sutimi, inclusiv negative, fără rotunjire. Totalurile declarate lipsă
rămân neconfirmate, nu zero. Diferențele sunt observații aritmetice, nu
erori fiscale certificate; nu compară cu o balanță independentă SAGA.
Pentru a identifica pozițiile, maxim 25 exemple per categorie cu număr
ordinal în XML; nu proiectează identificatori sau descrieri din fișier.

Limită locală distinctă: 1 MiB XML, 2.000 conturi, 3.000 note, 6.000 linii;
limita generală de inspecție rămâne 5 MB/20.000 noduri. Nicio agregare
parțială pentru structură ambiguă, depășirea limitelor, perioadă neconfirmată,
fișiere segmentate ori namespace test. Utilizați validatorul ANAF pentru
întregul fișier, inclusiv rapoarte mari/segmentate. Datele rămân private,
doar citire, cu revalidarea sesiunii/reviziei/hash-ului originalului.
Nu este generator D406, validare XSD/DUK, verificare fiscală sau depunere.

D394: [anexă publicată 15.09.2025](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/structD394_15092025.pdf)
și [XSD public v5](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/d394_20250917.xml)
nu descriu aceeași structură de identificare/declarant (schema plată vs
anexa cu elemente separate și atribute suplimentare obligatorii). Nu
reconstruim un XML de depunere pe baza unei presupuneri; este necesară
reconcilierea cu formularul/validatorul oficial exact.

## Verificarea în browser și raportul validatorului

Ecranul D406 citește fișierul (maximum 120 MB) numai în browser. Pe server
ajung amprenta, numele fișierului, perioada, numărul de probleme și primele
300 de erori ANAF cu rândul și numărul înregistrării; XML-ul nu este trimis.
Raportul DUKIntegrator este citit așa cum îl scrie D406Validator J2.2.18.
Validatorul ANAF acceptă și fișiere cu note neechilibrate, clienți
nedeclarați sau solduri finale greșite; Harvest le semnalează separat.
„ok” în DUKIntegrator nu înseamnă depunere, iar lipsa problemelor în Harvest
nu înseamnă fișier valid.
