// Owner-entered application working papers. No external applicant transmission,
// automatic drafting/submission, invented thresholds, or local forecast computation.
import {loadGrantPackPreview,prepareGrantPack} from './grant-pack-client.js';
import {emptyGrantStudio,grantStudioEvidenceIds,applyNewGuide,GUIDE_PARTS,PROJECT_LABELS as projectLabels} from './grant-studio-model.js';
import {grantOfficialUrl} from './grant-reviews.js';

const BASE='/grant-studio', STEPS=[
 ['requirements','Cerințe','Ghid și reguli'],
 ['documents','Documente','Dovezi și originale'],
 ['project','Proiect','Planul propriu al firmei'],
 ['finances','Finanțe','Buget și proiecții'],
 ['final','Verificare finală','Dosar intern']
];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statusLabels={missing:'Lipsește',pending:'De verificat',confirmed:'Confirmat manual',not_applicable:'Neaplicabil conform ghidului'};
const guideLabels={unknown:'Necunoscut',eligible:'Eligibil conform ghidului',ineligible:'Neeligibil conform ghidului'};
const budgetLabels={unknown:'De verificat',eligible:'Eligibil conform ghidului',ineligible:'Neeligibil conform ghidului'};
const projectHelp={title:'Titlu de lucru scris de firmă.',need:'Problema concretă și contextul verificat.',objective:'Ce își propune firma.',activities:'Pașii și resursele planificate.',outcomes:'Rezultatele urmărite, fără promisiuni de acceptare.',delivery:'Cum va fi realizat proiectul.',risks:'Riscurile și măsurile propuse.',milestones:'Etapele și verificările planificate.',outputs:'Livrabilele măsurabile.',kpis:'Indicatori și modul de măsurare.',timeline:'Perioada și succesiunea activităților.',owners:'Persoanele sau rolurile responsabile.',assumptions:'Ipoteze și limite declarate.'};
const moneyText=c=>Number.isSafeInteger(c)?(c<0?'-':'')+String(Math.trunc(Math.abs(c)/100))+','+String(Math.abs(c)%100).padStart(2,'0'):'';
export function parseStudioDecimal(raw,{signed=false,max=100_000_000_000}={}){
 const s=String(raw??'').trim();if(!s)return null;
 if(!/^-?\d{1,14}(?:[.,]\d{1,2})?$/.test(s)||(!signed&&s.startsWith('-')))throw Error('Introdu o sumă exactă cu cel mult două zecimale; lasă gol dacă nu este cunoscută.');
 const [w,f='']=s.replace(/^-/,'').split(/[.,]/);const value=(BigInt(w)*100n+BigInt(f.padEnd(2,'0')))*(s.startsWith('-')?-1n:1n);
 if(value>BigInt(max)||value< -BigInt(max))throw Error('Valoarea este în afara limitei admise.');
 return Number(value);
}
const fmt=(c,cur='')=>Number.isSafeInteger(c)?moneyText(c).replace(/\B(?=(\d{3})+,)/g,' ')+(cur?' '+cur:''):'Necunoscut';
const pathGet=(state,path)=>path.split('.').reduce((v,k)=>v?.[k],state);
function pathSet(state,path,value){const parts=path.split('.'),k=parts.pop(),o=parts.reduce((v,p)=>v[p],state);o[k]=value;}
const btn=(act,title,primary=false,disabled=false,extra='')=>'<button type="button" class="btn '+(primary?'':'secondary')+'" data-gs-act="'+esc(act)+'" '+(disabled?'disabled ':'')+extra+'>'+esc(title)+'</button>';
const card=(title,sub,body,extra='')=>'<section class="gs-card '+extra+'"><header><h3>'+esc(title)+'</h3><p>'+esc(sub)+'</p></header>'+body+'</section>';
const safeLink=(url,text)=>{try{return '<a class="btn secondary" href="'+esc(grantOfficialUrl(url))+'" target="_blank" rel="noopener noreferrer">'+esc(text)+' ↗</a>'}catch{return ''}};
const metric=(label,value)=>'<div class="gs-metric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
const emptyLine=()=>({id:crypto.randomUUID(),label:'',netCents:null,vatCents:null,eligibility:'unknown',reference:'',evidenceReferences:[]});
const emptyCheck=()=>({id:crypto.randomUUID(),label:'',status:'missing',reference:'',rationale:'',evidenceReferences:[]});
const emptyMonth=()=>({month:'',revenueCents:null,costCents:null,cashInCents:null,cashOutCents:null});
const off=ro=>ro?'disabled':'';
function field(context,path,label,{type='text',max=4000,choices=null,help='',numeric='',attrs=''}={}){
 const {draft,raw,readonly}=context,value=pathGet(draft,path),val=raw.has(path)?raw.get(path):numeric?moneyText(value):value??'',common='data-gs-path="'+esc(path)+'" '+off(readonly);
 let input;
 if(choices)input='<select '+common+'>'+Object.entries(choices).map(([key,l])=>'<option value="'+esc(key)+'" '+(key===value?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select>';
 else if(type==='checkbox')return '<label class="gs-check"><input type="checkbox" '+common+' '+(value===true?'checked':'')+'> <span>'+esc(label)+(help?'<small>'+esc(help)+'</small>':'')+'</span></label>';
 else if(type==='textarea')input='<textarea '+common+' rows="3" maxlength="'+max+'">'+esc(val)+'</textarea>';
 else input='<input '+common+' type="'+type+'" value="'+esc(val)+'" '+(numeric?'inputmode="decimal" data-gs-number="'+numeric+'" maxlength="17" placeholder="Necunoscut"':'maxlength="'+max+'"')+' '+attrs+'>';
 return '<label class="gs-field">'+esc(label)+(help?'<small>'+esc(help)+'</small>':'')+input+'</label>';
}
const refs=(context,path)=>{
 const values=pathGet(context.draft,path)||[];
 return '<div class="gs-refs"><span class="eyebrow">Dovezi interne asociate</span>'+(values.length?values.map((id,i)=>'<div class="gs-ref"><span>'+esc(context.docMeta.get(id)?.name||('Original '+id))+(context.stale.has(id)?' · de reconfirmat':'')+'</span>'+(!context.readonly?btn('unlink:'+path+':'+i,'Elimină',false):'')+'</div>').join(''):'<p class="mini">Nicio dovadă asociată.</p>')+(!context.readonly?btn('choose-docs','Asociază din Documente'):'')+'</div>';
};
function newGuideCard(c){
 const g=c.draft.budget.guide;if(c.readonly||!g.version)return '';
 const tick=(kind,id,label)=>'<label class="gs-check"><input type="checkbox" data-gs-new="'+kind+'" value="'+esc(id)+'"> <span>'+esc(label)+'</span></label>';
 return '<details class="gs-card" data-gs-new-guide><summary>A apărut un ghid nou sau o corrigendă</summary><p>Bifează doar ce s-a schimbat. Restul răspunsurilor rămân, iar confirmările se cer din nou.</p><div class="gs-fields"><label class="gs-field">Linkul ghidului nou<input data-gs-new="url" type="url" maxlength="2000" value="'+esc(g.url)+'"></label><label class="gs-field">Versiunea nouă<input data-gs-new="version" maxlength="200"></label><label class="gs-field">Data ghidului nou<input data-gs-new="date" type="date"></label></div><div class="gs-confirmations">'+Object.entries(GUIDE_PARTS).map(([k,v])=>tick('part',k,v)).join('')+c.draft.budget.lines.map((x,i)=>tick('line',x.id,'Cheltuiala: '+(x.label||i+1))).join('')+c.draft.checklist.map((x,i)=>tick('check',x.id,'Cerința: '+(x.label||i+1))).join('')+'</div>'+btn('new-guide','Trec la ghidul nou',true)+'</details>';
}
function submissionCard(c){
 if(!c.frozen)return '';const list=c.submissions||[],day=v=>String(v).split('-').reverse().join('.');
 return card('Depunerea',list.length?'Depus de firmă, conform confirmării tale.':'Dosar pregătit, nedepus. Depunerea se face în portalul finanțatorului.',list.map(x=>'<p class="gs-complete">Depus la '+esc(day(x.submitted_on))+' · '+esc(x.place)+' · nr. '+esc(x.number)+'</p>').join('')+(c.review.archived_at?'':'<details '+(list.length?'':'open')+'><summary>'+(list.length?'Adaugă altă înregistrare':'Am depus dosarul')+'</summary><div class="gs-fields"><label class="gs-field">Data depunerii<input data-gs-sub="submitted_on" type="date"></label><label class="gs-field">Portalul sau instituția<input data-gs-sub="place" maxlength="200"></label><label class="gs-field">Numărul de înregistrare<input data-gs-sub="number" maxlength="120"></label></div><label class="gs-check"><input type="checkbox" data-gs-sub-confirm> <span>Am în mână confirmarea primită de la finanțator.</span></label>'+btn('submission','Consemnează depunerea',true)+'</details>'));
}
function requirements(c){
 const guide='budget.guide.',f=(p,label,options={})=>field(c,guide+p,label,options);
 return newGuideCard(c)+card('Ghidul apelului','Introdu condițiile exacte citite de tine. Calculul folosește o singură rată și o singură regulă TVA aplicabile tuturor pozițiilor eligibile; dacă regulile diferă, lasă valoarea necunoscută.', '<div class="gs-fields">'+f('url','Link public oficial la ghid',{type:'url',max:2000})+f('version','Versiune / identificator',{max:200})+f('date','Data ghidului',{type:'date'})+f('reviewedDate','Data verificării ghidului',{type:'date'})+'</div>'+safeLink(pathGet(c.draft,'budget.guide.url'),'Deschide ghidul declarat')+'<div class="gs-fields">'+f('rateBps','Procentul de sprijin (%)',{numeric:'rate'})+f('rateReference','Referință exactă pentru procent',{max:300})+f('capRule','Regula plafonului',{choices:{unknown:'Necunoscută',capped:'Cu plafon',uncapped:'Fără plafon conform ghidului'}})+f('capCents','Plafonul în moneda dosarului',{numeric:'amount',help:'Lasă gol dacă nu există o valoare confirmată.'})+f('capReference','Referință exactă pentru plafon',{max:300})+f('vatRule','Regula TVA',{choices:guideLabels})+f('vatReference','Referință exactă pentru TVA',{max:300})+f('conditionsReference','Referință la toate condițiile aplicabile',{max:300})+'</div>'+f('conditions','Condiții și criterii obligatorii din ghid',{type:'textarea'})+'<div class="gs-fields">'+f('ownWritingRule','Regula privind redactarea proprie',{choices:{unknown:'Necunoscută',prohibited:'Asistența la redactare este interzisă',permitted:'Asistența este permisă conform ghidului'}})+f('ownWritingReference','Referință exactă pentru redactare',{max:300})+'</div>'+refs(c,'budget.guide.evidenceReferences')+'<div class="gs-confirmations">'+f('verified','Am verificat ghidul, inclusiv aplicarea uniformă a ratei, plafonului și regulii TVA declarate.',{type:'checkbox'})+f('requirementsComplete','Am consemnat toate cerințele aplicabile, inclusiv clarificările curente.',{type:'checkbox'})+f('currentReviewConfirmed','Confirm explicit fișa de grant în revizia curentă.',{type:'checkbox'})+'</div>', 'gs-accent');
}
function docTargetOptions(c){
 const options=[['budget.guide.evidenceReferences','Ghid și reguli'],...c.draft.checklist.map((x,i)=>['checklist.'+i+'.evidenceReferences','Cerință: '+(x.label||'Punct '+(i+1))]),...c.draft.budget.lines.map((x,i)=>['budget.lines.'+i+'.evidenceReferences','Cheltuială: '+(x.label||'Linie '+(i+1))])];
 return options.map(([k,v])=>'<option value="'+esc(k)+'">'+esc(v)+'</option>').join('');
}
function documents(c){
 const guards=c.readonly||c.dirty;
 const linked=new Set(localIds(c.draft));
 const records=c.docs.map((d,i)=>'<article class="gs-doc"><div><span class="eyebrow">'+esc(d.kind||'Document')+' · '+esc(d.status||'')+'</span><strong>'+esc(d.name||d.document_id)+'</strong><p class="mini">'+(linked.has(d.document_id)?(c.stale.has(d.document_id)?'Asociat · verifică din nou originalul':'Asociat ca dovadă'):'Original neasociat')+'</p></div><div class="gs-doc-actions">'+btn('open-doc:'+i,'Deschide originalul',false,c.dirty)+(c.readonly?'':'<label class="gs-field">Asociază la<select data-gs-doc-target="'+i+'">'+docTargetOptions(c)+'</select></label>'+btn('link-doc:'+i,'Asociază explicit')+(linked.has(d.document_id)&&c.stale.has(d.document_id)?btn('reconfirm-doc:'+i,'Reconfirmă revizia dovezii'):''))+'</div></article>').join('');
 const checklist=c.draft.checklist.map((x,i)=>'<details class="gs-line" '+(i===c.draft.checklist.length-1?'open':'')+'><summary><span>'+esc(x.label||'Cerință '+(i+1))+'</span><span class="pill '+(x.status==='confirmed'?'':'amber')+'">'+esc(statusLabels[x.status])+'</span></summary><div class="gs-line-body"><div class="gs-fields">'+field(c,'checklist.'+i+'.label','Cerința exactă / document',{max:300})+field(c,'checklist.'+i+'.status','Stare declarată',{choices:statusLabels})+field(c,'checklist.'+i+'.reference','Referința în ghid (pagină / secțiune)',{max:300})+'</div>'+field(c,'checklist.'+i+'.rationale','Motiv / dovadă verificată',{type:'textarea'})+refs(c,'checklist.'+i+'.evidenceReferences')+(!c.readonly?btn('remove-check:'+i,'Elimină cerința'):'')+'</div></details>').join('');
 return card('Originalele firmei','Încarcă prin spațiul privat existent, apoi asociază manual documentul cu ghidul, cerința sau cheltuiala. Nu publicăm și nu expediem fișiere.', 
 '<div class="gs-button-row">'+btn('upload','Încarcă document',true,guards)+btn('refresh-docs','Actualizează lista',false,c.loadingDocs)+'</div>'+(c.dirty?'<p class="notice">Salvează modificările înainte de a deschide sau încărca un original.</p>':'')+(c.docError?'<p class="gs-error" role="alert">'+esc(c.docError)+'</p>':'')+(c.loadingDocs?'<p role="status">Se încarcă originalele…</p>':c.loadedDocs?(records||'<p class="gs-empty">Nu există originale pe pagina curentă.</p>'):'<p class="gs-empty">Lista originalelor nu a fost încă încărcată.</p>')+'<div class="gs-button-row">'+btn('prev-docs','← Pagina anterioară',false,c.offset===0||c.loadingDocs)+btn('next-docs','Pagina următoare →',false,c.next==null||c.loadingDocs)+'</div>', 'gs-accent')+
 card('Cerințe și documente prevăzute în ghid','Adaugă doar cerințe reale ale apelului, cu referință și stare explicită.',(checklist||'<p class="gs-empty">Lista este goală. Necesită completare din ghid.</p>')+(!c.readonly?btn('add-check','+ Adaugă cerință',true,c.draft.checklist.length>=120):''));
}
function project(c){
 return card('Planul proiectului','Note proprii ale firmei. Nu generăm o cerere în numele solicitantului și nu interpretăm reguli de redactare proprie.', '<div class="gs-project-grid">'+Object.entries(projectLabels).map(([k,l])=>field(c,'project.'+k,l,{type:'textarea',help:projectHelp[k]})).join('')+'</div>','gs-accent');
}
function budgetMetrics(c){
 if(!c.calculation||c.dirty||c.reviewStale||c.stale.size)return '<p class="gs-empty">Calculele sunt indisponibile pentru date nesalvate sau dovezi de reverificat. Salvează și verifică pentru recalculare.</p>';
 const b=c.calculation.budget||{},cur=c.draft.currency;
 return '<div class="gs-metrics">'+[['Total fără TVA',b.totalNetCents],['TVA declarat',b.totalVatCents],['Valoare brută',b.totalGrossCents],['Cheltuieli eligibile',b.eligibleCents],['Sprijin estimat condiționat',b.grantCents],['Contribuție proprie eligibilă',b.eligibleOwnContributionCents],['Contribuție proprie totală',b.ownContributionCents]].map(([l,v])=>metric(l,fmt(v,cur))).join('')+'</div>';
}
function forecastMetrics(c){
 if(!c.calculation||c.dirty||c.reviewStale||c.stale.size)return '<p class="gs-empty">Salvează datele pentru a vedea rezultatele validate de server. Niciun rezultat nu este calculat în browser.</p>';
 const f=c.calculation.forecast||{},cur=c.draft.currency;
 const metrics=x=>[['Venituri',x?.revenueCents],['Costuri',x?.costCents],['Rezultat estimat',x?.profitCents],['Încasări',x?.cashInCents],['Plăți',x?.cashOutCents],['Numerar final',x?.closingCashCents]].map(([l,v])=>metric(l,fmt(v,cur))).join('');
 return '<div class="gs-forecast-cards"><article><h4>Scenariu de bază</h4><div class="gs-metrics">'+metrics(f.base)+'</div></article><article><h4>Scenariu sensibilitate</h4><div class="gs-metrics">'+metrics(f.sensitivity)+'</div></article></div>'+(Array.isArray(f.months)&&f.months.length?'<details class="gs-line"><summary>Rezultate lunare validate</summary><div class="gs-line-body">'+f.months.map(x=>'<article class="gs-month-results"><h4>'+esc(x.month)+'</h4><p>Bază: rezultat '+esc(fmt(x.base?.profitCents,cur))+' · numerar '+esc(fmt(x.base?.closingCashCents,cur))+'</p><p>Sensibilitate: rezultat '+esc(fmt(x.sensitivity?.profitCents,cur))+' · numerar '+esc(fmt(x.sensitivity?.closingCashCents,cur))+'</p></article>').join('')+'</div></details>':'');
}
function finances(c){
 const lines=c.draft.budget.lines.map((x,i)=>'<details class="gs-line" '+(i===c.draft.budget.lines.length-1?'open':'')+'><summary><span>'+esc(x.label||'Cheltuială '+(i+1))+'</span><span class="pill '+(x.eligibility==='unknown'?'amber':'')+'">'+esc(budgetLabels[x.eligibility])+'</span></summary><div class="gs-line-body"><div class="gs-fields">'+field(c,'budget.lines.'+i+'.label','Denumire',{max:300})+field(c,'budget.lines.'+i+'.netCents','Valoare fără TVA',{numeric:'amount'})+field(c,'budget.lines.'+i+'.vatCents','TVA',{numeric:'amount'})+field(c,'budget.lines.'+i+'.eligibility','Încadrare declarată',{choices:budgetLabels})+field(c,'budget.lines.'+i+'.reference','Referință exactă la eligibilitate',{max:300})+'</div>'+refs(c,'budget.lines.'+i+'.evidenceReferences')+(!c.readonly?btn('remove-line:'+i,'Elimină cheltuiala'):'')+'</div></details>').join('');
 const months=c.draft.forecast.months.map((x,i)=>'<details class="gs-line" '+(i===c.draft.forecast.months.length-1?'open':'')+'><summary>'+esc(x.month||'Luna '+(i+1))+'</summary><div class="gs-line-body gs-fields">'+field(c,'forecast.months.'+i+'.month','Luna',{type:'month'})+field(c,'forecast.months.'+i+'.revenueCents','Venituri estimate',{numeric:'amount'})+field(c,'forecast.months.'+i+'.costCents','Costuri estimate',{numeric:'amount'})+field(c,'forecast.months.'+i+'.cashInCents','Încasări estimate',{numeric:'amount'})+field(c,'forecast.months.'+i+'.cashOutCents','Plăți estimate',{numeric:'amount'})+(!c.readonly?btn('remove-month:'+i,'Elimină luna'):'')+'</div></details>').join('');
 return card('Bugetul proiectului','Toate valorile sunt introduse manual în aceeași monedă. Nu schimbăm moneda prin conversie automată. Necunoscut nu înseamnă zero.',field(c,'currency','Moneda dosarului',{choices:{RON:'RON · lei',EUR:'EUR · euro'}})+budgetMetrics(c)+(lines||'<p class="gs-empty">Nicio cheltuială declarată.</p>')+(!c.readonly?btn('add-line','+ Adaugă cheltuială',true,c.draft.budget.lines.length>=120):''),'gs-accent')+
 card('Proiecții financiare și sensibilitate','Ipoteze declarate, fără garanția rezultatului. Completează luni consecutive; lasă sumele necunoscute goale, nu zero.', '<div class="gs-fields">'+field(c,'forecast.openingCashCents','Numerar inițial (poate fi negativ)',{numeric:'signed'})+field(c,'forecast.revenueChangeBps','Modificare venituri (%)',{numeric:'sensitivity'})+field(c,'forecast.costChangeBps','Modificare costuri (%)',{numeric:'sensitivity'})+field(c,'forecast.cashInChangeBps','Modificare încasări (%)',{numeric:'sensitivity'})+field(c,'forecast.cashOutChangeBps','Modificare plăți (%)',{numeric:'sensitivity'})+'</div>'+field(c,'forecast.assumptions','Ipotezele proiecției, surse și limite',{type:'textarea'})+forecastMetrics(c)+(months||'<p class="gs-empty">Nicio lună declarată.</p>')+(!c.readonly?btn('add-month','+ Adaugă lună',true,c.draft.forecast.months.length>=60):''));
}
function packCard(c,query){
 if(!c.frozen)return '';
 const unavailable=c.reviewStale||c.stale.size;
 const p=c.packPreview;
 const size=n=>n.toLocaleString('ro-RO')+' octeți'+(n>=1048576?' ('+(n/1048576).toLocaleString('ro-RO',{maximumFractionDigits:2})+' MiB)':n>=1024?' ('+(n/1024).toLocaleString('ro-RO',{maximumFractionDigits:1})+' KiB)':'');
 const historic='<a class="btn secondary" href="/api/grant-studio/export?'+esc(query)+'" download>Descarcă manifestul JSON privat</a><p class="mini">Manifest istoric, fără originale. Poți consulta documentele individual din etapa Documente, verificând din nou originalele.</p>';
 const safety='<p class="notice">Arhiva este creată local și rămâne sensibilă după descărcare. Păstreaz-o în siguranță. Nu o publicăm, nu o transmitem și nu completăm formularele oficiale în locul tău.</p>';
 return card('Pachet privat de pregătire','Manifest sigilat, raport HTML imprimabil, patru fișiere CSV și exact originalele asociate. Maximum 20 de fișiere originale / 20 MiB.',safety+
  (unavailable?'<p class="notice warn">Pachetul actual este blocat: fișa, potrivirea ori metadatele dovezilor s-au modificat. Nu modificăm versiunea sigilată; creează o fișă și un studio nou pentru ghidul schimbat.</p>':
   (p?'<div class="gs-pack-summary"><strong>'+p.files.length+(p.files.length===1?' original · ':' originale · ')+esc(size(p.total_bytes))+'</strong><span>Manifest + raport + 4 CSV</span></div><ul class="gs-pack-files">'+p.files.map(f=>'<li><span>'+esc(f.name)+'</span><small>'+esc(size(f.size))+' · '+esc(f.path)+'</small></li>').join('')+'</ul><label class="gs-check"><input type="checkbox" data-gs-pack-confirm> <span>Confirm descărcarea locală a documentelor private și verificarea exactă SHA-256. Înțeleg că trimiterea prin portalul oficial este separată.</span></label>'+btn('pack-download','Verifică și descarcă ZIP',true,true,'data-gs-pack-download')+btn('pack-preview','Reverifică previzualizarea'):
   btn('pack-preview','Previzualizează pachetul',true)))+
  '<p class="mini" data-gs-pack-progress role="status">'+esc(c.packProgress||'')+'</p>'+(c.packError?'<p class="notice warn" role="alert">'+esc(c.packError)+'</p>':'')+historic,'gs-accent');
}
function final(c,query){
 const a=c.calculation,ready=!!a?.readyToFreeze&&!c.dirty&&!c.reviewStale&&!c.stale.size;
 const issues=Array.isArray(a?.readinessIssues)?a.readinessIssues:[];
 const issueMarkup=issues.map(s=>'<li>'+esc(typeof s==='string'?s:s?.message||'Cerință de verificat')+'</li>').join('');
 const stat=a?.checklist||{};
 return submissionCard(c)+packCard(c,query)+card('Verificare internă','Dosar privat; nu este solicitare oficială, opinie de eligibilitate sau promisiune de aprobare.', '<div class="gs-metrics">'+metric('Cerințe marcate confirmate',Number.isInteger(stat.confirmed)?String(stat.confirmed):'Necunoscut')+metric('Neaplicabile declarate',Number.isInteger(stat.notApplicable)?String(stat.notApplicable):'Necunoscut')+metric('Rămase de clarificat',Number.isInteger(stat.remaining)?String(stat.remaining):'Necunoscut')+'</div>'+(c.dirty?'<p class="notice">Ai modificări nesalvate; verificarea se referă doar la ultima revizie salvată.</p>':'')+(c.reviewStale||c.stale.size?'<p class="notice warn">Revizia fișei sau sursele originale s-au modificat. Reconfirmă dovezile și ghidul înainte de finalizare.</p>':'')+(c.frozen?'<p class="gs-complete">Versiune internă înghețată. Nu se mai poate modifica.</p>':ready?'<p class="gs-complete">Verificările interne permit înghețarea versiunii. Confirmă ghidul și termenul în portalul oficial înainte de orice depunere.</p>':'<p class="notice">Dosarul este încă în pregătire. Nu îl considerăm gata de depunere.</p>')+(issueMarkup&&!c.dirty?'<ul class="gs-issues">'+issueMarkup+'</ul>':'')+budgetMetrics(c)+forecastMetrics(c)+(c.frozen?'':c.readonly?'': '<label class="gs-check"><input type="checkbox" data-gs-freeze-confirm '+(ready?'':'disabled')+'> <span>Confirm dosarul intern în forma salvată. Înțeleg că va deveni numai pentru consultare și că depunerea rămâne distinctă.</span></label>'+btn('freeze','Îngheață versiunea internă',true,true,'data-gs-freeze-button')), 'gs-accent');
}
export function grantStudioHTML(context,query=''){
 const c=context,step=STEPS.find(x=>x[0]===c.stage)||STEPS[0];
 const content=c.stage==='documents'?documents(c):c.stage==='project'?project(c):c.stage==='finances'?finances(c):c.stage==='final'?final(c,query):requirements(c);
 const index=STEPS.indexOf(step);
 return '<div class="grant-studio"><header class="gs-hero"><div class="gs-hero-actions">'+btn('back','← Dosare',false,false,'aria-label="Înapoi la dosarele de finanțare"')+btn('reload','Reîncarcă',false,false,'aria-label="Reîncarcă ultima versiune"')+safeLink(c.review.source_url,'Apel oficial')+'</div><div class="gs-hero-main"><div><span class="eyebrow">STUDIO PRIVAT · HARVEST CONTA</span><h2>'+esc(c.review.title)+'</h2><p>'+esc(c.clientName||'Firma selectată')+' · '+(c.frozen?'Versiune înghețată':c.readonly?'Numai consultare':'Dosar în lucru')+'</p></div><div class="gs-step-count"><strong>'+String(index+1).padStart(2,'0')+'</strong><span>/ 05</span></div></div></header><nav class="gs-steps" aria-label="Etapele dosarului">'+STEPS.map(([id,title,desc],i)=>'<button type="button" data-gs-act="stage:'+id+'" '+(step[0]===id?'aria-current="step"':'')+'><span class="gs-step-number">'+(i+1)+'</span><span><strong>'+esc(title)+'</strong><small>'+esc(desc)+'</small></span></button>').join('')+'</nav><p class="gs-boundary">Nu trimitem documente sau datele firmei la finanțatori. Cererea, regulile și depunerea se verifică în portalul oficial.</p>'+(c.reviewStale||c.stale.size?'<p class="notice warn" role="alert">Fișa ori '+c.stale.size+' dovezi necesită reconfirmare înainte de înghețare. Verifică din nou datele și sursele originale.</p>':'')+'<div class="gs-stage-head"><span class="eyebrow">PASUL '+(index+1)+' DIN '+STEPS.length+'</span><h2>'+esc(step[1])+'</h2><p>'+esc(step[2])+'</p></div><div class="gs-context-help"><strong>'+esc(c.readonly?'Consultă etapa salvată':c.stage==='final'?'Verifică înainte de înghețare':'Completează și salvează această etapă')+'</strong><p>'+esc(c.readonly?'Versiunea rămâne neschimbată.':c.stage==='final'?'Clarifică punctele rămase. Depunerea este separată, în portalul oficial.':'Poți reveni la oricare etapă; câmpurile necunoscute rămân neconfirmate.')+'</p></div><div class="gs-content">'+content+'</div><footer class="gs-footer"><div class="gs-status" data-gs-status role="status">'+(c.dirty?'Modificări nesalvate':c.frozen?'Versiune internă înghețată':'Ultima versiune disponibilă')+'</div><p class="gs-error" data-gs-error role="alert"></p>'+(!c.readonly?'<label class="gs-check"><input type="checkbox" data-gs-save-confirm> <span>Confirm salvarea datelor, surselor și referințelor declarate în dosarul privat.</span></label>'+btn('save','Salvează și recalculează',true,true,'data-gs-save-button'):'')+'<div class="gs-button-row">'+btn('stage:'+STEPS[Math.max(0,index-1)][0],'← Etapa anterioară',false,index===0)+btn('stage:'+STEPS[Math.min(4,index+1)][0],'Etapa următoare →',false,index===4)+'</div></footer></div>';
}
const localIds=d=>[...new Set([...(d.budget.guide.evidenceReferences||[]),...d.budget.lines.flatMap(x=>x.evidenceReferences||[]),...d.checklist.flatMap(x=>x.evidenceReferences||[])])];
const unsignedTypes={amount:[false,100_000_000_000],signed:[true,100_000_000_000],rate:[false,10_000],sensitivity:[true,100_000]};
export function mountGrantStudio(el,{api,post=(path,data)=>api(path,{method:'POST',body:JSON.stringify(data)}),review,initialStage='requirements',notify=()=>{},onBack=()=>{},onUpload=()=>{},onOpenDocument=()=>{}}){
 const client=String(review.client_id),reviewId=String(review.id),query=new URLSearchParams({client,review:reviewId}).toString();
 let ctx=null,disposed=false,loadEpoch=0,busy=false,packAbort=null;
 let raw=new Map(),versions=new Map(),docMeta=new Map();
 const live=()=>!disposed&&el.isConnected,find=s=>el.querySelector(s);
 function error(message){const x=find('[data-gs-error]');if(x)x.textContent=String(message||'');else notify(String(message||''));}
 function loading(on){busy=on;el.setAttribute('aria-busy',String(on));if(on){for(const b of el.querySelectorAll('button,input,select,textarea')){if(!b.disabled){b.dataset.gsBusy='1';b.disabled=true}}}else{for(const b of el.querySelectorAll('[data-gs-busy]')){delete b.dataset.gsBusy;b.disabled=false}sync();}}
 function sync(){
  if(!ctx)return;
  const wrap=find('.grant-studio');if(wrap)wrap.classList.toggle('gs-is-dirty',ctx.dirty);
  const state=find('[data-gs-status]');if(state)state.textContent=ctx.dirty?'Modificări nesalvate':ctx.frozen?'Versiune internă înghețată':ctx.record?'Versiune salvată':'Nu există încă o versiune salvată';
  const save=find('[data-gs-save-button]'),saveConfirm=find('[data-gs-save-confirm]');if(save)save.disabled=busy||ctx.readonly||!saveConfirm?.checked;
  const freeze=find('[data-gs-freeze-button]'),freezeConfirm=find('[data-gs-freeze-confirm]');if(freeze)freeze.disabled=busy||ctx.readonly||ctx.dirty||ctx.reviewStale||ctx.stale.size>0||!ctx.calculation?.readyToFreeze||!freezeConfirm?.checked;
  const pack=find('[data-gs-pack-download]');if(pack)pack.disabled=busy||!ctx.packPreview||!find('[data-gs-pack-confirm]')?.checked;
  if(freezeConfirm)freezeConfirm.disabled=busy||ctx.readonly||ctx.dirty||ctx.reviewStale||ctx.stale.size>0||!ctx.calculation?.readyToFreeze;
  for(const b of el.querySelectorAll('[data-gs-act="upload"],[data-gs-act^="open-doc:"]'))b.disabled=busy||ctx.dirty||(b.dataset.gsAct==='upload'&&ctx.readonly);
 }
 function render(focus=false){
  if(!live()||!ctx)return;el.innerHTML=grantStudioHTML(ctx,query);sync();
  if(focus){const h=find('.gs-stage-head h2');if(h){h.tabIndex=-1;h.focus({preventScroll:true});}}
 }
 function adopt(d,stage='requirements'){
  if(!d?.review||d.review.id!==reviewId)throw Error('Răspunsul nu aparține fișei selectate.');
  const record=d.record||null,draft=record?structuredClone(record.data):emptyGrantStudio(),frozen=record?.frozen||null;
  const previous=ctx;raw=new Map();versions=new Map((record?.evidence||[]).map(x=>[x.document_id,x]));
  docMeta=previous?.docMeta||new Map();
  for(const e of frozen?.evidence||[])docMeta.set(e.document_id,e);
  // A previous confirmation does not survive a changed review revision.
  if(d.review_stale&&!frozen)draft.budget.guide.currentReviewConfirmed=false;
  ctx={submissions:d.submissions||[],review:d.review,clientName:review.client_name,record,draft,raw,docMeta,calculation:d.readiness,stale:new Set(d.evidence_stale||[]),reviewStale:!!d.review_stale,frozen,readonly:!!frozen||!!d.review.archived_at,dirty:false,stage,docs:previous?.docs||[],offset:previous?.offset||0,next:previous?.next??null,loadedDocs:previous?.loadedDocs||false,loadingDocs:false,docError:''};
  if(frozen){
   ctx.review=frozen.review||d.review;
   ctx.calculation=frozen.readiness||d.readiness;
  }
  render();
 }
 async function load(){
  const n=++loadEpoch;el.innerHTML='<section class="gs-card"><h2>Studio de pregătire</h2><p role="status">Se încarcă dosarul privat…</p>'+btn('back','← Înapoi la dosare')+'</section>';
  try{const d=await api(BASE+'?'+query);if(!live()||n!==loadEpoch)return;adopt(d,STEPS.some(x=>x[0]===initialStage)?initialStage:'requirements');if(ctx.stage==='documents')void loadDocs(0);}catch(e){if(!live()||n!==loadEpoch)return;el.innerHTML='<section class="gs-card"><h2>Studio indisponibil</h2><p role="alert">'+esc(e.message)+'</p>'+btn('reload','Reîncearcă')+btn('back','← Înapoi la dosare')+'</section>';}
 }
 async function loadDocs(offset=0){
  if(!ctx||ctx.loadingDocs)return;const snapshot=ctx,n=++loadEpoch;ctx.loadingDocs=true;ctx.docError='';render();
  try{const d=await api(BASE+'/documents?'+query+'&offset='+offset);if(!live()||ctx!==snapshot||n!==loadEpoch)return;if(!Array.isArray(d.documents)||d.documents.some(x=>!x?.document_id||!x.source_hash||!x.source_version))throw Error('Lista originalelor este nevalidă.');ctx.docs=d.documents;ctx.loadedDocs=true;ctx.offset=offset;ctx.next=d.next??null;for(const doc of d.documents){if(versions.has(doc.document_id)&&versions.get(doc.document_id).source_version!==doc.source_version)ctx.stale.add(doc.document_id);docMeta.set(doc.document_id,doc);}}
  catch(e){if(live()&&ctx===snapshot&&n===loadEpoch)ctx.docError=e.message;}
  finally{if(live()&&ctx===snapshot&&n===loadEpoch){ctx.loadingDocs=false;render();}}
 }
 function markDirty({guide=false,checks=false,confirmation=false}={}){
  ctx.dirty=true;
  if(!confirmation)ctx.draft.budget.guide.currentReviewConfirmed=false;
  if(guide)ctx.draft.budget.guide.verified=false;
  if(guide||checks)ctx.draft.budget.guide.requirementsComplete=false;
  for(const k of ['currentReviewConfirmed','verified','requirementsComplete']){const f=find('[data-gs-path="budget.guide.'+k+'"]');if(f)f.checked=ctx.draft.budget.guide[k]}
  const cf=find('[data-gs-save-confirm]');if(cf)cf.checked=false;
  const ff=find('[data-gs-freeze-confirm]');if(ff)ff.checked=false;
  sync();
 }
 function invalidRaw(){
  for(const [path,value] of raw){
   const field=find('[data-gs-path="'+path+'"]');const type=field?.dataset.gsNumber||(/rateBps$/.test(path)?'rate':/ChangeBps$/.test(path)?'sensitivity':/openingCashCents$/.test(path)?'signed':'amount');
   try{const [signed,max]=unsignedTypes[type];const v=parseStudioDecimal(value,{signed,max});if(type==='sensitivity'&&v!==null&&v< -10000)throw Error('Modificarea nu poate fi sub −100 %.');pathSet(ctx.draft,path,v)}catch(e){return e.message}
  }
  return '';
 }
 function edit(e){
  if(e.target.matches('[data-gs-pack-confirm]')){sync();return;}
  if(!ctx||ctx.readonly||busy)return;
  const t=e.target;if(t.matches('[data-gs-save-confirm],[data-gs-freeze-confirm]')){sync();return}
  const path=t.dataset.gsPath;if(!path)return;
  if(path==='currency'&&t.value!==ctx.draft.currency){
   const d=ctx.draft,amounts=[d.budget.guide.capCents,...d.budget.lines.flatMap(x=>[x.netCents,x.vatCents]),d.forecast.openingCashCents,...d.forecast.months.flatMap(x=>[x.revenueCents,x.costCents,x.cashInCents,x.cashOutCents])];
   if(amounts.some(x=>x!==null)||[...raw.values()].some(x=>String(x).trim())){t.value=d.currency;error('Pentru a schimba moneda, golește întâi toate sumele. Nu convertim valorile automat.');return;}
  }
  let v=t.type==='checkbox'?t.checked:t.value;
  if(t.dataset.gsNumber){
   const kind=t.dataset.gsNumber,[signed,max]=unsignedTypes[kind];raw.set(path,v);
   try{v=parseStudioDecimal(v,{signed,max});if(kind==='sensitivity'&&v!==null&&v< -10000)throw Error('Modificarea nu poate fi sub −100 %.');pathSet(ctx.draft,path,v);t.setCustomValidity('');}
   catch(x){t.setCustomValidity(x.message);markDirty({guide:path.startsWith('budget.guide.'),checks:path.startsWith('checklist.')});return}
  }else pathSet(ctx.draft,path,v);
  const confirmation=['verified','requirementsComplete','currentReviewConfirmed'].some(k=>path==='budget.guide.'+k);
  markDirty({guide:!confirmation&&path.startsWith('budget.guide.'),checks:path.startsWith('checklist.'),confirmation});
 }
 function modifyArray(prefix,i,add){
  const arr=pathGet(ctx.draft,prefix);
  if(add)arr.push(add);else{
   arr.splice(i,1);
   const next=new Map();
   for(const [p,v] of raw){if(!p.startsWith(prefix+'.')){next.set(p,v);continue}const rest=p.slice(prefix.length+1),dot=rest.indexOf('.'),j=Number(rest.slice(0,dot));if(j===i)continue;next.set(prefix+'.'+(j>i?j-1:j)+rest.slice(dot),v)}
   raw.clear();for(const [p,v] of next)raw.set(p,v);
  }
  const ids=new Set(localIds(ctx.draft));for(const id of [...ctx.stale])if(!ids.has(id))ctx.stale.delete(id);
  markDirty({checks:prefix==='checklist'});render();
 }
 async function persist(action){
  if(!ctx||busy||ctx.readonly)return;
  const saving=action==='save',check=find(saving?'[data-gs-save-confirm]':'[data-gs-freeze-confirm]');if(!check?.checked)return;
  if(!saving&&(ctx.dirty||ctx.reviewStale||ctx.stale.size||!ctx.calculation?.readyToFreeze))return;
  const body={client,review:reviewId,review_revision:ctx.review.revision,revision:ctx.record?.revision??null,confirm:true};
  if(saving){
   const invalid=invalidRaw();if(invalid){error(invalid);return}
   if(ctx.reviewStale&&!ctx.draft.budget.guide.currentReviewConfirmed){error('Confirmă din nou revizia curentă în etapa Cerințe.');return}
   let ids;try{ids=grantStudioEvidenceIds(ctx.draft)}catch(e){error('Nu putem salva datele introduse. Verifică lunile consecutive, sumele și tipurile de câmpuri. '+e.message);return}
   if(ids.some(id=>!versions.has(id)||ctx.stale.has(id))){error('Reconfirmă originalele modificate sau elimină referințele înainte de salvare.');return}
   body.data=structuredClone(ctx.draft);
   body.evidence=ids.map(id=>{const x=versions.get(id);return {document_id:id,source_hash:x.source_hash,source_version:x.source_version}});
  }
  const snapshot=ctx,stage=ctx.stage;error('');loading(true);
  try{const d=await post(BASE+'/'+action,body);if(!live()||ctx!==snapshot)return;adopt(d,stage);notify(saving?'Dosar privat salvat și calcule actualizate.':'Versiune internă înghețată.');}
  catch(e){if(live()&&ctx===snapshot)error(e.message);}
  finally{if(live())loading(false)}
 }
 async function packAction(download){
  if(!ctx?.frozen||ctx.reviewStale||ctx.stale.size||busy)return;
  const snapshot=ctx,scope={client,review:reviewId,revision:ctx.frozen.frozen_revision};
  if(download&&(!ctx.packPreview||!find('[data-gs-pack-confirm]')?.checked))return;
  ctx.packError='';ctx.packProgress=download?'Se reverifică originalele…':'Se verifică dimensiunea și reviziile…';
  const progress=find('[data-gs-pack-progress]');if(progress)progress.textContent=ctx.packProgress;
  loading(true);packAbort=new AbortController();
  try{
   if(!download){ctx.packPreview=await loadGrantPackPreview(api,scope);ctx.packProgress='Previzualizare actuală. Confirmă dacă dorești pachetul.';}
   else{
    const bytes=await prepareGrantPack({api,scope,preview:ctx.packPreview,confirm:true,signal:packAbort.signal,onProgress:(n,total)=>{const msg='Verificare locală '+n+' din '+total+' originale…';const out=find('[data-gs-pack-progress]');if(out)out.textContent=msg;}});
    if(!live()||ctx!==snapshot)return;
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/zip'})),a=document.createElement('a');
    a.href=url;a.download='harvest-dosar-pregatire.zip';a.rel='noopener';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    ctx.packProgress='Pachetul privat a fost creat local. Verifică descărcările browserului.';ctx.packPreview=null;
   }
  }catch(e){if(live()&&ctx===snapshot){ctx.packError=e.message;ctx.packProgress='Niciun pachet incomplet nu a fost creat.';ctx.packPreview=null;}}
  finally{packAbort=null;if(live()&&ctx===snapshot){loading(false);render();}}
 }
 async function click(e){
  const b=e.target.closest('[data-gs-act]');if(!b||!el.contains(b)||b.disabled||busy)return;
  const [act,...args]=b.dataset.gsAct.split(':'),arg=args.join(':');
  if(act==='back'){if(ctx?.dirty&&!window.confirm('Ai modificări nesalvate. Revii la lista de dosare fără să salvezi?'))return;onBack();return}
  if(act==='reload'){if(ctx?.dirty&&!window.confirm('Renunți la modificările nesalvate și reîncarci ultima versiune?'))return;if(ctx)initialStage=ctx.stage;ctx=null;void load();return}
  if(!ctx)return;
  if(act==='stage'||act==='choose-docs'){
   const next=act==='choose-docs'?'documents':arg;if(!STEPS.some(x=>x[0]===next))return;ctx.stage=next;render(true);if(next==='documents'&&!ctx.loadedDocs)void loadDocs(0);return;
  }
  if(act==='refresh-docs'||act==='prev-docs'||act==='next-docs'){
   const offset=act==='prev-docs'?Math.max(0,ctx.offset-25):act==='next-docs'?ctx.next:ctx.offset;if(offset!=null)void loadDocs(offset);return;
  }
  if(act==='open-doc'){const doc=ctx.docs[Number(arg)];if(doc&&!ctx.dirty)try{await onOpenDocument(doc.document_id)}catch(e){error(e.message)}return;}
  if(act==='pack-preview'||act==='pack-download'){void packAction(act==='pack-download');return;}
  if(act==='submission'){
   const val=k=>find('[data-gs-sub="'+k+'"]').value;if(!find('[data-gs-sub-confirm]').checked){error('Bifează că ai confirmarea de la finanțator.');return}
   const snapshot=ctx,stage=ctx.stage;error('');loading(true);try{const d=await post(BASE+'/submission',{client,review:reviewId,revision:ctx.record.revision,submitted_on:val('submitted_on'),place:val('place'),number:val('number'),confirm:true});if(live()&&ctx===snapshot){adopt(d,stage);notify('Depunerea este consemnată.')}}catch(e){if(live()&&ctx===snapshot)error(e.message)}finally{if(live())loading(false)}return;
  }
  if(ctx.readonly)return;
  if(act==='new-guide'){
   const val=k=>find('[data-gs-new="'+k+'"]').value.trim(),picked=k=>[...el.querySelectorAll('[data-gs-new="'+k+'"]:checked')].map(x=>x.value),bad=invalidRaw();if(bad){error(bad);return}
   if(!val('url')||!val('version')||val('version')===ctx.draft.budget.guide.version&&val('url')===ctx.draft.budget.guide.url){error('Completează versiunea nouă a ghidului.');return}
   try{ctx.draft=applyNewGuide(ctx.draft,{url:val('url'),version:val('version'),date:val('date'),parts:picked('part'),lines:picked('line'),checks:picked('check')})}catch(e){error('Verifică linkul și versiunea ghidului nou.');return}
   raw.clear();markDirty({guide:true,checks:true});render();notify('Răspunsurile bifate cer acum reverificare. Salvează dosarul.');return;
  }
  if(act==='upload'){if(!ctx.dirty)try{await onUpload(client)}catch(e){error(e.message)}return;}
  if(act==='save'||act==='freeze'){void persist(act);return;}
  if(act==='add-check'&&ctx.draft.checklist.length<120)modifyArray('checklist',0,emptyCheck());
  else if(act==='add-line'&&ctx.draft.budget.lines.length<120)modifyArray('budget.lines',0,emptyLine());
  else if(act==='add-month'&&ctx.draft.forecast.months.length<60)modifyArray('forecast.months',0,emptyMonth());
  else if(act==='remove-check'||act==='remove-line'||act==='remove-month'){
   const prefix=act==='remove-check'?'checklist':act==='remove-line'?'budget.lines':'forecast.months',i=Number(arg);if(Number.isInteger(i)&&i>=0&&i<pathGet(ctx.draft,prefix).length)modifyArray(prefix,i,null);
  }else if(act==='link-doc'||act==='reconfirm-doc'){
   const i=Number(arg),doc=ctx.docs[i];if(!doc)return;
   const select=find('[data-gs-doc-target="'+i+'"]'),path=select?.value;
   const allowed=new Set(['budget.guide.evidenceReferences',...ctx.draft.checklist.map((_,j)=>'checklist.'+j+'.evidenceReferences'),...ctx.draft.budget.lines.map((_,j)=>'budget.lines.'+j+'.evidenceReferences')]);
   if(!allowed.has(path))return;
   const ids=localIds(ctx.draft);if(!ids.includes(doc.document_id)&&ids.length>=40){error('Limita dosarului este 40 de originale distincte.');return}
   if(act==='reconfirm-doc'){
    if(!ids.includes(doc.document_id)||!ctx.stale.has(doc.document_id))return;
    if(!window.confirm('Confirmi că ai verificat din nou originalul și actualitatea acestei dovezi pentru toate referințele sale?'))return;
   }else{
    const list=pathGet(ctx.draft,path);if(list.includes(doc.document_id)){
     if(ctx.stale.has(doc.document_id))error('Folosește Reconfirmă revizia dovezii, după verificare.');return;
    }
    if(ctx.stale.has(doc.document_id)){error('Reconfirmă mai întâi revizia acestui original, după verificare.');return;}
    list.push(doc.document_id);
   }
   versions.set(doc.document_id,doc);ctx.stale.delete(doc.document_id);markDirty({guide:true,checks:true});render();
  }else if(act==='unlink'){
   const i=Number(args.pop()),path=args.join(':'),list=pathGet(ctx.draft,path);if(!Array.isArray(list)||!Number.isInteger(i)||i<0||i>=list.length)return;
   const id=list[i];list.splice(i,1);if(!localIds(ctx.draft).includes(id))ctx.stale.delete(id);markDirty({guide:true,checks:true});render();
  }
 }
 el.addEventListener('click',click);el.addEventListener('input',edit);el.addEventListener('change',edit);
 void load();
 return ()=>{disposed=true;packAbort?.abort();loadEpoch++;el.removeEventListener('click',click);el.removeEventListener('input',edit);el.removeEventListener('change',edit);};
}
