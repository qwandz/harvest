// A small, presentation-only everyday map. The full catalogue is authoritative.
import {WORKSPACE_SECTIONS,routeAction} from './workspace-navigation.js';
import {normalizePreset} from './workspace-presets.js';
const itemByRoute=new Map(WORKSPACE_SECTIONS.flatMap(g=>g.items).map(i=>[i[0],i]));
itemByRoute.set('accountant-control',['accountant-control','check','Centrul de control contabil','Vezi prioritățile și dovezile disponibile pe firme.']);
const topic=(id,title,description,routes)=>({id:'topic-'+id,title,description,routes:routes.split(' ')});
const make=(id,title,short,icon,description,topics)=>({id:'focus-'+id,title,short,icon,description,topics});
const clients=make('clients','Clienți și documente','Clienți','users','Adaugă firme, primește acte și comunică.',[
 topic('portfolio','Portofoliu','Adaugă și organizează firmele.','clients harvest-ai prospect-intake'),
 topic('documents','Acte primite','Încarcă, verifică și găsește documentele.','document-intake documents mail-inbox archive'),
 topic('communication','Comunicare','Conversații și solicitări adresate clienților.','hub private-client-digest')]);
const work=make('work','Lucru și termene','Lucru','calendar','Organizează activitatea, termenele și predările.',[
 topic('today','Ce fac azi?','Vezi prioritățile și acțiunile restante.','accountant-control daily-review accountant-activity !reminders-open'),
 topic('month','Dosarul lunii','Urmărește documentele și obligațiile declarate.','work monthly-readiness fiscal-dossier declaration-queue'),
 topic('close','Închidere și pregătire anuală','Sigilează ciornele, revizuiește dovezile și descarcă pachetul privat.','work-month-seal annual-close-dossier annual-audit-pack'),
 topic('team','Echipă și proiecte','Organizează sarcinile și timpul.','practice-projects team-task-responsibilities practice-worklog')]);
const money=make('money','Evidență și bani','Bani','bank','Consultă facturile, banca și evidențele de lucru.',[
 topic('bank','Bancă și scadențe','Importă extrase și urmărește valorile rămase.','bank tracker partner-aging'),
 topic('accounting','Pregătire contabilă','Construiește ciorne și verifică dovezi.','work-accounts journal-drafts journal-bulk-correction draft-trial-balance'),
 topic('reports','Rapoarte și controale','Verifică sursele și situațiile interne.','invoice-evidence management fiscal-artifact-package'),
 topic('sales','Vânzări și stocuri','Pregătește activitatea comercială.','commercial customer-orders stock-work')]);
const growth=make('growth','Dezvoltare','Dezvoltare','search','Explorează oportunități și organizează serviciile.',[
 topic('opportunities','Oportunități','Urmărește surse publice și finanțări.','grant-finder grant-reviews fiscal-news'),
 topic('services','Servicii și contracte','Verifică angajamentele și onorariile declarate.','activity-tariff-annex engagement-evidence practice-fees')]);
const settings=make('settings','Setări și instrumente','Mai mult','settings','Configurează spațiul, accesul și legăturile autorizate.',[
 topic('access','Acces și siguranță','Gestionează echipa, sesiunile și auditul.','!team-manager !account-security audit'),
 topic('connections','Conexiuni și export','Configurează furnizorii autorizați și exporturi.','connections connectors exports'),
 topic('setup','Ghid și migrare','Configurează cabinetul și clasifică fișierele.','!onboarding-open harvest-migration historical-staging')]);
const lawWork=make('work',work.title,work.short,work.icon,work.description,[
 topic('today','Ce fac azi?','Consultă acțiunile și termenele introduse manual.','daily-review accountant-activity !reminders-open'),
 topic('month','Sarcini și dosare','Organizează sarcini și documente lunare.','work practice-runbook'),
 topic('team','Echipă și proiecte','Organizează proiecte, timp și responsabilități.','practice-projects practice-worklog team-task-responsibilities')]);
