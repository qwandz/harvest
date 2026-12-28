# Redesign de fluxuri — audit 6d0a6c7
Catalogul canonic (118 intrări în 13 grupuri, plus centrul de control existent) este neschimbat. Harta exactă, completă pe rută și etapă se află în `src/workflow-stages.js`; testele verifică fiecare intrare exact o dată și toate șabloanele. Niciun statut, drept, document sau efect fiscal adăugat.
## Probleme constatate
- Modulul afișa o grilă plată, de exemplu controlul extraselor înainte de import; control export înainte de generare; balanță și filtre înainte de conturi/ciorne. Etapele prezentate acum separă pregătirea, sursele, observațiile și controlul.
- 13 grupuri, multe module individuale: panoul principal are acum acțiuni mari pe șablon și ghid explicit la prima firmă. Centrul de control este păstrat cu datele originale, nu duplicăm indicatori.
- Contextul firmă/lună este gestionat diferit de fiecare modul. Legăturile conexe sunt orientative și nu mută valori ori confirmări; utilizatorul reconfirmă selecția pe ecranul destinație. Legăturile cu context deja implementate în centrul de control rămân intacte.
- Clientul avea luna, solicitările, încărcarea și istoricul într-o pagină lungă, cu integrările între ele. Acum luna→solicitări→încărcare→documente, panouri de acces direct către fiecare secțiune, comunicare și termene. Colaborator: firma atribuită→sarcini→originale, doar consultare. Toate acțiunile existente păstrate.
- Navigare: indicator de pagină, etape și buton catalogue complet, salt la conținut, focus după navigarea explicită și revenire pe declanșator la închiderea meniului mobil.
## Surse
[W3C APG disclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/), [GOV.UK Frontend MIT](https://github.com/alphagov/govuk-frontend/blob/main/LICENSE.txt), [Fluent UI MIT](https://github.com/microsoft/fluentui/blob/master/LICENSE). Folosite conceptual; niciun cod, activ sau pachet nou importat. Respectăm semantică HTML nativă, focus vizibil, mișcare redusă; nu pretindem conformitate WCAG completă.
