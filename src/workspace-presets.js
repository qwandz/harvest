// Presentation-only workspace preferences. The original catalogue is the
// sole source of tool availability; these presets never grant or deny access.
import {WORKSPACE_SECTIONS,DASHBOARD_NAV,routeAction,workspaceSection} from './workspace-navigation.js';

export const DEFAULT_PRESET='accountant';
export const PRESET_IDS=Object.freeze(['accountant','law','business']);
const recommend=(route,label,description)=>{const item=WORKSPACE_SECTIONS.flatMap(g=>g.items).find(i=>i[0]===route);if(!item)throw Error('Recomandare necunoscută: '+route);return Object.freeze({route,action:routeAction(route),icon:item[1],label,description});};
const preset=x=>Object.freeze({...x,recommended:Object.freeze(x.recommended)});

export const WORKSPACE_PRESETS=Object.freeze({
 accountant:preset({
  id:'accountant',title:'Cabinet contabil',shortLabel:'Contabilitate',homeTitle:'Centrul de control',
  description:'Spațiul complet existent: documente, obligații salvate, firme, gestiune, rapoarte și integrări.',
  homeDescription:'Prioritățile operative și evidențele locale ale cabinetului.',
  recommended:[
   recommend('daily-review','Biroul zilnic','Verifică documentele, solicitările și conversațiile de urmărit.'),
   recommend('monthly-readiness','Prioritățile lunii','Consultă evidențele salvate pe firme și lună.'),
   recommend('fiscal-dossier','Dosar fiscal','Verifică sursele, versiunile și dovezile private pe fișele declarate.'),
   recommend('documents','Documente','Organizează actele primite și verificările.')
  ]
 }),
 law:preset({
  id:'law',title:'Cabinet de avocatură',shortLabel:'Avocatură',homeTitle:'Organizarea cabinetului',
  description:'Pune în prim-plan documentele, termenele introduse manual, clienții, comunicarea și timpul de lucru.',
  homeDescription:'Instrumente de organizare și evidență internă. Nu este registru profesional, sistem de dosare judiciare sau validare juridică.',
  recommended:[
   recommend('documents','Organizează documentele','Primește și verifică documentele în instrumentele generale existente.'),
   recommend('archive','Găsește documentele','Consultă și caută actele din arhiva existentă.'),
   recommend('!reminders-open','Termene salvate','Deschide calendarul datelor introduse manual; nu sunt termene legale calculate.'),
   recommend('practice-worklog','Servicii și timp','Planifică servicii, onorarii estimate și timp declarat intern.'),
   recommend('hub','Spațiul clientului','Consultă conversațiile și documentele publicate explicit în portal.')
  ]
 }),
 business:preset({
  id:'business',title:'Administrare afacere',shortLabel:'Afacere',homeTitle:'Operațiuni și gestiune',
  description:'Pune în prim-plan gestiunea, planificarea comercială, urmărirea sumelor și rapoartele interne.',
  homeDescription:'Instrumente de lucru și control intern, fără emitere fiscală, executarea plăților sau postări contabile automate.',
  recommended:[
   recommend('commercial','Estimări și contracte','Pregătește ciorne comerciale și consultă catalogul de lucru.'),
   recommend('invoice-evidence','Evidența facturilor','Consultă valorile înscrise și excepțiile din facturile documentate, fără emitere fiscală.'),
   recommend('bank','Bancă și extrase','Consultă extrasele importate și asocierile verificate.'),
   recommend('purchase-commitments','Angajamente de cumpărare','Planifică achizițiile și urmărește recepțiile declarate, fără comenzi automate.'),
   recommend('tracker','Încasări și plăți','Urmărește valorile înregistrate și scadențele salvate.')
  ]
 })
});

