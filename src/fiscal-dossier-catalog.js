// Public reference inventory reviewed against ANAF's own pages on 2026-12-28.
// No applicability, legal deadline or complete schema-validation claim.
const BASE='https://static.anaf.ro/static/10/Anaf/Declaratii_R/';
export const FISCAL_CATALOG_CHECKED='2026-12-28';
export const ANAF_DECLARATION_INDEX=BASE+'descarcare_declaratii.htm';
export const ANAF_FORM_GUIDE='https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Toateformularele/Toate_Formularele.html';
export const ANAF_DUK='https://static.anaf.ro/static/DUKIntegrator/DUKIntegrator.htm';
const entry=(form,title,page,version,period_note,profile_status,source_note)=>Object.freeze({form,title,source_url:BASE+page,version,period_note,profile_status,source_note,checked_on:FISCAL_CATALOG_CHECKED});
export const FISCAL_DOSSIER_CATALOG=Object.freeze([
 entry('D100','Obligații către bugetul de stat','100.html','OPANAF 57/19.01.2026; anexă 14.09.2026','Verifică perioada exactă: pagina are mențiuni de perioadă care nu identifică univoc revizia XSD.','structural','XSD d100_24022022.xsd (namespace v2); nu deducem versiunea completă după namespace.'),
 entry('D101','Impozit pe profit','101.html','OPANAF 206/11.02.2025; PDF actualizat 09.10.2026','Pagina indică exercițiul 2024 și ulterior; verifică formularul exact și specificul exercițiului.','reference','XSD d101_20250214.xsd publicat; fără validare locală completă.'),
 entry('D112','Salarii și contribuții','112.html','Ordin comun 605/95/928/2314; publicat 03.08.2026','Versiuni distincte de la 01/2026 și 07/2026; namespace-ul singur nu identifică revizia.','structural','XSD d112_0726_140826.xsd; confirmă versiunea pentru luna raportată.'),
 entry('D300','Decont TVA','300.html','OPANAF 174/2026; publicat 11.02.2026','Ianuarie 2026 și ulterior, conform paginii consultate; revizii diferite pentru 08–12/2025.','structural','Anexă structura_D300_v12.0.0_10022026.pdf; verificare structurală, nu XSD integral.'),
 entry('D390','Operațiuni intracomunitare','390.html','OPANAF 705/11.03.2020; actualizare Soft J 25.06.2025','Pagina indică 02/2020 și ulterior. Nu presupunem operațiuni sau obligația declarării.','structural','XSD d390_12022021.xsd, namespace v3; anexa 07.05.2024 pentru controlul aritmetic limitat al rezumatului XML asociat.'),
 entry('D394','Operațiuni pe teritoriul României','394.html','Anexă 15.09.2025','Versiune publicată pentru 08/2025 și ulterior; antet v5 verificat direct.','structural','XSD v4 istoric și d394_20250917.xml v5 compilat offline; inspecție antet doar pentru intervale lunare, nu validare completă.'),
 Object.freeze({form:'D406',title:'SAF-T',source_url:BASE+'406.html',version:'OPANAF 1783/04.11.2021; XSD 2.4.9 actualizat 08.07.2025',period_note:'Obligația și perioada depind de secțiune și profilul confirmat. Verifică ghidul oficial.',profile_status:'saft',source_note:'Ro_SAFT_Schema_v249_2025.xsd; metadata locală, fără validare completă.',checked_on:FISCAL_CATALOG_CHECKED}),
 entry('D710','Declarație rectificativă','710.html','XSD publicat 20.01.2025','Verifică formularul inițial și regimul rectificării; nu inferăm sume.','reference','Namespace-ul din schema publicată cere verificare suplimentară.'),
 entry('D700','Mențiuni / vector fiscal','700.html','OPANAF 15/09.01.2026','Eveniment declarat; nu se deduce periodicitate sau aplicabilitate.','reference','Consultă varianta și instrucțiunile oficiale.'),
 entry('A4202','XML AMEF – taximetrie','4202.html','Aplicație ANAF pentru XML produs de aparatul fiscal taxi','Nu se creează XML fiscal din fotografii sau extrageri OCR; consultă instrucțiunile AMEF.','reference','A4202 este specific taxi; nu confunda cu A4203.'),
 entry('F4109','AMEF neutilizate','4109.html','Formular oficial; verifică versiunea publicată','Lipsa unui raport Z nu dovedește neutilizarea aparatului.','reference','Consultă procedura ANAF pentru situația aparatului.'),
 entry('S1002','Situații financiare','1002_5_2025.html','Pagina oficială S1002/3/4/5 pentru 2025','Exercițiul 2025 explicit; nu extrapolăm schema la 2026.','reference','Selectează S1002, S1003, S1004 sau S1005 conform entității și exercițiului confirmat.')
]);
export function fiscalCatalogFresh(today){
 if(typeof today!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(today))return false;
 const age=(Date.parse(today+'T00:00:00Z')-Date.parse(FISCAL_CATALOG_CHECKED+'T00:00:00Z'))/86400000;
 return Number.isInteger(age)&&age>=0&&age<=30;
}