const lawMoney=make('money','Evidență financiară','Bani','bank','Urmărește sume declarate, estimări și rapoarte interne.',[
 topic('bank','Bancă și scadențe','Extrase și sumă rămasă declarată.','bank tracker partner-aging'),
 topic('accounting','Estimări și contracte','Ciorne comerciale și onorarii interne.','commercial cost-centres'),
 topic('reports','Situații interne','Rapoarte și observații declarate.','management cashbook')]);
const businessWork=make('work',work.title,work.short,work.icon,work.description,[
 topic('today','Ce fac azi?','Consultă prioritățile și termenele salvate.','daily-review accountant-activity !reminders-open'),
 topic('month','Dosare și sarcini','Organizează actele și activitățile lunare.','work monthly-readiness'),
 topic('team','Echipă și proiecte','Organizează proiecte și responsabilități.','practice-projects team-task-responsibilities practice-worklog')]);
const businessMoney=make('money','Afacere și bani','Bani','bank','Planifică activitatea comercială, gestiunea și sumele.',[
 topic('sales','Vânzări și comenzi','Pregătește estimări, prețuri și comenzi de lucru.','commercial partner-price-lists customer-orders'),
 topic('stock','Stocuri și achiziții','Verifică gestiunea, inventarul și cumpărările.','stock-work stock-counts purchase-commitments'),
 topic('bank','Bancă și scadențe','Extrase și sume urmărite, fără plăți automate.','bank tracker cash-forecast'),
 topic('reports','Situații și rapoarte','Consultă facturile și situațiile interne.','invoice-evidence management')]);
const PRESETS={accountant:[work,clients,money,growth,settings],law:[clients,lawWork,lawMoney,growth,settings],business:[businessMoney,clients,businessWork,growth,settings]};
const MAP={'space-documents':'clients','space-payroll-prep':'work','space-clients':'clients','space-projects-quality':'work','space-finance':'money','space-commerce-control':'money','space-finance-planning':'money','space-accounting':'money','space-stock-assets':'money','space-procurement':'money','space-taxi':'work','space-intelligence':'growth','space-integrations':'settings'};
export function everydaySections(preset){return PRESETS[normalizePreset(preset)].map(s=>({...s,topics:s.topics.map(t=>({...t,items:t.routes.map(r=>itemByRoute.get(r))}))}))}
export function everydayDestination(preset,page){for(const section of everydaySections(preset)){if(section.id===page)return {section};for(const topic of section.topics)if(topic.id===page)return {section,topic}}return null}
export function everydayParent(preset,page){
 const sections=everydaySections(preset),direct=everydayDestination(preset,page);if(direct)return direct;
 for(const section of sections)for(const topic of section.topics)if(topic.routes.includes(page))return {section,topic};
 const group=WORKSPACE_SECTIONS.find(g=>g.id===page||g.items.some(i=>i[0]===page));
 return group?{section:sections.find(s=>s.id==='focus-'+MAP[group.id])}:null;
}
// The client workspace is the directory itself; legacy links resolve there.
export const canonicalEverydayRoute=route=>['focus-clients','topic-portfolio','topic-documents','topic-communication'].includes(route)?'clients':route;
export function clientWorkspaceItems(preset){return everydaySections(preset).find(s=>s.id==='focus-clients').topics.flatMap(t=>t.items).filter(i=>i[0]!=='clients')}
export function everydayNav(preset){return [['home','home','Acasă'],['connections','plug','Conexiuni'],...everydaySections(preset).map(s=>[canonicalEverydayRoute(s.id),s.icon,s.title])]}
export const isEverydayPage=(p,id)=>!!everydayDestination(p,id);
export function everydayLabel(p,id){const found=everydayDestination(p,id);return found?.topic?.title||found?.section?.title||''}

