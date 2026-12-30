const downloads='https://static.anaf.ro/static/10/Anaf/Declaratii_R/descarcare_declaratii.htm';
export const ANAF_FORMS='https://www.anaf.ro/declaratii/';
export const ANAF_CATALOG='https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Toateformularele/Toate_Formularele.html';
export const AMEF_GUIDE='https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Calendar/Calendar_obligatii_AMEF.htm';
// Reference catalogue only: never infer applicability or a deadline from a form name.
export const DECLARATION_FORMS=[
 ['D100','Obligații către bugetul de stat','Impozite și rețineri, după vectorul fiscal.',downloads],
 ['D710','Declarație rectificativă','Verifică obligația inițială, perioada și suma corectată.','https://static.anaf.ro/static/10/Anaf/Declaratii_R/710.html'],
 ['D101','Impozit pe profit','Verifică regimul de impozitare și perioada.',downloads],
 ['D112','Salarii și contribuții','Pentru situații cu obligații salariale/asimilate.',downloads],
 ['D205','Informații privind impozitul reținut la sursă','După tipul veniturilor și plătitor.',downloads],
 ['D207','Venituri ale nerezidenților','După obligațiile de raportare.',downloads],
 ['D212','Declarație unică','Venituri și contribuții persoane fizice; verifică anul și situația titularului.','https://www.anaf.ro/declaratii/duf'],
 ['D300','Decont TVA','Verifică înregistrarea TVA și perioada fiscală.',downloads],
 ['D301','Decont special TVA','Numai în situațiile prevăzute de formular.',downloads],
 ['D307','Ajustări / regularizări TVA','Pentru situațiile specifice aplicabile.',downloads],
 ['D311','TVA în situații speciale','Verifică statutul înregistrării TVA.',downloads],
 ['D390','Operațiuni intracomunitare','Verifică operațiunile și obligația de raportare.','https://static.anaf.ro/static/10/Anaf/Declaratii_R/390.html'],
 ['D394','Operațiuni pe teritoriul României','Verifică statutul TVA, tranzacțiile și perioada.',downloads],
 ['D406','SAF-T','Verifică obligația, secțiunea și perioada de raportare.','https://static.anaf.ro/static/10/Anaf/Informatii_R/saf_t.htm'],
 ['D700','Mențiuni / vector fiscal','Înregistrări sau modificări fiscale; nu este o declarație lunară implicită.',downloads],
 ['A4202','XML AMEF taximetrie','Aplicație de validare pentru XML produs de aparatul fiscal; nu reconstrui XML din fotografii. Verifică regimul de transmitere.','https://static.anaf.ro/static/10/Anaf/Declaratii_R/4202.html'],
 ['A4200','Validare registru AMEF','Aplicație de validare pentru XML fiscal, după tipul aparatului și situație.','https://static.anaf.ro/static/10/Anaf/Declaratii_R/4200.html'],
 ['F4109','AMEF neutilizate','Verifică dacă aparatul nu a fost utilizat în perioada de raportare; lipsa unui raport Z nu dovedește neutilizarea.','https://static.anaf.ro/static/10/Anaf/Declaratii_R/4109.html'],
 ['F4105','Notificare situație AMEF','Verifică situația aparatului și evenimentul notificat în procedura ANAF.','https://static.anaf.ro/static/10/Anaf/Declaratii_R/4105.html'],
 ['F4110','AMEF în zone fără comunicații','Verifică dacă zona de instalare nu este deservită de rețele de comunicații electronice.','https://static.anaf.ro/static/10/Anaf/Declaratii_R/4110.html'],
 ...['S1002','S1003','S1004','S1005'].map(code=>[code,'Situații financiare','Verifică versiunea, disponibilitatea, entitatea și exercițiul.',downloads])
];
export const DECLARATION_STATES={planned:'De pregătit',prepared:'Pregătită manual',submitted:'Depunere declarată',accepted:'Recipisă acceptată manual',rejected:'Necesită corectură',not_required:'Neaplicabilă confirmat'};
export const DECLARATION_NEXT={planned:['planned','prepared','not_required'],prepared:['prepared','submitted','not_required'],submitted:['accepted','rejected'],rejected:['prepared'],accepted:[],not_required:[]};
export const validReportPeriod=x=>typeof x==='string'&&/^20\d{2}(?:-(?:0[1-9]|1[0-2]|T[1-4]|S[12]))?$/.test(x);

