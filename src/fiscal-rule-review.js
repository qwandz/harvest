// Pure, versioned calculation REVIEW. No returns, tax liability, posting or external calls.
// Monetary values are integer bani (VAT) or whole RON (the rounding-free payroll example).
const COD_FISCAL='https://static.anaf.ro/static/10/Anaf/legislatie/Cod_fiscal_norme_2023.htm';
const D300_GUIDE='https://static.anaf.ro/static/10/Anaf/formulare/D300_OPANAF_174_2026.pdf';
const VAT_RULE='RO-VAT-2025-08-01-2026-12-29-v1';
const PAYROLL_RULE='RO-PAYROLL-SECONDARY-2026-v1';
const LAST_REVIEWED='2026-12-29';
const MAX_BANI=1_000_000_000_000; // conservative per invoice/period bound, not statutory limit
const MAX_INVOICES=500;
const MAX_GROSS_LEI=1_000_000;
export const FISCAL_RULE_VERSIONS=Object.freeze({vat:VAT_RULE,payroll:PAYROLL_RULE});
export const FISCAL_REVIEW_LIMITS=Object.freeze({max_bani:MAX_BANI,max_invoices:MAX_INVOICES,max_gross_lei:MAX_GROSS_LEI});
function deny(message,code='unsupported_fiscal_case'){throw Object.assign(new Error(message),{code});}
function exact(v,keys){
 return v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
}
function must(v,msg){if(!v)deny(msg);}
function ref(v){return typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(v);}
function sha(v){return typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)&&!/^[0]+$/.test(v);}
function day(v){
 if(typeof v!=='string'||!/^20\d\d-\d\d-\d\d$/.test(v))return false;
 const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===v;
}
function month(v){return typeof v==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(v);}
function bani(v){return Number.isSafeInteger(v)&&v>=0&&v<=MAX_BANI&&!Object.is(v,-0);}
function add(a,b){
 const n=BigInt(a)+BigInt(b);must(n<=BigInt(MAX_BANI),'Totalul depășește limita de calcul pilot.');return Number(n);
}
function roundedVat(base,rate){return Number((BigInt(base)*BigInt(rate)+50n)/100n);}
function sourceInfo(){return {source_snapshot:LAST_REVIEWED,statutory_filing:false,legal_validation:false,pilot_only:true};}
const fiscalSources=()=>[
 {title:'Codul fiscal, ediția ANAF actualizată prin Legea 204/2026; norme HG 602/2025',url:COD_FISCAL},
 {title:'Legea 141/2025, art. II și dispoziții tranzitorii',url:'https://static.anaf.ro/static/10/Anaf/legislatie/L_141_2025.pdf'},
 {title:'Material informativ ANAF - cote TVA',url:'https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Cotele_de_TVA_09.2025.pdf'},
 {title:'D300 - OPANAF 174/2026, instrucțiuni',url:D300_GUIDE}
];
export function fiscalRuleCatalog(){
 return {...sourceInfo(),catalog_version:'2026-12-29-v1',sources:fiscalSources(),rules:[
  {id:VAT_RULE,label:'Control TVA pe facturi interne obișnuite în RON',effective_from:'2025-08-01',reviewed_through:LAST_REVIEWED,rates:[21,11],articles:['291 alin. (1)','291 alin. (2)','291 alin. (4)-(6)'],status:'calculation_review',forms:['D300','D394'],scope:'Cote confirmate de contabil, dată fiscală și emitere în aceeași zi, fără ajustări/avansuri/regimuri speciale, grupuri pozitive, baze deja determinate.',excludes:'Cote istorice/tranzitorii (inclusiv 9%), scutiri, taxare inversă, TVA la încasare, import/export/intracomunitar, corecții, deducere, pro-rata, curs valutar, completitudine fiscală.'},
  {id:PAYROLL_RULE,label:'Verificare aritmetică salariu secundar fără excepții',effective_from:'2026-01-01',reviewed_through:LAST_REVIEWED,rates_bps:{cas:2500,cass:1000,impozit:1000,cam:225},articles:['78 alin. (2) lit. b)','138 lit. a)','139 alin. (1) lit. a)','156','157 alin. (1) lit. a)','220^3 alin. (1)','220^4 alin. (1) lit. a)'],status:'calculation_review',forms:['D112'],scope:'Un contract individual în România, fără funcție de bază, condiții normale, luna completă, brut integral bază CAS/CASS/CAM, fără alte rețineri/beneficii, doar valori fără fracțiuni de leu la fiecare rezultat.',excludes:'Deducere personală, beneficii, excepții, plafon salarial minim, contracte speciale, concedii, indemnizații, fracțiuni/rotunjiri, venituri externe, calcul angajator cumulat.'}
 ],declarations:[
  {code:'D300',status:'partial_review_only',reason:'Rândurile 9/10: indicii de reconciliere pe facturi selectate; fără decont, TVA deductibilă sau de plată.'},
  {code:'D394',status:'partial_review_only',reason:'Verificare aritmetică facturi; fără clasificarea operațiunilor/partenerilor pentru declarație.'},
  {code:'D112',status:'partial_review_only',reason:'Caz salarial secundar strict; fără stat de salarii, date personale, declarație sau validare D112.'},
  ...['D100','D101','D205','D207','D212','D390','D406','D700','A4200','A4202','S1002','S1003','S1004','S1005'].map(code=>({code,status:'unsupported_calculation',reason:'Necesită reguli și versiuni proprii, încă neimplementate în acest modul.'}))
 ]};
}
const VAT_KEYS=['rule_version','client','invoice_ref','source_sha256','issue_date','tax_point_date','direction','currency','treatment','confirmed','groups','total_base_bani','total_vat_bani','total_gross_bani'];
const GROUP_KEYS=['rate','base_bani','vat_bani','treatment_confirmed'];
export function reviewVatInvoice(b){
 must(exact(b,VAT_KEYS),'Completează toate câmpurile de control TVA, fără câmpuri suplimentare.');
 must(b.rule_version===VAT_RULE,'Versiune TVA necunoscută; reselectează regula.');
 must(ref(b.client)&&ref(b.invoice_ref)&&sha(b.source_sha256),'Referința firmei, a facturii sau amprenta sursei nu este validă.');
 must(day(b.issue_date)&&day(b.tax_point_date)&&b.issue_date===b.tax_point_date&&b.tax_point_date>='2025-08-01'&&b.tax_point_date<=LAST_REVIEWED,'Dată fiscală în afara intervalului verificat, invalidă sau diferită de data emiterii.');
 must(['sale','purchase'].includes(b.direction)&&b.currency==='RON'&&b.treatment==='ordinary-domestic-taxable'&&b.confirmed===true,'Doar facturi interne obișnuite în RON, fără excepții, confirmate explicit.');
 must(Array.isArray(b.groups)&&b.groups.length>0&&b.groups.length<=2&&bani(b.total_base_bani)&&bani(b.total_vat_bani)&&bani(b.total_gross_bani),'Grupuri/totaluri în bani întregi necesare.');
 const seen=new Set(),issues=[];let base=0,statedVat=0,expectedVat=0;
 const groups=b.groups.map(g=>{
  must(exact(g,GROUP_KEYS)&&[11,21].includes(g.rate)&&!seen.has(g.rate)&&g.treatment_confirmed===true&&bani(g.base_bani)&&g.base_bani>0&&bani(g.vat_bani),'Fiecare grup trebuie să aibă o cotă unică (21/11), bază pozitivă, TVA și încadrare fiscală confirmată de contabil.');
  seen.add(g.rate);const expected=roundedVat(g.base_bani,g.rate);
  base=add(base,g.base_bani);statedVat=add(statedVat,g.vat_bani);expectedVat=add(expectedVat,expected);
  if(expected!==g.vat_bani)issues.push({code:'vat_group_difference',rate:g.rate,delta_bani:g.vat_bani-expected});
  return {rate:g.rate,base_bani:g.base_bani,stated_vat_bani:g.vat_bani,expected_vat_bani:expected,delta_bani:g.vat_bani-expected,article:g.rate===21?'291 alin. (1)':'291 alin. (2)'};
 }).sort((a,b)=>b.rate-a.rate);
 const statedGross=add(base,statedVat),expectedGross=add(base,expectedVat);
 for(const [code,declared,calculated] of [['base_total_difference',b.total_base_bani,base],['vat_total_difference',b.total_vat_bani,statedVat],['gross_total_difference',b.total_gross_bani,statedGross]]){
  if(declared!==calculated)issues.push({code,delta_bani:declared-calculated});
 }
 return {...sourceInfo(),rule_version:VAT_RULE,client:b.client,invoice_ref:b.invoice_ref,source_sha256:b.source_sha256,issue_date:b.issue_date,tax_point_date:b.tax_point_date,direction:b.direction,currency:'RON',status:issues.length?'review_required':'arithmetic_match',issues,groups,
  stated:{base_bani:b.total_base_bani,vat_bani:b.total_vat_bani,gross_bani:b.total_gross_bani},group_sum:{base_bani:base,vat_bani:statedVat,gross_bani:statedGross},expected:{base_bani:base,vat_bani:expectedVat,gross_bani:expectedGross},semantics:'Control aritmetic prin rotunjire la ban a TVA pe grupul de cotă. Diferențele cer verificare, nu dovedesc o factură fiscal invalidă. TVA deductibilă nu este calculată.'};
}
// Re-evaluate raw invoices. Never trust caller's precomputed "matched" objects.
// A period review covers only the explicitly selected population, not every fiscal operation.
export function reviewVatPeriod(b){
 must(exact(b,['rule_version','client','period','confirmed_selection','invoices'])&&b.rule_version===VAT_RULE&&ref(b.client)&&month(b.period)&&b.confirmed_selection===true,'Alege firma/luna și confirmă selecția de facturi.');
 must(b.period>='2025-08'&&b.period<='2026-12','Luna nu are regulă verificată.');
 must(Array.isArray(b.invoices)&&b.invoices.length>0&&b.invoices.length<=MAX_INVOICES,'Alege 1–500 facturi, fără a presupune lună fără activitate.');
 const seenRefs=new Set(),seenHashes=new Set();
 const invoices=b.invoices.map(input=>{
  const v=reviewVatInvoice(input);
  must(v.client===b.client&&v.tax_point_date.slice(0,7)===b.period,'Factura nu aparține firmei/perioadei selectate.');
  must(!seenRefs.has(v.invoice_ref)&&!seenHashes.has(v.source_sha256),'Factură sau original duplicat în selecție.');
  seenRefs.add(v.invoice_ref);seenHashes.add(v.source_sha256);return v;
 });
 const issues=invoices.filter(v=>v.issues.length).map(v=>({invoice_ref:v.invoice_ref,issues:v.issues}));
 const result={...sourceInfo(),rule_version:VAT_RULE,client:b.client,period:b.period,selected_count:invoices.length,observed_selection_only:true,period_completeness_proven:false,issues,source_refs:invoices.map(v=>({invoice_ref:v.invoice_ref,source_sha256:v.source_sha256})),groups:null,d300_sales_evidence:null,status:issues.length?'review_required':'arithmetic_match'};
 if(issues.length)return result; // no misleading partial roll-up or automatic corrections
 const groupMap=new Map();
 for(const v of invoices)for(const g of v.groups){
  const key=v.direction+':'+g.rate;
  const old=groupMap.get(key)||{direction:v.direction,rate:g.rate,invoice_count:0,base_bani:0,invoice_vat_bani:0};
  old.invoice_count++;old.base_bani=add(old.base_bani,g.base_bani);old.invoice_vat_bani=add(old.invoice_vat_bani,g.stated_vat_bani);groupMap.set(key,old);
 }
 result.groups=[...groupMap.values()].sort((a,b)=>a.direction.localeCompare(b.direction)||b.rate-a.rate);
 // D300 OPANAF 174/2026 is a 2026 form. Only observed *sales*; purchase VAT != deductible VAT.
 if(b.period.startsWith('2026-'))result.d300_sales_evidence={form:'D300',version:'OPANAF 174/2026',source:D300_GUIDE,partial_evidence_only:true,unit:'bani',rows:result.groups.filter(g=>g.direction==='sale').map(g=>({row:g.rate===21?'9':'10',rate:g.rate,observed_base_bani:g.base_bani,observed_invoice_vat_bani:g.invoice_vat_bani}))};
 return result;
}
// No prescribed rounding chosen: reject cases whose mathematical results are not all whole RON.
// Requires case confirmation by qualified accountant; no salary obligation or deduction inferred.
export function reviewPayrollCase(b){
 must(exact(b,['rule_version','client','period','employee_ref','source_sha256','currency','scenario','gross_lei','confirmed'])&&b.rule_version===PAYROLL_RULE,'Completează toate câmpurile cazului salarial și versiunea.');
 must(ref(b.client)&&ref(b.employee_ref)&&/^[A-Za-z]/.test(b.employee_ref)&&sha(b.source_sha256),'Referințe pseudonime și amprenta sursei sunt necesare.');
 must(month(b.period)&&b.period>='2026-01'&&b.period<='2026-11','Perioada salarială trebuie să fie o lună completă din 2026, deja încheiată la data sursei.');
 must(b.currency==='RON'&&b.scenario==='secondary-normal-full-taxable'&&b.confirmed===true,'Caz salarial neacoperit. Confirmă contractul secundar, luna completă, fără funcție de bază, condiții normale și brut integral impozabil, fără excepții.');
 must(Number.isSafeInteger(b.gross_lei)&&b.gross_lei>=8000&&b.gross_lei<=MAX_GROSS_LEI&&b.gross_lei%400===0,'Pentru exemplul fără rotunjiri, brutul trebuie să fie un multiplu de 400 lei, între 8.000 și 1.000.000 lei; limită pilot, nu plafon legal.');
 const gross=BigInt(b.gross_lei);
 const cas=gross*25n/100n,cass=gross*10n/100n,base=gross-cas-cass,impozit=base*10n/100n,cam=gross*225n/10_000n;
 return {...sourceInfo(),rule_version:PAYROLL_RULE,client:b.client,period:b.period,employee_ref:b.employee_ref,source_sha256:b.source_sha256,status:'calculation_review',currency:'RON',unit:'lei',gross_lei:Number(gross),cas_lei:Number(cas),cass_lei:Number(cass),income_tax_base_lei:Number(base),income_tax_lei:Number(impozit),cam_lei:Number(cam),illustrative_net_lei:Number(base-impozit),illustrative_employer_cost_lei:Number(gross+cam),individual_cam_allocation_only:true,semantics:'Exemplu aritmetic individual; nu stat de salarii, nu validează situația angajatului, nu obligație de plată sau D112. CAM se reconciliază la nivelul angajatorului.'};
}
