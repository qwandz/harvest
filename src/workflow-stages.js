// Presentation only: canonical catalogue remains authoritative.
import {WORKSPACE_SECTIONS} from './workspace-navigation.js';
import {presetSections,normalizePreset} from './workspace-presets.js';
export const WORKFLOW_STAGES={
  "space-documents": [
    [
      "Colectează și verifică",
      "Primește actele și revizuiește diferențele; nu trimite solicitări automat.",
      "document-intake mail-inbox documents supplier-gap-suggestions daily-review accountant-activity document-security-review"
    ],
    [
      "Organizează luna",
      "Alege firma și luna, dosarul și termenele salvate.",
      "monthly-readiness work z-evidence !reminders-open"
    ],
    [
      "Sigilează și pregătește anul",
      "Protejează ciornele selectate; pregătește dosarul și pachetul privat.",
      "work-month-seal annual-close-dossier annual-audit-pack"
    ],
    [
      "Pregătește dovezile fiscale",
      "Confirmă aplicabilitatea și sursele locale; fără depunere sau validare fiscală.",
      "fiscal-dossier declaration-profiles declaration-work declaration-queue efactura-local-audit fiscal-account-comparison spv-authority-register saft-source"
    ],
    [
      "Grupează și arhivează",
      "Pregătește pachetul privat și consultă originale.",
      "fiscal-artifact-package archive"
    ]
  ],
  "space-payroll-prep": [
    [
      "Referințe de personal",
      "Alege identificatori pseudonimi.",
      "payroll-employees"
    ],
    [
      "Consemnează inputurile",
      "Minute, absențe și elemente variabile declarate, fără salariu calculat.",
      "payroll-monthly-time payroll-absence-evidence payroll-variable-evidence"
    ],
    [
      "Pregătește predarea",
      "Verifică dosarul de timp și absențe; inputul variabil are predare separată.",
      "payroll-handoff"
    ]
  ],
  "space-clients": [
    [
      "Adaugă portofoliul",
      "Confirmă firmele și mapările verificate.",
      "clients prospect-intake harvest-ai !onboarding-open"
    ],
    [
      "Definește angajamentul",
      "Contracte și decizii declarate, fără semnare automată.",
      "engagement-evidence practice-runbook contract-renewal-decisions"
    ],
    [
      "Urmărește serviciile",
      "Timp, tarife și onorarii declarate; fără facturare.",
      "practice-worklog activity-tariff-annex practice-fees"
    ],
    [
      "Pregătește istoricul",
      "Clasifică exporturile și verifică proveniența și balanțele; fără postare.",
      "harvest-migration historical-staging historical-ledger opening-items-migration"
    ],
    [
      "Comunică explicit",
      "Digest privat separat de publicarea sau conversațiile din portal.",
      "private-client-digest hub"
    ]
  ],
  "space-projects-quality": [
    [
      "Echipă și responsabilități",
      "Organizează responsabilități și capacitate fără schimbări de acces.",
      "team-firm-responsibilities team-task-responsibilities team-capacity team-handover"
    ],
    [
      "Plan și urmărire proiect",
      "Definește proiecte, jaloane și timp privat.",
      "practice-projects practice-milestones owner-task-timer project-budget"
    ],
    [
      "Revizuire lunară",
      "Verifică sursele și criteriile, fără certificare fiscală.",
      "monthly-quality"
    ]
  ],
  "space-finance": [
    [
      "Extrase și verificări",
      "Importă extrase și controlează conturi, intervale și excepții.",
      "bank bank-expected-accounts bank-continuity bank-statement-controls bank-row-review"
    ],
    [
      "Numerar și justificări",
      "Consemnează observații declarate, fără transferuri.",
      "cashbook advance-settlement payment-instrument-evidence pfa-classified-evidence"
    ],
    [
      "Facturi și parteneri",
      "Urmărește scadențe și cazuri, separat pe monedă.",
      "invoice-evidence counterparties tracker partner-aging receivable-followup-cases"
    ],
    [
      "Rapoarte de lucru",
      "Consultă situațiile interne.",
      "management"
    ]
  ],
  "space-commerce-control": [
    [
      "Dovezi ale vânzării",
      "Consemnează picking, livrări și retururi, fără execuție.",
      "sales-pickpack sales-delivery-match sales-rma"
    ],
    [
      "Importă deconturile",
      "Selectează fișierele explicite ale canalului.",
      "courier-settlements marketplace-settlements"
    ],
    [
      "Compară și revizuiește",
      "Compară surse și excepții, fără alocare sau fiscalizare.",
      "settlement-bank-compare settlement-exception-review retail-tender-review"
    ]
  ],
  "space-finance-planning": [
    [
      "Planifică fluxurile",
      "Tranșe și scenarii pe monedă și date selectate.",
      "invoice-installments cash-forecast"
    ],
    [
      "Verifică valori declarate",
      "Compară cursuri și confirmări independente.",
      "fx-review fx-close-evidence balance-confirmation"
    ],
    [
      "Propuneri de plată",
      "Revizuiește sumele, fără ordine de plată.",
      "payment-proposals"
    ]
  ],
  "space-accounting": [
    [
      "Planuri comerciale",
      "Ciorne, comenzi, prețuri și tarife, fără emitere.",
      "commercial customer-orders partner-price-lists commercial-occurrence-reviews commercial-meter-worksheets"
    ],
    [
      "Bugete și repartizări",
      "Estimări declarate, fără efect statutar.",
      "cost-centres deferred-schedules annual-centre-budget"
    ],
    [
      "Conturi și note nepostate",
      "Definește conturile, apoi ciornele echilibrate.",
      "work-accounts journal-drafts journal-bulk-correction"
    ],
    [
      "Verifică mișcările",
      "Rulaje și balanță de ciorne, filtre și solduri independente.",
      "draft-account-activity draft-trial-balance draft-report-views current-account-rollforward"
    ]
  ],
  "space-stock-assets": [
    [
      "Gestiune și inventar",
      "Definește articole și gestiuni înainte de observații și necesar.",
      "stock-work stock-counts stock-lots stock-replenishment stock-landed-cost"
    ],
    [
      "Bunuri și vehicule",
      "Custodie, observații și proiecții interne.",
      "work-assets asset-lifecycle asset-inventory asset-custody vehicle-fuel asset-depreciation"
    ],
    [
      "Plan și producție observată",
      "Compară rețete și costuri, fără producție executată sau profit oficial.",
      "stock-recipes production-variance-evidence product-contribution-evidence"
    ]
  ],
  "space-procurement": [
    [
      "Compară oferte",
      "Aceleași articole, cantități și monedă.",
      "supplier-quotes"
    ],
    [
      "Planifică achiziția",
      "Angajament privat, fără comandă transmisă.",
      "purchase-commitments"
    ],
    [
      "Consemnează recepțiile",
      "Cantități declarate, fără mișcări de stoc.",
      "purchase-receipts"
    ],
    [
      "Verifică dovezile",
      "Compare comanda, recepția și factura fără postare.",
      "procurement-match"
    ]
  ],
  "space-taxi": [
    [
      "Dosar pe firmă și lună",
      "Alege perioada pentru documente și dovezi.",
      "taxi-desk"
    ]
  ],
  "space-intelligence": [
    [
      "Consultă sursele",
      "Noutăți cu data și sursa originală.",
      "fiscal-news"
    ],
    [
      "Explorează finanțări",
      "Selectează documentația și verifică oportunitatea.",
      "grant-finder grant-reviews"
    ]
  ],
  "space-integrations": [
    [
      "Acces autorizat",
      "Verifică furnizorul și firma; fără credențiale reale în pilot.",
      "connections connectors sorted-cabinet anaf"
    ],
    [
      "Export și control",
      "Generează XML, verifică manifestul și consemnează rezultatul declarat.",
      "exports export-manifest-control export-import-results"
    ],
    [
      "Integritate și activitate",
      "Referințe locale și jurnal, fără restaurare.",
      "recovery-integrity audit"
    ],
    [
      "Echipă și securitate",
      "Invitații, permisiuni și sesiuni.",
      "!team-manager !account-security"
    ]
  ]
};
export function stageGroups(group){
 if(!group||!Array.isArray(group.items))return [];
 const available=new Map(group.items.map(item=>[item[0],item]));const result=[];
 for(const [title,description,routes] of Object.hasOwn(WORKFLOW_STAGES,group.id)?WORKFLOW_STAGES[group.id]:[]){const items=[];for(const route of routes.split(' '))if(available.has(route)){items.push(available.get(route));available.delete(route)}if(items.length)result.push({title,description,items})}
 if(available.size)result.push({title:'Alte instrumente',description:'Consultă instrumentele disponibile.',items:[...available.values()]});return result;
}
const HOME={accountant:[['daily-review','Verifică ce este prioritar','Documente, solicitări și conversații.'],['work','Organizează luna','Dosare și sarcini pe firmă.'],['documents','Verifică actele','Originale, corecturi și aprobare.'],['hub','Comunică cu clienții','Mesaje, rapoarte și obligații declarate.']],law:[['work','Organizează sarcinile','Termene introduse manual și dosare.'],['documents','Organizează documentele','Acte și corecturi.'],['practice-worklog','Servicii și timp','Plan și evidență internă.'],['hub','Comunică cu clientul','Mesaje și materiale partajate explicit.']],business:[['commercial','Pregătește oferta','Ciorne și contracte de lucru.'],['stock-work','Controlează stocurile','Articole și observații de gestiune.'],['bank','Consultă banca','Extrase și asocieri explicite.'],['tracker','Urmărește scadențele','Facturi și valori declarate.']]};
export function homeRoutes(preset,hasClients){return hasClients?HOME[normalizePreset(preset)]:[['clients','Adaugă o firmă','Creează primul dosar de lucru.'],['harvest-ai','Importă o listă','Confirmă firmele dintr-un fișier.'],['!onboarding-open','Consultă ghidul','Pașii de configurare.']]}
const CROSS={documents:['daily-review','work'],work:['monthly-readiness','documents'],archive:['documents','hub'],bank:['bank-continuity','tracker'],tracker:['partner-aging','receivable-followup-cases'],commercial:['customer-orders','partner-price-lists'], 'customer-orders':['sales-pickpack','sales-delivery-match'], 'sales-pickpack':['customer-orders','sales-delivery-match'], 'sales-delivery-match':['customer-orders','sales-rma'], 'stock-work':['stock-counts','stock-replenishment'], 'stock-replenishment':['supplier-quotes','purchase-commitments'], 'procurement-match':['invoice-evidence','stock-work'], 'payroll-monthly-time':['payroll-absence-evidence','payroll-handoff'], 'payroll-variable-evidence':['payroll-handoff','payroll-monthly-time'], 'fiscal-artifact-package':['monthly-quality','archive'], 'monthly-quality':['fiscal-artifact-package','private-client-digest'], 'journal-drafts':['draft-account-activity','draft-trial-balance','journal-bulk-correction'], 'journal-bulk-correction':['journal-drafts','work-month-seal'], 'work-month-seal':['annual-close-dossier','journal-drafts'], 'annual-close-dossier':['work-month-seal','annual-audit-pack'], 'annual-audit-pack':['annual-close-dossier','archive'], 'asset-lifecycle':['asset-inventory','asset-depreciation'], 'asset-inventory':['asset-lifecycle','work-assets'], 'exports':['export-manifest-control','export-import-results']};
export function relatedRoutes(preset,route){const all=WORKSPACE_SECTIONS.flatMap(g=>g.items),curated=presetSections(preset).flatMap(g=>g.items),current=all.find(i=>i[0]===route);if(!current)return [];const group=WORKSPACE_SECTIONS.find(g=>g.items.includes(current));const ordered=stageGroups(group).flatMap(s=>s.items);const pos=ordered.findIndex(i=>i[0]===route);const ids=[...(Object.hasOwn(CROSS,route)?CROSS[route]:[]),ordered[pos+1]?.[0],ordered[pos-1]?.[0]].filter(x=>x&&x!==route&&!x.startsWith('!'));const map=new Map(curated.map(i=>[i[0],i]));return [...new Set(ids)].map(x=>map.get(x)).filter(Boolean).slice(0,3)}

