# Studio fiscal · etapă de validare

29.12.2026 · baza PR97. Conexiuni recomandă acum un pas următor dependent de firmă și ultimele verificări ANAF/SAGA, separă cele trei acțiuni principale de restul instituțiilor și oferă un flux unic: contabilitate → registre → calcule → declarații → validare/PDF → semnare locală/recipise.

**Acesta este un pilot, nu un înlocuitor contabil SAGA validat profesional.** Folosește numai firme, documente și sume fictive. Nu se calculează obligații legale/depuneri complete, nu se activează certificate, chei sau servicii plătite. Un răspuns API reușit nu dovedește drepturi viitoare sau acceptare fiscală.

| Cerință | Implementare și probă necesară |
|---|---|
| Contabilitate SRL | Registru pilot RON cu solduri declarate, conturi/revizii fixate, note echilibrate, stornări, închidere și balanță. Evenimente D1 imuabile, CAS și autorizare cabinet/firmă. Necesare planuri contabile, contabilizare automată, reevaluare și exemple validate independent. |
| Registre PFA/SRL | Șapte modele OMFP 170/2015 și 2634/2015, HTML imprimabil/CSV cu filigran pilot și date de exemplu editabile. Nu sunt registre legale sau documente semnate. |
| Calcule | Control aritmetic TVA de factură internă RON în cazurile explicit documentate; caz salarial secundar limitat; perioada și cota verificate, fără inferarea deductibilității, impozitului datorat sau D112. |
| Generare declarații | D100 și D300: candidați XML pe subseturi documentate, date introduse explicit; mostre sintetice validate independent contra XSD-urilor oficiale descărcate. Anexele și XSD conțin diferențe, DUK/ANAF nu au fost validate. Catalogul indică ce formulare sunt doar referințe. D394 v5 structural: XSD direct compilat lxml, date lunare explicite, nu validare completă. |
| Validare / PDF | Serviciile ANAF documentate, 15 coduri și canal DAC9 distinct, confirmare exactă unică și original R2 SHA. PDF posibil doar cu transport autorizat și activări server distincte; pilot fără transmitere, fără PDF oficial simulat. D100, D300, D406: instrumente specifice din sursa oficială, nu se confundă cu API generic. |
| Depunere / recipise | Dosar D1 imuabil, original/documente de dovadă exacte R2, etapă manuală validator → PDF → semnare → index → recipisă. Nicio semnare/depunere/retrimitere automată, nicio dovadă falsă. Certificatul rămâne la titular. |
| SAGA + ANAF | Se păstrează integrările anterioare și verificare explicită pe firmă; SAGA WEB cu cheie, Desktop prin fișiere documentate, OAuth e-Factura și e-Transport distinct. Nicio cheie salvată nu este dovadă de acces. Toate activările externe necesită test autorizat și consimțământ. |

Surse oficiale și limitări pe modul: [registru pilot](NATIVE_LEDGER_MODEL.md), [modele registre](STATUTORY_RECORD_REPORTS.md), [reguli fiscale](FISCAL_RULE_REVIEW.md), [generare declarații](ANAF_DECLARATION_GENERATION.md), [PDF și validare](ANAF_PDF_TRANSFORMATION.md), [depunere și recipise](ANAF_FILING_EVIDENCE.md), [conexiuni](CONNECTION_STUDIO.md).

## Praguri de acceptare înaintea unei utilizări reale

1. Beni confirmă ediția SAGA, fluxul de lucru și regimurile/obligațiile exact aplicabile. Folosim exemple fictive sau anonimizate; nu primim certificate/PIN/token prin chat.
2. Comparăm aceeași lună PFA și SRL cu contabilitatea efectivă, inclusiv registrele și balanța; contabil autorizat confirmă tratamentele, rotunjirile, excepțiile și fiecare formular/versionare.
3. Extindem sistematic D101, D112, D212, D390, D394, D406 SAF-T, D700, D710, AMEF, situații financiare și alte formulare aplicabile din catalogul ANAF. Niciun candidat nu devine declarație oficială fără validare completă, inclusiv controale business-rule.
4. Validăm instrumentele oficiale, semnăturile și recipisele pe flux autorizat. Beni autorizează propriul certificat și firmele, Adrian înrolează aplicația; datele nu sunt trimise în exterior până la aprobare explicită.
5. Securitate, protecția datelor, retenție, backup/restore și verificare profesională independentă înainte de date reale.
