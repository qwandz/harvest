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
