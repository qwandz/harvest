# Componente existente (fără licențe plătite pentru biblioteci)
Harvest folosește biblioteci verificate pentru componentele generice; logica de validare și legătura contabil-client rămân specifice proiectului.

| Componentă | Proiect / serviciu | Decizie |
| --- | --- | --- |
| OCR | [Tesseract.js](https://github.com/naptha/tesseract.js) + modele ron/eng | Integrat. Rulează în browser cu modele găzduite local, nu trimite documentele la servicii externe. |
| PDF | [PDF.js](https://github.com/mozilla/pdf.js) | Integrat: extrage textul existent și imaginea pentru OCR. |
| XML / ZIP | [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser), [fflate](https://github.com/101arrowz/fflate) | Integrate; XML validat structural, arhive originale păstrate. |
| ANAF SPV | [anaf-js (MIT)](https://github.com/lost-pixels-software/anaf-js) | Integrate utilitarele SPV pure pentru data/ora României și limita de 60 de zile. Pentru autentificare și descărcare folosim contractul oficial și fetch; SDK-ul complet include Node/Bun/fișiere locale, deci nu-l importăm pe Worker. |
| Registru firme | [ANAF servicii publice](https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/servicii_sincron.html) | Integrat la adăugarea clientului, fără abonament suplimentar sau certificat. |
| SAGA WEB | [API oficial](https://web.sagasoft.ro/DocumentatieAPI) | Integrat pentru coada de import, fără import automat. Gratuit suplimentar pentru utilizatorii SAGA WEB; abonamentul SAGA existent rămâne separat. |
| Interogare ANAF asistată | [ts-anaf (MIT)](https://github.com/florin-szilagyi/ts-anaf) | SDK/CLI/MCP util pentru teste autorizate. Nu instalăm MCP cu drept de transmitere fiscală pentru portal. |
| Scanare/crop | [jscanify (MIT)](https://github.com/puffinsoft/jscanify) | De evaluat cu poze Z. Necesită OpenCV.js și testare pe telefoane; nu adăugăm pachetul mare înainte să măsurăm efectul. |
| Autentificare | [Better Auth](https://better-auth.com/blog/1-5) | Suport nativ D1; candidat pentru securizarea producției (MFA, recuperare cont, sesiuni). Migrarea conturilor înainte de lansare necesită testare dedicată. |
| Extragere pe șabloane | [invoice2data (MIT)](https://github.com/invoice-x/invoice2data) | Candidat pentru șabloane pe furnizori/rapoarte Z; Python, necesită o gazdă separată. Nu înlocuiește procesarea locală gratuită din prima versiune. |
| Arhivă documente | [Paperless-ngx](https://github.com/paperless-ngx/paperless-ngx) | Sistem matur self-hosted. Necesită server/container, procesor OCR, bază de date proprie; opțional pentru o instalare locală, nu Worker nativ. |
| OCR avansat | [PaddleOCR (Apache 2.0)](https://github.com/PaddlePaddle/PaddleOCR) | Evaluare ulterioară pe poze dificile; rulează Python/model pe hardware propriu sau serviciu separat, deci gratuitatea codului nu înseamnă găzduire gratuită. |

Nu introducem secrete sau documente reale în teste. Pentru facturi românești, prioritatea rămâne XML-ul ANAF, nu OCR. Pentru Z, cerem originalul A4200 când este disponibil; nu fabricăm documente fiscale.
