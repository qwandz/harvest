// Public headline relevance aid, not article analysis, legal advice or a grant
// decision. Fixed Romanian explanations; no source text copied into output.
// Token/phrase cues only; no client facts, networking, AI or dependencies.
export const BRIEFING_RELEVANCE_VERSION=1;
export const BRIEFING_TOPIC_LABELS=Object.freeze({fiscal:'Fiscal',business:'Afaceri',funding:'Finanțări',other:'Alte știri'});
export const BRIEFING_TYPE_LABELS=Object.freeze({proposal:'Propunere / consultare',announcement:'Anunț',award:'Rezultat / atribuire menționată',call:'Apel menționat',report:'Raport / analiză',guidance:'Ghid / îndrumare',other:'Tip neconfirmat'});
const clean=title=>typeof title==='string'&&title.length<=500&&title.trim()&&!/[\p{Cc}\p{Cf}]/u.test(title)?
 title.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim():null;
// Conservative boundaries: VAT is not "private", tax is not taxi, grant is
// not migrant. Match known Romanian and English phrases, not broad substrings.
const fiscal=/\b(?:tva|vat|saf t|saft|d406|d300|d112|d394|d390|d212|d100|d101|e factura|efactura|e transport|etransport|e tva|spv|anaf|tax|taxes|taxation|taxpayer|taxpayers|fiscal|fiscala|fiscale|fiscali|impozit|impozite|impozitul|impozitului|impozitarea|declaratie unica|declaratii fiscale|declaratia fiscala|acciza|accizei|accize|accizelor|excise|cbam|customs|vamal|vamala|vamale|vamui(?:re|rii)|reverse charge|administrative cooperation|dac[1-9]|pillar (?:2|two))\b/;
const funding=/\b(?:finantare|finantarea|finantari|finantarii|finantat|finantate|cofinantare|nerambursabil|nerambursabila|nerambursabile|granturi|grant scheme|grant agreement|grant funding|grants for|grants awarded|grant recipients|funded projects|funding|co funding|call(?:s)? for (?:project )?proposals|apel(?:uri|ul)? (?:de )?(?:proiecte|finantare|selectie)|cerer(?:e|ea|i) de propuneri|horizon europe|orizont europa|innovation fund|fondul pentru (?:inovare|modernizare)|funding and tenders|de minimis|ajutor de stat|state aid|mysmis|lif[e] programme|programul life|fonduri europene|eu funds)\b/;
const business=/\b(?:imm|imm uri|sme|smes|small and medium (?:sized )?enterprises|entrepreneur(?:s|ship)?|antreprenor(?:i|ilor|iat)?|intreprinder(?:e|i|ilor)|afaceri|business(?:es)?|company law|corporate governance|insolvency|insolventa|economic outlook|economic forecast|prognoza economica|competitivitate(?:a)?|competitiveness|public procurement|achizitii publice|achizitiile publice|digitalizarea firmelor|market access|acces la piata|trade agreement|acord comercial|single market|piata unica|contabilitate|accounting|financial statements|situatii financiare|bilant|balanta|salariati|payroll)\b/;
const proposals=/\b(?:propun(?:e|ere|eri|erea|eri legislative)|proposed|proposes|proposal for (?:a |an |the )?(?:directive|regulation|decision|reform|law)|draft (?:law|regulation|directive|guidance|guidelines|rules|proposal)|proiect(?:ul)? (?:de )?(?:lege|ordonanta|ordin|hotarare|regulament|ghid|oug)|transparenta decizionala|consultare publica|public consultation|consultation on|consultation launched)\b/;
const awards=/\b(?:awarded|grant award|award decision|selected projects|projects selected|funded projects|finantari acordate|proiecte selectate|proiectele selectate|rezultatele selectiei|rezultatele evaluarii|rezultate apel|lista proiectelor (?:selectate|aprobate|finantate)|contracte semnate|signed grant agreements|winners of)\b/;
const reports=/\b(?:report|reports|reporting results|raport|rapoarte|raportul|analiza|analysis|study|studiu|studiul|survey|sondaj|statistics|statistici|results of (?:a |the )?(?:pilot|study)|rezultatele (?:testarii|proiectului pilot)|bilantul (?:activitatii|programului))\b/;
const guidance=/\b(?:ghid|ghiduri|ghidul|guide|guides|guidance|guidelines|manual|handbook|instruc(?:tiune|tiuni|tiunile)|tutorial|how to|questions and answers|intrebari si raspunsuri|faq|clarificari|corrigendum|regulile de accesare)\b/;
const calls=/\b(?:call(?:s)? for (?:project )?proposals|new funding call|funding call|call for applications|apel(?:uri|ul)? (?:de )?(?:proiecte|finantare|selectie)|cerer(?:e|ea|i) de propuneri|sesiun(?:e|ea|i) (?:de )?depunere|lansare(?:a)? (?:unui |unor )?apel|opens? (?:a |new )?call|launch(?:es|ed)? (?:a |new )?call|call deadline|heat auction|innovation fund auction)\b/;
const announcements=/\b(?:anunt|anunta|anuntul|prezinta|pune la dispozitie|comunicat|announcement|announces|announced|welcomes|agreement|acord|adopts|adoptat|adoptarea|extends|extension|prelungire|prelungeste|launches|launch|lansare|lansat|inaugurare|webinar|info day|infoday|conference|conferinta|calendar|termen|deadline|ordine? nr|ordinul nr|hotararea nr|directiva|directive|regulation|regulamentul)\b/;
const reason={
 fiscal:'Titlul conține indicii despre fiscalitate, raportare sau administrație fiscală.',
 business:'Titlul conține indicii despre mediul de afaceri sau activitatea întreprinderilor.',
 funding:'Titlul conține indicii despre finanțări, programe de sprijin sau apeluri.',
 other:'Titlul nu oferă indicii suficiente pentru această selecție.'
};
const next={
 proposal:'Citește propunerea și verifică stadiul consultării/adoptării și textul aplicabil; titlul nu stabilește obligații.',
 announcement:'Verifică anunțul oficial, datele exacte, destinatarii și eventualul act aplicabil.',
 award:'Verifică decizia și rezultatele oficiale; o atribuire menționată nu este un apel deschis.',
 call:'Verifică fișa apelului, ghidul și starea reală a depunerii; titlul nu dovedește deschiderea sau eligibilitatea.',
 report:'Citește metodologia și concluziile sursei; raportul nu stabilește automat obligații sau eligibilitate.',
 guidance:'Consultă versiunea actuală a ghidului și actele pe care le explică; nu deduce obligații doar din ghid.',
 other:'Deschide sursa pentru a verifica subiectul, stadiul și aplicabilitatea.'
};
// More specific title cues supply a useful next investigation, never a
// conclusion about an individual firm or a legal change.
const specific=[
 ['fiscal',/\b(?:tva|vat|e tva)\b/,'TVA / tratament fiscal','Verifică operațiunile și categoriile de contribuabili eventual vizate.'],
 ['fiscal',/\b(?:impozit(?:ul|ului|area|e)?|tax|taxes)\b/,'Impozite / tratament fiscal','Verifică tipul impozitului, perioada și contribuabilii eventual vizați.'],
 ['fiscal',/\b(?:acciza|accizei|accize|accizelor|excise)\b/,'Accize','Verifică produsul, perioada și condițiile exacte ale măsurii.'],
 ['fiscal',/\b(?:cbam|customs|vamal|vamala|vamale)\b/,'Vamă / comerț exterior','Verifică fluxurile de import/export și operatorii eventual vizați.'],
 ['fiscal',/\b(?:saft|saf t|d406|d300|d112|d394|d390|d212|d100|d101|efactura|e factura|spv)\b/,'Raportare / documente fiscale','Verifică formularul sau sistemul, versiunea și perioada aplicabilă.'],
 ['funding',/\b(?:horizon europe|orizont europa|innovation fund|programul life)\b/,'Program european de finanțare','Consultă catalogul apelurilor și ghidul actual pentru fiecare firmă.'],
 ['funding',/\b(?:finantare|finantarea|finantari|finantarii|funding|granturi|grant scheme)\b/,'Instrument de finanțare','Verifică dacă este un apel, un instrument financiar, un anunț sau un rezultat.'],
 ['business',/\b(?:imm|imm uri|sme|smes|intreprinder(?:e|i|ilor)|antreprenor(?:i|ilor|iat)?)\b/,'Întreprinderi / IMM','Verifică tipul de întreprindere și domeniul măsurii.']
];
const sourceFallback=new Map([['taxud','fiscal']]);
export function classifyBriefingHeadline(input={}){
 const {title,sourceId}=input??{};
 const raw=clean(title),s=raw?.replace(/\bafaceri interne\b/g,' ');
 if(!s)return {topic:'other',type:'other',reason:reason.other,nextCheck:next.other,relevant:false,basis:'none'};
 // Funding terms are distinct even on a broadly fiscal/business source.
 // A title's topic is not the legal/financial status of a call or business.
 let topic=funding.test(s)||calls.test(s)?'funding':fiscal.test(s)?'fiscal':business.test(s)?'business':'other';
 let basis=topic==='other'?'none':'headline';
 if(topic==='other'&&sourceFallback.has(sourceId)){topic=sourceFallback.get(sourceId);basis='specialized_source'}
 // CINEA publishes broader news as well. Only use its specialized remit
 // when a headline independently mentions project selection/award.
 if(topic==='other'&&sourceId==='cinea'&&awards.test(s)){topic='funding';basis='specialized_source'}
 // Stage/proposal beats generic "call"; awards/reports/guidance beat a call
 // mentioned as their subject. No stage is inferred solely from source ID.
 let type=proposals.test(s.replace(/\bcerer(?:e|ea|i) de propuneri\b/g,' '))?'proposal':topic==='funding'&&awards.test(s)?'award':reports.test(s)?'report':guidance.test(s)?'guidance':topic==='funding'&&calls.test(s)?'call':announcements.test(s)?'announcement':'other';
 if(topic==='other')type='other';
 const cue=specific.find(([t,match])=>t===topic&&match.test(s));
 return {topic,type,reason:cue?'Indiciu din titlu: '+cue[2]+'.':basis==='specialized_source'?(topic==='fiscal'?'Sursă specializată în fiscalitate; relevanța concretă a titlului trebuie confirmată.':'Sursă specializată și indiciu de selecție; verifică dacă este vorba de finanțare.'):reason[topic],
  nextCheck:next[type]+(cue?' '+cue[3]:''),relevant:topic!=='other',basis};
}