// Same real workspace IDs and leaf/action tuples, reordered and curated.
// Explicit "Toate instrumentele" returns the full original catalogue instead
// of appending it to the curated list (no duplicate links in either view).
const layouts=Object.freeze({
 law:Object.freeze([
  {id:'space-clients',title:'Clienți și relații',description:'Portofoliu, comunicare și evidență privată a serviciilor.',routes:['clients','prospect-intake','hub','private-client-digest','practice-worklog','practice-fees','engagement-evidence','practice-runbook','contract-renewal-decisions','harvest-ai','!onboarding-open']},
  {id:'space-projects-quality',title:'Proiecte și organizare internă',description:'Fișe private, modele de pași și bugete de proiect.',routes:['team-firm-responsibilities','owner-task-timer','team-task-responsibilities','team-capacity','team-handover','practice-projects','practice-milestones','project-budget']},
  {id:'space-documents',title:'Documente și termene',description:'Acte, arhivă, priorități operative și date salvate manual.',routes:['document-intake','mail-inbox','documents','document-security-review','archive','!reminders-open','daily-review','accountant-activity','work']},
  {id:'space-accounting',title:'Contracte și organizare internă',description:'Fișe de contract, estimări și bugete interne, fără validare juridică.',routes:['commercial','commercial-occurrence-reviews','cost-centres']},
  {id:'space-stock-assets',title:'Bunuri și custodie',description:'Fișe de bunuri și predări declarate.',routes:['work-assets','asset-custody']},
  {id:'space-finance',title:'Urmărire financiară internă',description:'Urmărirea sumelor declarate, parteneri și situații interne.',routes:['tracker','payment-instrument-evidence','receivable-followup-cases','partner-aging','counterparties','bank','cashbook','management']},
  {id:'space-integrations',title:'Cabinet și securitate',description:'Activitate, echipă, acces și integrări autorizate.',routes:['recovery-integrity','audit','!team-manager','!account-security','connections','connectors']}
 ]),
 business:Object.freeze([
  {id:'space-accounting',title:'Comercial și planificare',description:'Estimări, catalog, bugete și planuri de lucru.',routes:['commercial','commercial-occurrence-reviews','commercial-meter-worksheets','customer-orders','partner-price-lists','cost-centres','annual-centre-budget','deferred-schedules']},
  {id:'space-stock-assets',title:'Stocuri și bunuri',description:'Gestiuni, loturi, inventare, necesar, rețete și vehicule.',routes:['stock-work','stock-counts','stock-replenishment','stock-lots','stock-landed-cost','stock-recipes','production-variance-evidence','product-contribution-evidence','work-assets','asset-lifecycle','asset-inventory','asset-custody','vehicle-fuel','asset-depreciation']},
  {id:'space-procurement',title:'Aprovizionare și recepție',description:'Compară oferte și verifică angajamente, recepții și facturi.',routes:['supplier-quotes','purchase-commitments','purchase-receipts','procurement-match']},
  {id:'space-finance',title:'Încasări, plăți și rapoarte',description:'Extrase, numerar, avansuri, scadențe și situații interne.',routes:['tracker','payment-instrument-evidence','receivable-followup-cases','partner-aging','bank','bank-expected-accounts','bank-statement-controls','bank-continuity','bank-row-review','cashbook','pfa-classified-evidence','advance-settlement','counterparties','management','invoice-evidence']},
  {id:'space-commerce-control',title:'Deconturi retail și online',description:'Borderouri curier, deconturi marketplace, comparații și revizuire.',routes:['sales-delivery-match','sales-pickpack','sales-rma','courier-settlements','marketplace-settlements','settlement-bank-compare','settlement-exception-review','retail-tender-review']},
  {id:'space-finance-planning',title:'Planificare și control financiar',description:'Tranșe, flux de numerar, comparații valutare și confirmări de sold.',routes:['invoice-installments','cash-forecast','fx-review','fx-close-evidence','balance-confirmation','payment-proposals']},
  {id:'space-payroll-prep',title:'Pregătirea salarizării',description:'Referințe pseudonime și input declarat; fără salarizare.',routes:['payroll-employees','payroll-monthly-time','payroll-absence-evidence','payroll-variable-evidence','payroll-handoff']},
  {id:'space-documents',title:'Documente și activități',description:'Acte, arhivă, date salvate și activitățile de urmărit.',routes:['document-intake','mail-inbox','documents','document-security-review','daily-review','accountant-activity','archive','!reminders-open','work','monthly-readiness','work-month-seal','annual-close-dossier','annual-audit-pack']},
  {id:'space-clients',title:'Clienți și colaborare',description:'Firme, comunicare, timp de lucru și importuri confirmate.',routes:['clients','prospect-intake','hub','private-client-digest','practice-worklog','practice-fees','engagement-evidence','practice-runbook','contract-renewal-decisions','harvest-ai','harvest-migration','historical-ledger','opening-items-migration','!onboarding-open']},
  {id:'space-projects-quality',title:'Proiecte și calitate',description:'Fișe de lucru, modele de pași, bugete și revizuiri interne.',routes:['team-firm-responsibilities','owner-task-timer','team-task-responsibilities','team-capacity','team-handover','practice-projects','practice-milestones','project-budget','monthly-quality']},
  {id:'space-intelligence',title:'Finanțări și noutăți',description:'Explorează oportunități și surse publice pentru firmă.',routes:['grant-finder','grant-reviews','fiscal-news']},
  {id:'space-integrations',title:'Integrări și acces',description:'Conectori autorizați, activitate, echipă și securitate.',routes:['sorted-cabinet','connections','connectors','recovery-integrity','audit','!team-manager','!account-security']}
 ])
});

export function normalizePreset(value){
 return typeof value==='string'&&PRESET_IDS.includes(value)?value:DEFAULT_PRESET;
}
export function getWorkspacePreset(value){return WORKSPACE_PRESETS[normalizePreset(value)];}
export const PRESET_TOOL_COUNT=WORKSPACE_SECTIONS.reduce((n,g)=>n+g.items.length,0);
const byId=new Map(WORKSPACE_SECTIONS.map(g=>[g.id,g]));
export function presetSections(value,allTools=false){
 const presetId=normalizePreset(value);
 if(presetId===DEFAULT_PRESET||allTools===true)return WORKSPACE_SECTIONS;
 return layouts[presetId].map(g=>{
  const original=byId.get(g.id);
  // A layout can only reference a real group and its own existing tools.
  // Missing catalogue entries fail visibly during integration rather than
  // presenting a fabricated or unreachable module.
  if(!original)throw Error('Spațiu de lucru necunoscut: '+g.id);
  const items=g.routes.map(route=>{
   const found=original.items.find(item=>item[0]===route);
   if(!found)throw Error('Instrument necunoscut în preset: '+route);
   const item=[...found];
   if(presetId==='law'&&route==='work')item[2]='Sarcini și dosare lunare';
   return item;
  });
  return {...original,title:g.title,description:g.description,items};
 });
}
export function presetNavigation(value,allTools=false){
 const presetId=normalizePreset(value);
 if(presetId===DEFAULT_PRESET||allTools===true)return DASHBOARD_NAV;
 return [['home','home','Panou principal'],...presetSections(presetId).flatMap(g=>[[g.id,g.icon,g.title],...g.items.filter(i=>!i[0].startsWith('!')).map(i=>i.slice(0,3))])];
}
export function presetSection(value,route,allTools=false){
 // Deep links to non-curated tools remain valid. The original group metadata
 // is available for breadcrumbs and the explicit full-catalogue navigation.
 return presetSections(value,allTools).find(g=>g.id===route||g.items.some(i=>i[0]===route))||workspaceSection(route);
}
