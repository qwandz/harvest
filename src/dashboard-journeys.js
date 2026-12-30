// Navigation aids only. No calculated status, automatic confirmation, or
// contextualized mutations. All links resolve to the original tools.
import {WORKSPACE_SECTIONS,routeAction} from './workspace-navigation.js';
const entries=WORKSPACE_SECTIONS.flatMap(g=>g.items.map(item=>[item[0],{id:g.id,group:g.title,title:item[2],icon:item[1],description:item[3]}]));
export const JOURNEY_CATALOG=new Map(entries);
JOURNEY_CATALOG.set('accountant-control',{id:'space-documents',group:'Documente și lună',title:'Centrul de control contabil',icon:'check'});
// Each instruction describes a real screen operation or input. Related links
// are explicit, not generated from arbitrary adjacent list positions.
const rules=`
accountant-control|Alege firma ori toate firmele și luna pentru a vedea ce necesită atenție.|Verifică întâi acțiunile restante; deschide dosarul sursă.|daily-review
mail-inbox|Alege o firmă și deschide mesajul sau fișierul EML.|Selectează atașamentele potrivite și clasează-le pentru verificare.|documents
supplier-gap-suggestions|Alege firma și luna; consultă furnizorii observați anterior.|Confirmă manual dacă lipsește un act; nu se creează solicitări automat.|work
accountant-activity|Alege ziua și deschide firma sau acțiunea care te interesează.|Consultă documentul exact folosind legătura din istoric.|clients
daily-review|Consultă prioritatea zilei și deschide elementul care necesită atenție.|Verifică documentul sau solicitarea în ecranul său; revino la listă.|work
document-intake|Alege firma, luna și tipul actelor înainte de a fotografia sau încărca.|Trimite lotul la verificare, apoi deschide documentele primite.|documents
documents|Alege firma și verifică actele primite; începe cu cele neaprobate.|Compară datele cu originalul, confirmă, apoi pregătește exportul dorit.|exports
work-month-seal|Alege firma și luna ciornelor revizuite.|Verifică lista, amprenta și toate dovezile înainte de sigilare.|annual-close-dossier
annual-close-dossier|Alege firma și anul pentru care pregătești dosarul.|Revizuiește sigiliile și dovezile din cele douăsprezece luni.|annual-audit-pack
annual-audit-pack|Alege firma și anul și verifică sigiliile și originalele selectate.|Descarcă pachetul privat după verificarea referințelor.|archive
monthly-readiness|Alege luna contabilă și deschide firma cu prioritate.|Urmărește solicitările, documentele și declarațiile pe dosar.|work
work|Alege luna; deschide firma pentru a lucra la sarcinile și solicitările ei.|Confirmă sarcinile numai după verificare; termenele sunt cele salvate.|monthly-readiness
z-evidence|Alege firma și luna rapoartelor Z.|Deschide zilele cu date observate sau semnalate și verifică originalele.|taxi-desk
fiscal-account-comparison|Alege firma, perioada și valorile independente de referință.|Verifică diferențele dintre valorile declarate și locale.|fiscal-dossier
spv-authority-register|Alege firma și consemnează notificarea sau mandatul observat.|Leagă dovezile și verifică datele; mandatul nu este modificat la ANAF.|fiscal-dossier
fiscal-dossier|Alege firma și perioada și identifică declarația necesară.|Verifică versiunea, fișierele și constatările din dosar înainte de predare.|declaration-work
declaration-queue|Filtrează firma, perioada sau starea declarațiilor salvate.|Deschide fișa care necesită recipisă, corectură ori urmărire.|declaration-work
declaration-profiles|Alege firma și verifică aplicabilitatea și periodicitatea.|Pregătește fișa confirmată pentru perioada dorită.|declaration-work
efactura-local-audit|Alege firma, perioada și factura cu XML disponibil.|Compară originalul UBL cu câmpurile revizuite.|fiscal-dossier
fiscal-artifact-package|Alege firma și perioada și bifează artefactele existente.|Verifică proveniența și pregătește pachetul privat.|archive
saft-source|Alege firma și fișa D406 existentă, apoi XML-ul asociat.|Verifică structura și consemnează observațiile validatorului extern.|fiscal-dossier
declaration-work|Alege firma și perioada, apoi deschide sau adaugă fișa declarației.|Consemnează depunerea și recipisa observată, fără transmitere automată.|declaration-queue
document-security-review|Alege firma și documentul de analizat.|Consemnează constatarea externă și decizia; nu este scanare de securitate.|documents
archive|Caută firma, perioada sau documentul verificat.|Deschide originalul sau descarcă dosarul pentru selecția aleasă.|documents
!reminders-open|Alege firma și fereastra calendarului.|Deschide obligația ori sarcina cu termen salvat.|work
payroll-employees|Alege firma și creează referința pseudonimă, fără CNP.|Verifică datele declarate înainte de pontaj.|payroll-monthly-time
payroll-monthly-time|Alege firma, luna și referința de personal.|Consemnează minutele efective declarate și absențele.|payroll-absence-evidence
payroll-absence-evidence|Alege firma și perioada cu pontaj salvat.|Compară absențele declarate cu pontajul; nu calcula drepturi legale.|payroll-handoff
payroll-variable-evidence|Alege firma, luna și elementele salariale declarate.|Verifică fotografia pe categorii; nu se calculează salariul.|payroll-handoff
payroll-handoff|Alege firma și perioada cu sursele de personal pregătite.|Revizuiește excepțiile și confirmă dosarul privat de predare.|payroll-monthly-time
clients|Caută firma după nume sau CUI și deschide dosarul ei.|Continuă direct cu documente, mesaje sau sarcinile lunii.|documents
prospect-intake|Adaugă sau deschide prospectul și notează solicitarea.|Consemnează următoarea revenire; nu se contactează automat nimeni.|clients
activity-tariff-annex|Alege firma și perioada, apoi tariful declarat.|Compară estimarea cu numărul documentelor eligibile.|practice-fees
engagement-evidence|Alege firma și referința contractului verificat.|Notează datele și dovezile; confirmă numai ce ai observat.|practice-runbook
practice-runbook|Alege firma și instrucțiunile de lucru.|Salvează sursele și versiunile pentru predare internă.|practice-worklog
practice-fees|Alege firma și luna, apoi notează sumele declarate.|Verifică onorariile separat de facturile clientului.|practice-worklog
contract-renewal-decisions|Alege contractul și data de lucru explicită.|Consemnează decizia de reînnoire fără prelungire automată.|engagement-evidence
practice-worklog|Alege firma și luna; selectează serviciul sau timpul declarat.|Urmărește planul și estimările interne.|practice-fees
harvest-ai|Încarcă lista de firme și verifică sugestiile de mapare.|Confirmă doar rândurile și datele pe care le-ai verificat.|clients
harvest-migration|Selectează exporturile și clasifică tabelele local.|Verifică referințele; confirmă doar importul firmelor potrivite.|historical-staging
opening-items-migration|Alege firma și lotul cu poziții deschise la migrare.|Compară soldurile pe partener, sens și monedă.|historical-ledger
historical-ledger|Alege firma și perioada sursei istorice.|Compară solduri și mișcări declarate fără postare contabilă.|historical-staging
historical-staging|Alege firma și adaugă referințele istorice verificate.|Păstrează proveniența și revizuiește fiecare înregistrare.|historical-ledger
private-client-digest|Alege firma și luna; selectează rapoartele și obligațiile.|Verifică digestul privat; publicarea este separată.|hub
hub|Deschide firma și conversația sau materialul vizat.|Scrie și confirmă mesajul, raportul ori obligația pe care o trimiți.|clients
!onboarding-open|Urmează ghidul de configurare a cabinetului.|Adaugă firmele și verifică conexiunile necesare.|clients
team-firm-responsibilities|Alege firma și membrii care au deja acces.|Salvează responsabilul principal și rezerva fără a schimba accesul.|team-task-responsibilities
owner-task-timer|Alege firma și sarcina existentă.|Pornește și oprește explicit intervalul; verifică istoricul.|practice-worklog
team-task-responsibilities|Alege firma și sarcina, apoi responsabilul.|Confirmă responsabilitatea, nu permisiunile sau starea sarcinii.|team-capacity
team-capacity|Alege perioada și echipa sau firma relevantă.|Compară minutele planificate cu sarcinile repartizate.|team-handover
team-handover|Alege firma și predarea planificată.|Verifică acoperirea și responsabilitățile înainte de confirmare.|team-firm-responsibilities
practice-projects|Alege firma și proiectul de lucru.|Definește obiectivul și deschide pașii sau bugetul proiectului.|practice-milestones
practice-milestones|Alege proiectul și modelul de pași.|Previzualizează și confirmă datele explicite ale jaloanelor.|project-budget
project-budget|Alege proiectul și datele planului comparabil.|Verifică minutele selectate și costurile declarate.|practice-projects
monthly-quality|Alege firma și luna, apoi criteriile și sursele relevante.|Consemnează verificarea privată fără certificare fiscală.|fiscal-artifact-package
bank-expected-accounts|Alege firma și conturile bancare declarate.|Consultă intervalele observate în extrasele existente.|bank-continuity
bank-statement-controls|Alege extrasul și introdu soldurile independente declarate.|Compară rulajele și diferențele; nu confirma soldul oficial.|bank-row-review
bank-continuity|Alege firma, contul și intervalul extraselor.|Consultă suprapunerile și golurile observate.|bank-statement-controls
bank-row-review|Alege extrasul și tranzacția nealocată.|Consemnează decizia de verificare fără alocarea plății.|bank
bank|Alege firma și importă sau deschide extrasul.|Compară tranzacțiile cu documentele înainte de asociere.|bank-continuity
pfa-classified-evidence|Alege firma, luna și sursele fiecărei încasări sau plăți.|Verifică clasificarea și explicația; fără calcul de deductibilitate.|cashbook
cashbook|Alege firma, luna și soldul inițial declarat.|Consemnează intrările, ieșirile și corecțiile pe documente.|management
advance-settlement|Alege firma și avansul de justificat.|Compară dovezile și restituirile declarate; nu executa plăți.|cashbook
payment-instrument-evidence|Alege firma și referința cecului sau biletului la ordin.|Notează suma, datele și rezultatul observat, fără emitere.|tracker
tracker|Alege firma și moneda pentru scadențe și sume rămase.|Deschide partenerul sau cazul de urmărire pentru detalii.|partner-aging
counterparties|Alege firma și partenerul documentat în facturi.|Consultă documentele sau situația scadențelor pe monedă.|partner-aging
receivable-followup-cases|Alege firma, factura eligibilă și cazul de urmărire.|Notează promisiunea, disputa ori acțiunea declarată.|tracker
partner-aging|Alege firma, partenerul și moneda.|Compară scadențele și diferențele înainte de reconciliere.|tracker
management|Alege firma, perioada și moneda pentru raport.|Verifică situațiile interne și descarcă CSV pentru selecția aleasă.|invoice-evidence
invoice-evidence|Alege firma, perioada și tipul facturilor.|Compară baza, TVA și totalul înscris; inspectează excepțiile.|management
sales-delivery-match|Alege firma, livrarea observată și factura aprobată.|Compară explicit cantitățile și liniile, fără postare.|sales-rma
sales-pickpack|Alege firma și poziția comenzii de lucru.|Notează cantitățile observate și diferențele, fără rezervare.|sales-delivery-match
sales-rma|Alege firma și evenimentul de retur eligibil.|Consemnează inspecția fără credit note, stoc sau rambursare.|sales-delivery-match
courier-settlements|Alege firma și borderoul CSV al curierului.|Verifică rambursurile, comisioanele și ajustările declarate.|settlement-bank-compare
marketplace-settlements|Alege firma și decontul CSV marketplace.|Verifică brutul, comisionul și restituirile declarate.|settlement-bank-compare
settlement-bank-compare|Alege decontul și pozițiile bancare eligibile.|Compară exact sumele înainte de revizuirea excepțiilor.|settlement-exception-review
settlement-exception-review|Alege decontul comparat și excepția observată.|Consemnează decizia privată și dovezile fără confirmarea plății.|settlement-bank-compare
retail-tender-review|Alege firma și raportul Z standard aprobat.|Compară încasările declarate pe numerar, card și altele.|z-evidence
invoice-installments|Alege firma și factura urmărită.|Verifică datele și sumele tranșelor planificate.|cash-forecast
cash-forecast|Alege firma, moneda și perioada scenariului.|Introdu soldul și fluxurile planificate; verifică diferențele.|invoice-installments
fx-close-evidence|Alege firma, perioada și pozițiile valutare declarate.|Compară cursurile și valorile RON fără reevaluare oficială.|fx-review
fx-review|Alege firma și valorile comparabile în valută.|Introdu cursul confirmat manual și verifică diferența.|fx-close-evidence
payment-proposals|Alege firma și facturile eligibile.|Confirmă sumele propuse pentru verificare, fără ordin de plată.|tracker
balance-confirmation|Alege firma, partenerul și facturile eligibile.|Compară soldul confirmat extern cu suma documentată.|partner-aging
commercial-occurrence-reviews|Alege firma și contractul cu recurență existentă.|Consemnează apariția revizuită, renunțată sau ratată.|commercial
commercial-meter-worksheets|Alege firma, contractul și indicii declarați.|Compară consumul și tariful cu sursele independente.|commercial
commercial|Alege firma și ciorna comercială, catalogul sau contractul.|Verifică articolele și datele; nu se emite factură fiscală.|customer-orders
customer-orders|Alege firma și creează comanda de lucru.|Consemnează progresul declarat înainte de observațiile de livrare.|sales-pickpack
partner-price-lists|Alege firma, partenerul și articolul cu valabilitate.|Verifică prețul și simularea exactă a reducerii.|commercial
annual-centre-budget|Alege firma, centrul ori proiectul și intervalul pe luni.|Compară planul cu realizările declarate.|cost-centres
cost-centres|Alege firma, luna și centrul de cost.|Consemnează bugetul și cheltuielile declarate pentru comparație.|annual-centre-budget
deferred-schedules|Alege firma, direcția și moneda repartizării.|Verifică planul lunar estimativ și istoricul.|journal-drafts
work-accounts|Alege firma și definește conturile interne utilizate.|Revizuiește lista de lucru înainte de a crea note.|journal-drafts
journal-bulk-correction|Alege firma, contul și maximum douăzeci de ciorne nepostate.|Previzualizează schimbarea și confirmă explicit înainte de aplicare.|journal-drafts
journal-drafts|Alege firma, perioada și conturile ciornei contabile.|Verifică echilibrul debit-credit și salvează ciorna.|draft-trial-balance
draft-report-views|Alege firma și selecția conturilor sau filtrul literal.|Salvează vederea pentru a o reutiliza fără postare.|draft-trial-balance
current-account-rollforward|Alege firma, contul și perioada ciornelor.|Compară rulajul cu soldurile inițiale și finale declarate.|draft-account-activity
draft-account-activity|Alege firma, perioada și contul din instantaneul ciornelor.|Consultă mișcarea cumulată și urmărește sursa.|draft-trial-balance
draft-trial-balance|Alege firma și perioada ciornelor salvate.|Verifică totalurile debit-credit; nu este balanță oficială.|work-month-seal
work-assets|Alege firma și fișa bunului sau vehiculului.|Verifică datele și termenele de service sau inspecție.|asset-lifecycle
asset-lifecycle|Alege firma și bunul existent.|Consemnează modernizarea, suspendarea ori ieșirea declarată.|asset-inventory
asset-inventory|Alege firma și inventarul bunurilor active.|Compară starea fizică și locul observat; verifică fotografia.|asset-custody
asset-custody|Alege firma și bunul care își schimbă locul sau custodia.|Consemnează predarea și responsabilitatea declarată.|work-assets
vehicle-fuel|Alege firma, vehiculul și observația de kilometraj.|Consemnează consumul cu date complete și comparabile.|work-assets
asset-depreciation|Alege firma și bunul, costul și datele declarate.|Verifică proiecția lunară fără efect fiscal.|asset-lifecycle
stock-work|Alege firma și gestiunea sau articolul de lucru.|Verifică articolele și pragurile înainte de inventar.|stock-counts
stock-counts|Alege firma, gestiunea și fotografia inventarului.|Introdu cantitățile faptice și verifică diferențele.|stock-replenishment
stock-replenishment|Alege firma și gestiunea cu praguri stabilite.|Consultă lipsurile și propunerile înainte de achiziție.|supplier-quotes
stock-lots|Alege firma, gestiunea și articolul din lot.|Consemnează sursa și data de expirare observată.|stock-counts
stock-landed-cost|Alege firma și pozițiile de cost declarate.|Verifică repartizarea exactă, fără evaluarea oficială a stocului.|stock-work
production-variance-evidence|Alege firma și rețeta sau producția observată.|Compară consumul și rezultatul cu planul, fără execuție.|stock-recipes
product-contribution-evidence|Alege firma și poziția de produs eligibilă.|Compară netul înscris cu costul direct comparabil declarat.|production-variance-evidence
stock-recipes|Alege firma și articolul sau rețeta reutilizabilă.|Verifică materialele și cantitățile simulate, fără consum efectiv.|production-variance-evidence
supplier-quotes|Alege firma, articolul, cantitatea și moneda comparabile.|Compară ofertele eligibile înainte de angajament.|purchase-commitments
purchase-commitments|Alege firma și oferta sau planul de cumpărare.|Verifică termenul și sursa înainte de salvarea angajamentului.|purchase-receipts
purchase-receipts|Alege firma și angajamentul existent.|Consemnează cantitățile acceptate, respinse și rămase.|procurement-match
procurement-match|Alege firma, achiziția, recepția și factura verificată.|Compară diferențele fără postare sau plată.|invoice-evidence
taxi-desk|Alege firma și luna pentru dosarul taxi.|Verifică rapoartele Z, vehiculele și dovezile necesare.|z-evidence
fiscal-news|Alege articolul relevant și verifică data și sursa originală.|Separă noutatea de obligațiile confirmate în dosarul firmei.|grant-finder
grant-finder|Caută oportunitatea în sursele oficiale și verifică termenul.|Deschide analiza pentru firma interesată, fără promisiuni de eligibilitate.|grant-reviews
grant-reviews|Alege firma și oportunitatea de analizat.|Verifică cerințele și dovezile înainte de a pregăti dosarul privat.|grant-finder
connections|Alege serviciul și verifică starea conexiunii.|Urmează autorizarea și verificarea pe firmă numai când ai acces.|anaf
sorted-cabinet|Alege firma și conexiunea Sorted autorizată.|Consultă instantaneele verificate de stoc și sursa.|stock-work
connectors|Alege furnizorul software și firma autorizată.|Verifică datele disponibile sau cererea de integrare.|connections
anaf|Verifică autorizarea certificatului și selectează firma eligibilă.|Preia facturile; confirmă datele după verificare.|documents
export-manifest-control|Alege firma și pachetul XML deja exportat.|Compară originalul și identitățile salvate înainte de rezultat.|export-import-results
export-import-results|Alege firma și exportul pentru care ai rezultatul SAGA.|Consemnează manual rezultatul pe identități, fără confirmare automată.|export-manifest-control
exports|Verifică ediția SAGA, alege firma și perioada exportului.|Pregătește lotul eligibil; verifică pachetul înainte de import.|export-manifest-control
recovery-integrity|Alege referința sau sursa de stocare de verificat.|Consultă forma și metadatele, fără operațiune de restaurare.|audit
audit|Alege perioada și caută acțiunea cabinetului.|Deschide sursa dacă ai nevoie de contextul exact.|accountant-activity
!team-manager|Alege colaboratorul sau invitația și verifică firmele atribuite.|Confirmă explicit acordarea sau revocarea accesului.|!account-security
!account-security|Consultă parola, configurarea 2FA și sesiunile active.|Confirmă numai schimbarea de securitate pe care o dorești.|!team-manager
`.trim().split('\n').map(x=>x.split('|'));
export const ROUTE_GUIDANCE=Object.freeze(Object.fromEntries(rules.map(([route,start,finish,next])=>[route,Object.freeze({start,finish,next})])));
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export function journeyGuide(route,ic=()=>'',{back='',backLabel='',firm='',firmName=''}={}){
 const current=JOURNEY_CATALOG.get(route),base=ROUTE_GUIDANCE[route],guide=route==='clients'&&firm&&firmName?{...base,start:'Alege Documente pentru verificare, Lunar pentru termene sau Mesaje pentru conversație.',finish:'Deschide conexiunile firmei sau pregătește exportul pentru aceeași firmă.'}:base;
 if(!current||!guide)return '';
 const companion=JOURNEY_CATALOG.get(guide.next);
 const firmLink=firm&&firmName?'<a class="ux-firm-context" href="#view=clients&amp;firm='+esc(encodeURIComponent(firm))+'">'+ic('users')+'<span>'+esc(firmName)+'</span></a>':'';
 const backLink=back?'<button type="button" class="ux-guide-back" data-act="'+esc(routeAction(back))+'">'+ic('arrow')+'<span>'+esc(backLabel)+'</span></button>':'';
 return '<section class="ux-journey-bar" aria-label="Ghid de lucru"><div class="ux-journey-context">'+backLink+firmLink+'<span class="ux-journey-group">'+esc(current.group)+'</span></div><div class="ux-journey-next"><span class="ux-journey-dot" aria-hidden="true"></span><p><strong>Acum:</strong> '+esc(guide.start)+'</p><details class="ux-journey-details"><summary>Pașii de lucru</summary><div class="ux-journey-help"><ol><li><strong>Începe aici</strong><span>'+esc(guide.start)+'</span></li><li><strong>Verifică înainte de finalizare</strong><span>'+esc(guide.finish)+'</span></li></ol>'+(companion?'<button type="button" class="ux-next-link" data-act="'+esc(routeAction(guide.next))+'">'+ic(companion.icon)+'<span>Continuă cu '+esc(companion.title)+'</span>'+ic('arrow')+'</button>':'')+'<p>La trecerea în alt instrument, reconfirmă firma și perioada. Nu se transferă date sau aprobări automat.</p></div></details></div></section>';
}
// Human-readable route coverage, also exported into the audit document.
export function routeAudit(){return [...JOURNEY_CATALOG].map(([route,metadata])=>({route,...metadata,...ROUTE_GUIDANCE[route]}))}
export function taskGroupHTML(topic,ic,{index=0,lead=false}={}){
 const links=topic.items.filter(Boolean).map(([route,icon,label,detail])=>'<button type="button" class="ux-task-link" data-act="'+esc(routeAction(route))+'"><span class="ux-task-icon">'+ic(icon)+'</span><span><strong>'+esc(label)+'</strong><small>'+esc(ROUTE_GUIDANCE[route]?.start||detail)+'</small></span>'+ic('arrow')+'</button>').join('');
 return '<section class="ux-task-group'+(lead?' ux-task-group--lead':'')+'"><header><span class="ux-topic-num">'+String(index+1).padStart(2,'0')+'</span><div><h2>'+esc(topic.title)+'</h2><p>'+esc(topic.description)+'</p></div></header><div class="ux-task-links">'+links+'</div></section>';
}
