// Centrul de control: read-only projection of source-backed local evidence.
import {accountingDay,validPeriod,validDueDate} from './workflow.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const count=v=>Number.isSafeInteger(v)&&v>=0;
const nr=v=>count(v)?v.toLocaleString('ro-RO'):'—';
const positive=(r,k)=>count(r[k])&&r[k]>0;
const sum=(r,keys)=>keys.reduce((n,k)=>n+(count(r[k])?r[k]:0),0);
const CORE=['tasks_total','tasks_done','tasks_open','requests_waiting','requests_received','docs_total','docs_review','docs_invalid','docs_rejected','docs_verified','unassigned_docs','decl_total','decl_open','decl_receipt','decl_problem','decl_confirmed','decl_not_required','profiles_total','profiles_required','profiles_unknown','profiles_not_required','profiles_with_record','profiles_stale','profiles_disagree','profile_missing','deadline_overdue','deadline_today','deadline_week','unread_messages'];
export const CONTROL_PAGE_SIZE=12;
export const CONTROL_CATEGORIES=Object.freeze({
 urgent:{label:'Date / termene de verificat',short:'Date sau termene',detail:'Corecturi, dovezi cu probleme ori termene salvate depășite.'},
 work:{label:'Lucru deschis',short:'De urmărit',detail:'Sarcini, documente, fișe sau mesaje de urmărit.'},
 coverage:{label:'Evidență de completat',short:'Date incomplete',detail:'Lipsesc fișe, clarificări sau informații locale.'},
 clear:{label:'Fără semnale active salvate',short:'Fără semnale',detail:'Nu certifică închiderea lunii sau conformitatea.'}
});
const order=Object.keys(CONTROL_CATEGORIES);
const SOURCE_LABELS={task:'Sarcină',declaration:'Fișă declarație',obligation:'Obligație salvată'};
const ACTIONS=new Set(['mail-inbox','practice-fees','efactura-local-audit','fiscal-artifact-package','bank-continuity','payroll-handoff','team-firm-responsibilities','team-task-responsibilities','recovery-integrity','saft-source','historical-ledger','quality','prepare','work','profiles','declarations','documents','messages','task','declaration','obligation','daily','monthly','queue','clients','upload','unassigned','anaf','import','focus-deadlines','z','bank','payroll']);
const EVIDENCE=['docs_invalid','docs_rejected','decl_problem'];
const WORK=['tasks_open','requests_waiting','requests_received','docs_review','decl_open','decl_receipt','deadline_today','deadline_week','unread_messages'];
export function controlAttention(r){
 if(sum(r,EVIDENCE)>0||positive(r,'deadline_overdue')||r.anaf_check_state==='failed')return 'urgent';
 if(sum(r,WORK)>0||r.packet_status==='draft'||positive(r,'z_review')||positive(r,'bank_review'))return 'work';
 // Empty local collections, old profiles and unknown-date documents are
 // coverage uncertainty, never a claim that legal obligations do not exist.
 if(r.packet_status!=='submitted'||!r.tasks_total||!r.docs_total||!r.profiles_total||positive(r,'profiles_unknown')||positive(r,'profiles_stale')||positive(r,'profiles_disagree')||positive(r,'profile_missing')||positive(r,'unassigned_docs')||(!r.decl_total&&r.profiles_not_required!==r.profiles_total))return 'coverage';
 return 'clear';
}
export function controlRows(rows,status='all'){
 return rows.filter(r=>status==='all'||controlAttention(r)===status).slice().sort((a,b)=>order.indexOf(controlAttention(a))-order.indexOf(controlAttention(b))||b.deadline_overdue-a.deadline_overdue||sum(b,EVIDENCE)-sum(a,EVIDENCE)||b.deadline_today-a.deadline_today||sum(b,WORK)-sum(a,WORK)||a.name.localeCompare(b.name,'ro')||a.id.localeCompare(b.id));
}
export function controlCategoryCounts(rows){const c={urgent:0,work:0,coverage:0,clear:0};for(const r of rows)c[controlAttention(r)]++;return c;}
const packetLabel=s=>s==='submitted'?'Confirmare client salvată':s==='draft'?'Dosar în lucru':'Dosar nesalvat';
const actionData=(kind,client='',period='',id='')=>({kind,client,period,id});
const act=(kind,label,client='',period='',id='',extra='')=>'<button type="button" class="cc-action '+(extra||'btn secondary small')+'" data-cc-kind="'+esc(kind)+'" data-cc-client="'+esc(client)+'" data-cc-period="'+esc(period)+'" data-cc-id="'+esc(id)+'">'+esc(label)+'</button>';
const dueAction=d=>({...actionData(d.source,d.client_id,validPeriod(d.period)?d.period:'',d.id),label:'Deschide sursa',title:d.title,detail:d.client_name+' · '+SOURCE_LABELS[d.source]+' · termen salvat '+d.due_date});
const dueSort=(a,b)=>a.due_date.localeCompare(b.due_date)||a.client_name.localeCompare(b.client_name,'ro')||a.title.localeCompare(b.title,'ro')||a.id.localeCompare(b.id);
function firmAction(r,period){
 const withFirm=(kind,label,title,detail)=>({...actionData(kind,r.id,period),label,title:r.name+' · '+title,detail});
 if(positive(r,'docs_invalid')||positive(r,'docs_rejected'))return withFirm('documents','Verifică documentele','Documente de verificat',nr(r.docs_invalid)+' cu date indisponibile · '+nr(r.docs_rejected)+' cu corecturi în evidență.');
 if(positive(r,'decl_problem'))return withFirm('declarations','Deschide declarațiile','Dovezi de verificat',nr(r.decl_problem)+' fișe cu probleme în evidența locală.');
 if(positive(r,'deadline_overdue')||positive(r,'deadline_today')||positive(r,'deadline_week'))return withFirm('focus-deadlines','Termenele firmei','Termene salvate de urmărit','Deschide lista de termene a firmei pentru toate perioadele, fără deducerea termenelor legale.');
 if(r.anaf_check_state==='failed')return withFirm('anaf','Consultă ANAF','Ultima verificare necesită atenție','Rezultatul salvat al verificării este nereușit. Nu se efectuează o verificare nouă.');
 if(positive(r,'docs_review'))return withFirm('documents','Verifică documentele','Documente primite de verificat',nr(r.docs_review)+' documente în evidența lunii.');
 if(positive(r,'decl_receipt')||positive(r,'decl_open'))return withFirm('declarations','Deschide fișele','Declarații de urmărit','Consultă fișele locale și recipisele salvate.');
 if(positive(r,'unread_messages'))return withFirm('messages','Deschide mesajele','Conversație de urmărit',nr(r.unread_messages)+' mesaje necitite în evidență.');
 if(positive(r,'requests_waiting')||positive(r,'requests_received')||positive(r,'tasks_open')||r.packet_status==='draft')return withFirm('work','Deschide dosarul','Lucru în curs','Consultă sarcinile, solicitările și dosarul salvat.');
 if(positive(r,'z_review'))return withFirm('z','Verifică rapoartele Z','Rapoarte Z observate','Documentele Z locale necesită verificare; nu confirmă AMEF.');
 if(positive(r,'bank_review'))return withFirm('bank','Deschide banca','Documente bancare observate','Acte bancare locale de verificat, fără concluzii de reconciliere.');
 if(positive(r,'unassigned_docs'))return withFirm('unassigned','Verifică perioada','Documente cu dată incertă',nr(r.unassigned_docs)+' documente fără lună determinabilă în evidența salvată.');
 if(!r.tasks_total||r.packet_status==='missing')return withFirm('prepare','Previzualizează pregătirea','Evidența lunii de pregătit','Se deschide doar previzualizarea unui model; nimic nu este creat automat.');
 if(!r.profiles_total||positive(r,'profiles_unknown')||positive(r,'profiles_stale')||positive(r,'profiles_disagree')||positive(r,'profile_missing')||(!r.decl_total&&r.profiles_not_required!==r.profiles_total))return withFirm('profiles','Verifică profilurile','Acoperire de clarificat','Verifică aplicabilitatea salvată și fișele lunii. Lipsa unei fișe nu înseamnă termen legal depășit.');
 if(!r.docs_total)return withFirm('upload','Adaugă document','Niciun document salvat în lună','Adaugă manual dacă ai documente relevante; lipsa înregistrărilor nu dovedește lipsa activității.');
 return withFirm('monthly','Consultă luna','Fără semnale active în datele salvate','Consultă evidența; aceasta nu certifică închiderea lunii sau conformitatea.');
}
export function controlPriority(data){
 const rows=controlRows(data.rows),deadlines=data.deadlines.slice().sort(dueSort);
 const overdue=deadlines.find(d=>d.due_date<data.today);if(overdue)return dueAction(overdue);
 const evidence=rows.find(r=>sum(r,EVIDENCE)>0||r.anaf_check_state==='failed');if(evidence)return firmAction(evidence,data.period);
 const today=deadlines.find(d=>d.due_date===data.today);if(today)return dueAction(today);
 if(data.deadline_summary.overdue||data.deadline_summary.today)return {...actionData('daily','',data.period),label:'Deschide biroul zilnic',title:'Termene salvate de urmărit',detail:'Verifică înregistrările sursă. Nu se deduc termene legale.'};
 const future=deadlines.find(d=>d.due_date>data.today);if(future)return dueAction(future);
 if(rows.length)return firmAction(rows[0],data.period);
 return {...actionData('import','',data.period),label:'Importă portofoliul',title:'Nicio firmă în selecție',detail:'Începe prin importul asistat sau adaugă manual o firmă; nu se importă date fără confirmare.'};
}
// Fail closed on incomplete/mismatched data instead of filling missing
// evidence with zero. Optional domain counts remain explicitly unavailable.
export function validateControlCentreResponse(data,period){
 if(!data||data.period!==period||!validPeriod(data.period)||!validDueDate(data.today)||!validDueDate(data.week)||data.week!==new Date(Date.parse(data.today+'T00:00:00Z')+7*86400000).toISOString().slice(0,10)||typeof data.over_limit!=='boolean'||!count(data.limit)||!data.limit||!Array.isArray(data.rows)||!Array.isArray(data.deadlines))return false;
 if(data.over_limit)return data.rows.length===0&&data.deadlines.length===0&&data.deadline_summary===null;
 if(data.rows.length>data.limit||data.deadlines.length>15||!data.deadline_summary||!['overdue','today','week','matched'].every(k=>count(data.deadline_summary[k]))||data.deadline_summary.matched!==data.deadline_summary.overdue+data.deadline_summary.today+data.deadline_summary.week||data.deadlines.length!==Math.min(15,data.deadline_summary.matched))return false;
 const ids=new Set();
 for(const r of data.rows){
  if(!r||typeof r.id!=='string'||!r.id||ids.has(r.id)||typeof r.name!=='string'||typeof r.cui!=='string'||!['missing','draft','submitted'].includes(r.packet_status)||!CORE.every(k=>count(r[k])))return false;
  if(r.tasks_total!==r.tasks_done+r.tasks_open||r.requests_waiting+r.requests_received>r.tasks_open||r.docs_total!==sum(r,['docs_review','docs_invalid','docs_rejected','docs_verified'])||r.decl_total!==sum(r,['decl_open','decl_receipt','decl_problem','decl_confirmed','decl_not_required'])||r.profiles_total!==sum(r,['profiles_required','profiles_unknown','profiles_not_required'])||r.profiles_with_record>r.profiles_total||r.profiles_stale>r.profiles_with_record||r.profiles_disagree>r.profiles_with_record||r.profile_missing>r.profiles_required)return false;
  for(const k of ['anaf_docs','z_docs','z_review','bank_docs','bank_review','d112_records','d112_profiles'])if(r[k]!=null&&!count(r[k]))return false;
  if(['anaf_docs','z_docs','bank_docs'].some(k=>count(r[k])&&r[k]>r.docs_total)||count(r.z_review)&&count(r.z_docs)&&r.z_review>r.z_docs||count(r.bank_review)&&count(r.bank_docs)&&r.bank_review>r.bank_docs||count(r.d112_records)&&r.d112_records>r.decl_total||count(r.d112_profiles)&&r.d112_profiles>r.profiles_total)return false;
  if(r.anaf_check_state!=null&&(typeof r.anaf_check_state!=='string'||r.anaf_check_state.length>80))return false;
  if(r.anaf_checked_at!=null&&typeof r.anaf_checked_at!=='string')return false;
  ids.add(r.id);
 }
 const ds=data.deadline_summary;
 if(ds.overdue!==data.rows.reduce((n,r)=>n+r.deadline_overdue,0)||ds.today!==data.rows.reduce((n,r)=>n+r.deadline_today,0)||ds.week!==data.rows.reduce((n,r)=>n+r.deadline_week,0))return false;
 const deadlineIds=new Set(),shownCounts={overdue:0,today:0,week:0};
 for(const d of data.deadlines){
  if(!d||!Object.hasOwn(SOURCE_LABELS,d.source)||typeof d.id!=='string'||!d.id||!ids.has(d.client_id)||typeof d.client_name!=='string'||typeof d.title!=='string'||!validDueDate(d.due_date)||d.due_date>data.week)return false;
  const k=d.source+'\u0000'+d.id;if(deadlineIds.has(k))return false;deadlineIds.add(k);shownCounts[d.due_date<data.today?'overdue':d.due_date===data.today?'today':'week']++;
 }
 if(Object.keys(shownCounts).some(k=>shownCounts[k]>ds[k]))return false;
 return true;
}
const field=(name,label,element)=>'<div class="field"><label for="cc-'+esc(name)+'">'+esc(label)+'</label>'+element+'</div>';
const options=(pairs,selected)=>pairs.map(([k,v])=>'<option value="'+esc(k)+'"'+(k===selected?' selected':'')+'>'+esc(v)+'</option>').join('');
const metric=(tone,title,value,detail,status)=>'<button type="button" class="cc-metric cc-tone-'+tone+'" data-cc-filter="'+esc(tone)+'" aria-pressed="'+String(status===tone)+'"><span>'+esc(title)+'</span><strong>'+nr(value)+'</strong><small>'+esc(detail)+'</small></button>';
const stat=(label,value)=>'<div class="cc-stat"><strong>'+nr(value)+'</strong><span>'+esc(label)+'</span></div>';
const singular={'date / corecturi':'semnal de verificat','termene depășite':'termen depășit','sarcini deschise':'sarcină deschisă','fișe de urmărit':'fișă de urmărit','mesaje necitite':'mesaj necitit'};
const signal=(label,n,tone='neutral')=>count(n)&&n>0?'<span class="cc-signal cc-signal-'+tone+'">'+nr(n)+' '+esc(n===1?(singular[label]||label):label)+'</span>':'';
const section=(title,body,buttons='')=>'<section class="cc-detail-card"><h4>'+esc(title)+'</h4>'+body+(buttons?'<div class="cc-detail-actions">'+buttons+'</div>':'')+'</section>';
const note=text=>'<p class="cc-note">'+esc(text)+'</p>';
const labels=(pairs)=>'<dl class="cc-detail-pairs">'+pairs.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';
function domains(r,p){
 const ana=r.anaf_check_state==='ok'||r.anaf_check_state==='verified'?'Verificare salvată: rezultat disponibil':r.anaf_check_state==='failed'?'Verificare salvată: nereușită':r.anaf_check_state?'Stare salvată: '+r.anaf_check_state:'Nicio verificare salvată';
 return section('ANAF / e-Factura',labels([['Documente locale din sursă',nr(r.anaf_docs)],['Ultima stare',ana],['Moment salvat (UTC)',r.anaf_checked_at||'Nesalvat']])+note('O verificare salvată nu confirmă acceptarea sau completitudinea SPV.'),act('anaf','Deschide ANAF',r.id,p)+act('efactura-local-audit','Control e-Factura locală',r.id,p))+
 section('Rapoarte Z / AMEF',labels([['Documente Z observate',nr(r.z_docs)],['De verificat în evidență',nr(r.z_review)]])+note('Doar observații locale; nu confirmă transmiterea AMEF sau lipsa obligației.'),act('z','Deschide rapoartele Z',r.id,p))+
 section('Bancă',labels([['Acte bancare observate',nr(r.bank_docs)],['De verificat în evidență',nr(r.bank_review)]])+note('Nu este confirmare de reconciliere sau sold bancar.'),act('bank','Deschide banca',r.id,p)+act('bank-continuity','Continuitatea extraselor',r.id,p))+
 section('D112 / salarizare',labels([['Fișe D112 locale',nr(r.d112_records)],['Profile D112 salvate',nr(r.d112_profiles)]])+note('Nu executăm salarizarea sau transmiterea REGES și nu confirmăm depunerea D112.'),act('payroll','Deschide sursa D112',r.id,p)+act('payroll-handoff','Dosar input salarial',r.id,p));
}
function firmDetails(r,p){
 return '<div class="cc-detail-grid">'+
 section('Documente din luna de lucru',labels([['Total local',nr(r.docs_total)],['Verificate',nr(r.docs_verified)],['În verificare',nr(r.docs_review)],['Date indisponibile',nr(r.docs_invalid)],['Corecturi',nr(r.docs_rejected)],['Fără lună determinabilă',nr(r.unassigned_docs)]])+(!r.docs_total?note('Niciun document salvat pentru lună; nu dovedește lipsa activității.'):'')+(r.unassigned_docs?note('Data sau perioada de încadrare nu este confirmabilă pentru aceste documente.'):''),
 act('documents','Documentele lunii',r.id,p)+act('recovery-integrity','Inventarul referințelor de stocare',r.id,p)+(r.unassigned_docs?act('unassigned','Documente fără lună',r.id,p):''))+
 section('Sarcini și dosar',labels([['Dosar',packetLabel(r.packet_status)],['Sarcini salvate',nr(r.tasks_total)],['Finalizate / deschise',nr(r.tasks_done)+' / '+nr(r.tasks_open)],['Solicitări în așteptare',nr(r.requests_waiting)],['Solicitări cu dovezi locale',nr(r.requests_received)]])+(!r.tasks_total?note('Nicio sarcină salvată; pregătirea poate fi incompletă.'):'')+note('Dosarul marcat transmis nu reprezintă închiderea contabilă.'),
 act('work','Deschide dosarul',r.id,p)+act('practice-fees','Onorarii cabinet declarate',r.id,p)+act('fiscal-artifact-package','Pachet dovezi lunare',r.id,p)+act('team-firm-responsibilities','Responsabili pe firme',r.id,p)+act('team-task-responsibilities','Responsabili pe sarcini',r.id,p)+act('quality','Revizuire internă',r.id,p)+act('historical-ledger','Control balanțe istorice',r.id,p)+(!r.tasks_total||r.packet_status==='missing'?act('prepare','Previzualizează pregătirea',r.id,p):''))+
 section('Fișe de declarații',labels([['Fișe salvate',nr(r.decl_total)],['Deschise',nr(r.decl_open)],['Recipise așteptate',nr(r.decl_receipt)],['Probleme / corecturi',nr(r.decl_problem)],['Recipisă confirmată manual + fișiere',nr(r.decl_confirmed)],['Marcaje locale „nu se aplică”',nr(r.decl_not_required)]])+(!r.decl_total?note('Nicio fișă salvată în luna de lucru.'):'')+note('Confirmările sunt dovezi locale, nu verificare a conformității fiscale.'),act('declarations','Deschide declarațiile',r.id,p)+act('saft-source','SAF-T · sursă și dovezi',r.id,p))+
 section('Profile declarative',labels([['Profile salvate',nr(r.profiles_total)],['Marcate aplicabile / necunoscute',nr(r.profiles_required)+' / '+nr(r.profiles_unknown)],['Marcate neaplicabile',nr(r.profiles_not_required)],['Cu fișă în luna de lucru',nr(r.profiles_with_record)],['Profile cu revizie de verificat',nr(r.profiles_stale)],['Profil / fișă cu marcaje diferite',nr(r.profiles_disagree)],['Fără fișă în luna de lucru',nr(r.profile_missing)]])+note('Marcajele sunt locale. O fișă lipsă nu dovedește întârziere legală; periodicitatea non-lunară nu este dedusă.'),act('profiles','Deschide profilurile',r.id,p))+
 section('Comunicare și termene salvate',labels([['Mesaje necitite',nr(r.unread_messages)],['Termene depășite (date salvate)',nr(r.deadline_overdue)],['Termene astăzi',nr(r.deadline_today)],['Termene următoare 7 zile',nr(r.deadline_week)]])+note('Termenele includ perioade diferite și sunt date salvate, nu obligații deduse.'),act('messages','Deschide conversația',r.id,p)+(r.deadline_overdue+r.deadline_today+r.deadline_week?act('focus-deadlines','Termenele firmei',r.id,p):''))+
 domains(r,p)+'</div>';
}
function firmCard(r,p){
 const cat=controlAttention(r),next=firmAction(r,p);
 const signals=[signal('date / corecturi',sum(r,['docs_invalid','docs_rejected','decl_problem']),'urgent'),signal('termene depășite',r.deadline_overdue,'urgent'),signal('de verificat',r.docs_review),signal('sarcini deschise',r.tasks_open),signal('fișe de urmărit',r.decl_open),signal('mesaje necitite',r.unread_messages),signal('fără fișă în luna de lucru',r.profile_missing),signal('fără lună',r.unassigned_docs)].filter(Boolean);
 return '<article class="cc-firm cc-firm-'+cat+'"><div class="cc-firm-main"><div class="cc-firm-copy"><span class="cc-badge cc-tone-'+cat+'">'+esc(CONTROL_CATEGORIES[cat].label)+'</span><h3>'+esc(r.name)+'</h3><p class="cc-subline">CUI '+esc(r.cui||'—')+' · '+esc(packetLabel(r.packet_status))+'</p>'+(signals.length?'<div class="cc-signals">'+signals.slice(0,4).join('')+(signals.length>4?'<span class="cc-signal">+'+(signals.length-4)+' categorii în detalii</span>':'')+'</div>':'<p class="cc-note">Consultă detaliile pentru acoperirea evidenței locale.</p>')+'</div>'+act(next.kind,next.label,next.client,next.period,next.id)+'</div><details class="cc-firm-details"><summary><span>Detalii și acțiuni ale firmei</span><span class="wf-summary-action"><span class="wf-summary-show">Vezi detalii</span><span class="wf-summary-hide">Restrânge</span></span></summary>'+firmDetails(r,p)+'</details></article>';
}
function deadlineRow(d,today){
 const bucket=d.due_date<today?'Dată depășită':d.due_date===today?'Astăzi':'Următoarele 7 zile';
 return '<div class="cc-deadline-row"><div class="cc-deadline-date '+(d.due_date<today?'cc-tone-urgent':d.due_date===today?'cc-tone-work':'')+'"><time datetime="'+esc(d.due_date)+'">'+esc(d.due_date)+'</time><span>'+esc(bucket)+'</span></div><div class="cc-deadline-copy"><h3>'+esc(d.title)+'</h3><p>'+esc(d.client_name)+' · '+esc(SOURCE_LABELS[d.source])+(validPeriod(d.period)?' · Luna '+esc(d.period):' · Lună neidentificată')+'</p></div>'+act(d.source,'Deschide',d.client_id,validPeriod(d.period)?d.period:'',d.id)+'</div>';
}
function deadlinesHTML(data){
 const d=data.deadline_summary,list=data.deadlines.slice().sort(dueSort),rest=list.slice(3);
 return '<section class="cc-panel cc-deadlines" id="cc-deadlines"><header class="cc-section-head"><div><span class="eyebrow">DATE SALVATE</span><h2 tabindex="-1">Termene până la '+esc(data.week)+'</h2><p>Toate perioadele · inclusiv datele depășite; doar termene active salvate.</p></div><span class="cc-caption">'+nr(list.length)+' / '+nr(d.matched)+' afișate</span></header><div class="cc-stats">'+stat('Date depășite',d.overdue)+stat('Astăzi',d.today)+stat('Următoarele 7 zile',d.week)+'</div><div class="cc-deadline-list">'+(list.length?list.slice(0,3).map(x=>deadlineRow(x,data.today)).join(''):'<p class="cc-empty">Niciun termen activ salvat în acest interval. Aceasta nu dovedește lipsa unor obligații legale.</p>')+(rest.length?'<details class="cc-more-deadlines"><summary class="wf-review-summary"><span>Termene suplimentare</span><span class="wf-summary-action"><span class="wf-summary-show">Vezi încă '+rest.length+' termene din listă</span><span class="wf-summary-hide">Restrânge lista</span></span></summary>'+rest.map(x=>deadlineRow(x,data.today)).join('')+'</details>':'')+'</div>'+(d.matched>list.length?note('Lista este limitată la '+list.length+' termene. Consultă sursele pentru situația completă.'):'')+'</section>';
}
const official='<details class="cc-official"><summary class="wf-review-summary"><span>Ce nu confirmă centrul de control · surse oficiale</span><span class="wf-summary-action"><span class="wf-summary-show">Consultă sursele</span><span class="wf-summary-hide">Restrânge</span></span></summary><p>Harvest afișează exclusiv evidențe locale și date salvate. Nu confirmă acceptarea/completitudinea SPV, calculul fiscal, închiderea contabilă, salarizarea sau REGES, nici transmiterea ori aplicabilitatea AMEF. Zero în evidența locală nu înseamnă neaplicabilitate. Verifică separat obligațiile și dovezile la sursa relevantă:</p><div class="cc-official-links"><a href="https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Calendar/calendar_obligatii_fiscale.htm" target="_blank" rel="noopener noreferrer">Calendar ANAF ↗</a><a href="https://stare.anaf.ro/StareD112" target="_blank" rel="noopener noreferrer">Recipise ANAF ↗</a><a href="https://reges.inspectiamuncii.ro/" target="_blank" rel="noopener noreferrer">REGES-ONLINE ↗</a><a href="https://static.anaf.ro/static/10/Anaf/Declaratii_R/4202.html" target="_blank" rel="noopener noreferrer">A4202 ↗</a><a href="https://static.anaf.ro/static/10/Anaf/Declaratii_R/4109.html" target="_blank" rel="noopener noreferrer">F4109 ↗</a></div></details>';
export function controlCentreHTML(data,{clients=[],period='',client='',status='all',page=0,busy=false,error=''}={}){
 const filter='<form id="cc-filter-form" class="cc-filters">'+field('period','Luna de lucru','<input id="cc-period" name="period" type="month" min="2000-01" max="2099-12" required value="'+esc(period)+'">')+field('client','Firmă','<select id="cc-client" name="client">'+options([['','Toate firmele'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])],client)+'</select>')+'<button type="submit" class="btn secondary cc-refresh" '+(busy?'disabled':'')+'>Actualizează</button></form>';
 const header='<header class="cc-heading"><div><span class="eyebrow">CABINET · CENTRU DE CONTROL</span><h2 id="cc-heading">Ce necesită atenție azi</h2><p>Priorități din documente, dosare, fișe și termene salvate.</p></div>'+filter+'</header>';
 const wrap=x=>'<section class="cc" aria-labelledby="cc-heading">'+header+x+official+'</section>';
 if(busy)return wrap('<div class="cc-panel cc-empty" role="status" aria-live="polite">Se pregătesc datele centrului de control…</div>');
 if(error)return wrap('<div class="cc-panel cc-empty" role="alert"><h3>Nu putem afișa situația</h3><p>'+esc(error)+'</p><p>Nu afișăm totaluri vechi sau parțiale. Încearcă actualizarea.</p></div>');
 if(!data)return wrap('<div class="cc-panel cc-empty" role="status">Alege luna și actualizează situația.</div>');
 if(!validateControlCentreResponse(data,period))return wrap('<div class="cc-panel cc-empty" role="alert"><h3>Date incomplete sau neconcordante</h3><p>Nu afișăm priorități sau totaluri până la o actualizare completă.</p></div>');
 if(data.over_limit)return wrap('<div class="cc-panel cc-empty" role="alert"><h3>Limita portofoliului a fost depășită</h3><p>Selectează o singură firmă pentru o situație completă. Limita este '+nr(data.limit)+' firme; nu se afișează totaluri parțiale.</p></div>');
 const priority=controlPriority(data),counts=controlCategoryCounts(data.rows),all=controlRows(data.rows,status),pages=Math.max(1,Math.ceil(all.length/CONTROL_PAGE_SIZE)),currentPage=Math.max(0,Math.min(page,pages-1)),shown=all.slice(currentPage*CONTROL_PAGE_SIZE,(currentPage+1)*CONTROL_PAGE_SIZE);
 const focus='<div class="cc-focus"><div class="cc-focus-copy"><span class="eyebrow">URMĂTORUL PAS SUGERAT</span><h3>'+esc(priority.title)+'</h3><p>'+esc(priority.detail)+'</p>'+act(priority.kind,priority.label,priority.client,priority.period,priority.id,'btn')+(!data.rows.length?act('clients','Adaugă manual',client,data.period):'')+'</div><details class="cc-focus-links control-optional"><summary>Alte instrumente utile</summary>'+act('mail-inbox','Inbox cabinet',client,data.period)+act('daily','Biroul zilnic',client,data.period)+act('monthly','Prioritățile lunii',client,data.period)+act('queue','Coada declarațiilor',client,data.period)+act('quality','Revizuire internă',client,data.period)+act('historical-ledger','Control balanțe istorice',client,data.period)+'</details></div>';
 const metrics='<div class="cc-metrics" aria-label="Categorii de atenție în portofoliu">'+order.map(k=>metric(k,CONTROL_CATEGORIES[k].short,counts[k],CONTROL_CATEGORIES[k].detail,status)).join('')+'</div>';
 const portfolio='<section class="cc-panel cc-portfolio" id="cc-portfolio"><header class="cc-section-head"><div><span class="eyebrow">PORTOFOLIU · '+esc(data.period)+'</span><h2>Firme în luna de lucru</h2><p>Ordonate după semnale de lucru, apoi după datele disponibile.</p></div><div class="cc-status-filter">'+field('status','Categorie','<select id="cc-status" name="status">'+options([['all','Toate categoriile'],...order.map(k=>[k,CONTROL_CATEGORIES[k].label])],status)+'</select>')+'</div></header><div class="cc-list-caption" role="status">'+nr(all.length)+' / '+nr(data.rows.length)+(data.rows.length===1?' firmă':' firme')+(status!=='all'?' în categoria selectată':'')+'</div><div class="cc-firms">'+(shown.length?shown.map(r=>firmCard(r,data.period)).join(''):'<p class="cc-empty">Nicio firmă în această selecție.</p>')+'</div>'+(all.length>CONTROL_PAGE_SIZE?'<div class="cc-pager"><button type="button" class="btn secondary small" data-cc-page="prev" '+(currentPage===0?'disabled':'')+'>Înapoi</button><span>Pagina '+(currentPage+1)+' / '+pages+'</span><button type="button" class="btn secondary small" data-cc-page="next" '+(currentPage+1>=pages?'disabled':'')+'>Înainte</button></div>':'')+'</section>';
 return wrap('<div class="cc-context"><span>La '+esc(data.today)+' · luna '+esc(data.period)+'</span><span>'+nr(data.rows.length)+(data.rows.length===1?' firmă':' firme')+' în selecție · numai evidențe salvate</span></div>'+focus+metrics+(data.deadline_summary.overdue||data.deadline_summary.today?deadlinesHTML(data)+portfolio:portfolio+'<details class="control-optional cc-deadline-disclosure"><summary>Termene salvate · '+nr(data.deadline_summary.matched)+'</summary>'+deadlinesHTML(data)+'</details>'));
}
export function mountControlCentre(root,{api,clients,notify=()=>{},onAction,initialPeriod,initialClient='',onFilters}){
 let disposed=false,epoch=0,data=null,state={clients,period:validPeriod(initialPeriod)?initialPeriod:accountingDay().slice(0,7),client:clients.some(c=>c.id===initialClient)?initialClient:'',status:'all',page:0,busy:false,error:''};
 const live=()=>!disposed&&root.isConnected,draw=()=>{if(live())root.innerHTML=controlCentreHTML(data,state)},scroll=()=>root.querySelector('#cc-portfolio')?.scrollIntoView({block:'start'});
 async function load(next,explicit=false){
  const n=++epoch;state={...state,...next,status:'all',page:0,busy:true,error:''};data=null;draw();
  if(explicit)onFilters?.({client:state.client,period:state.period});
  try{
   const response=await api('/control-centre?'+new URLSearchParams({period:state.period,...(state.client?{client:state.client}:{})}));
   if(!live()||n!==epoch)return;
   if(!validateControlCentreResponse(response,state.period))throw Error('Datele primite sunt incomplete sau neconcordante.');
   if(state.client&&!response.over_limit&&(response.rows.length!==1||response.rows[0].id!==state.client))throw Error('Firma primită nu coincide cu selecția.');
   data=response;state.busy=false;draw();
  }catch(e){if(live()&&n===epoch){data=null;state.busy=false;state.error=e?.message||'Datele nu sunt disponibile.';draw();}}
 }
 const submit=e=>{if(e.target.id!=='cc-filter-form')return;e.preventDefault();const v=new FormData(e.target),period=String(v.get('period')||''),client=String(v.get('client')||'');if(!validPeriod(period)||client&&!clients.some(c=>c.id===client)){notify('Alege luna și firma.');return}void load({period,client},true)};
 const change=e=>{if(!data||data.over_limit||e.target.id!=='cc-status')return;const v=e.target.value;if(v!=='all'&&!order.includes(v))return;state.status=v;state.page=0;draw();root.querySelector('#cc-status')?.focus()};
 const click=async e=>{
  const b=e.target.closest('button');if(!b||!root.contains(b)||b.disabled||!live()||!data||data.over_limit)return;
  if(b.dataset.ccFilter){const next=b.dataset.ccFilter;if(!order.includes(next))return;state.status=state.status===next?'all':next;state.page=0;draw();root.querySelector('#cc-status')?.focus({preventScroll:true});scroll();return}
  if(b.dataset.ccPage){const pages=Math.max(1,Math.ceil(controlRows(data.rows,state.status).length/CONTROL_PAGE_SIZE));state.page=Math.max(0,Math.min(pages-1,state.page+(b.dataset.ccPage==='next'?1:-1)));draw();const pageButton=root.querySelector('[data-cc-page="'+(b.dataset.ccPage==='next'?'next':'prev')+'"]');if(pageButton&&!pageButton.disabled)pageButton.focus({preventScroll:true});else root.querySelector('#cc-status')?.focus({preventScroll:true});scroll();return}
  const kind=b.dataset.ccKind,client=b.dataset.ccClient||'',period=b.dataset.ccPeriod||'',id=b.dataset.ccId||'';
  if(!ACTIONS.has(kind)||client&&!data.rows.some(r=>r.id===client)&&!clients.some(c=>c.id===client))return;
  if(Object.hasOwn(SOURCE_LABELS,kind)&&!data.deadlines.some(d=>d.source===kind&&d.id===id&&d.client_id===client&&(validPeriod(d.period)?d.period:'')===period))return;
  if(kind==='focus-deadlines'&&data.rows.some(r=>r.id===client)){await load({period:state.period,client},true);if(live()){const section=root.querySelector('#cc-deadlines');const disclosure=section?.closest('details.cc-deadline-disclosure');if(disclosure)disclosure.open=true;section?.scrollIntoView({block:'start'});section?.querySelector('h2')?.focus({preventScroll:true})}return}
  b.disabled=true;try{await onAction?.({kind,client,period,id})}catch(e){if(live())notify(e?.message||'Acțiunea nu a putut fi deschisă.')}finally{if(b.isConnected)b.disabled=false}
 };
 root.addEventListener('submit',submit);root.addEventListener('change',change);root.addEventListener('click',click);void load({});
 return ()=>{disposed=true;++epoch;root.removeEventListener('submit',submit);root.removeEventListener('change',change);root.removeEventListener('click',click)};
}
