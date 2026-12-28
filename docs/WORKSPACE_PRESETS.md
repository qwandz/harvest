# Șabloane pentru spațiul de lucru

Bază: `9b4eae3b58a67c89ffd1256f683d645acd1b3001`. Șabloanele sunt **preferințe de prezentare**, nu roluri, planuri comerciale, permisiuni, proceduri fiscale ori șabloane de documente.

- **Cabinet contabil:** păstrează centrul de control al contabilului și toate grupele existente. Acesta este implicit la migrare și când câmpul opțional de înscriere lipsește. Cabinetele existente nu trebuie să aleagă nimic.
- **Cabinet de avocatură:** organizație generică de documente, clienți, arhivă, sarcini, date introduse manual, timp și onorarii estimate, mesaje și fișe comerciale. Nu pretindem dosare judiciare, registru profesional, conflicte de interese, termene legale, secret profesional garantat ori consultanță juridică. În pilot nu se introduc date confidențiale, privilegiate sau reale.
- **Administrare afacere:** ciorne comerciale, evidența facturilor, bancă, stocuri și aprovizionare, încasări și rapoarte de lucru. Nu se emit facturi fiscale, nu se execută plăți și nu se postează automat contabilitate.

Meniul grupat, scurtăturile mobile și panoul proprietarului se adaptează. Catalogul explicit **Toate instrumentele** caută toate opțiunile canonice, inclusiv uneltele neafișate în navigarea curată. Nu clonăm module sau reguli de business. Proprietarul confirmă schimbarea din meniul contului; preferința se păstrează în cabinet, cu revizie CAS. Nu se modifică datele firmei, clienții, documentele, profilurile declarative, drepturile, echipa, modul pilot sau tarifarea. Afișarea portalului client și colaboratorilor rămâne neschimbată. Nu sunt generate date de exemplu. Nicio permisiune nu se decide din șablon.

## Cercetare: soluții existente

- [Clio: configured accounts](https://help.clio.com/hc/en-us/articles/35393101722523-Preconfigured-Accounts), [matter templates](https://help.clio.com/hc/en-us/articles/18353050138651-Matter-Templates), [roles and permissions](https://help.clio.com/hc/en-150/articles/9200279456667-Roles-and-Permissions-in-Clio-Manage). Separarea pornirii rapide de autorizare și de crearea explicită a înregistrărilor este relevantă. Harvest nu implementează obiecte juridice sau șabloane de spețe.
- [Frappe/ERPNext: workspace](https://docs.frappe.io/erpnext/workspace), [role profiles](https://docs.frappe.io/erpnext/role-and-role-profile), [setting up](https://docs.frappe.io/erpnext/setting-up). Separarea navigării și a responsabilităților; șabloanele Harvest nu oferă drepturi.
- [SAGA Web](https://www.sagasoft.ro/saga-web.php) și [SmartBill: utilizatori](https://ajutor.smartbill.ro/article/173-sectiunea-utilizatori): drepturile acordate explicit utilizatorilor rămân separate de prezentarea modulelor.
- GitHub: [Frappe](https://github.com/frappe/frappe/blob/develop/pyproject.toml) MIT, [ERPNext](https://github.com/frappe/erpnext/blob/develop/package.json) GPL-3.0, [Dolibarr](https://github.com/dolibarr/Dolibarr) GPL-3+. Inspirație conceptuală; niciun cod copiat, nicio dependență sau cheltuială nouă.
