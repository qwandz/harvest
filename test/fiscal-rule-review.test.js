import test from 'node:test';
import assert from 'node:assert/strict';
import {fiscalRuleCatalog,FISCAL_RULE_VERSIONS as V,FISCAL_REVIEW_LIMITS as L,reviewVatInvoice,reviewVatPeriod,reviewPayrollCase} from '../src/fiscal-rule-review.js';
const invoice=(over={})=>({rule_version:V.vat,client:'firm-1',invoice_ref:'invoice-1',source_sha256:'a'.repeat(64),issue_date:'2026-02-10',tax_point_date:'2026-02-10',direction:'sale',currency:'RON',treatment:'ordinary-domestic-taxable',confirmed:true,groups:[{rate:21,base_bani:10000,vat_bani:2100,treatment_confirmed:true},{rate:11,base_bani:25000,vat_bani:2750,treatment_confirmed:true}],total_base_bani:35000,total_vat_bani:4850,total_gross_bani:39850,...over});
const period=(invoices,over={})=>({rule_version:V.vat,client:'firm-1',period:'2026-02',confirmed_selection:true,invoices,...over});
const salary=(over={})=>({rule_version:V.payroll,client:'firm-1',period:'2026-11',employee_ref:'TEST-EMP-1',source_sha256:'d'.repeat(64),currency:'RON',scenario:'secondary-normal-full-taxable',gross_lei:8000,confirmed:true,...over});
test('catalog version/source/unsupported statuses, defensive fresh result',()=>{
 const c=fiscalRuleCatalog();
 assert.equal(c.pilot_only,true);assert.equal(c.statutory_filing,false);assert.equal(c.legal_validation,false);
 assert.equal(c.rules.length,2);assert.equal(c.rules[0].reviewed_through,'2026-12-29');
 assert(c.sources.some(s=>s.url.includes('D300_OPANAF_174_2026')));
 for(const code of ['D100','D101','D212','D390','D406','D700','A4202'])assert.equal(c.declarations.find(x=>x.code===code).status,'unsupported_calculation');
 for(const code of ['D300','D394','D112'])assert.equal(c.declarations.find(x=>x.code===code).status,'partial_review_only');
 c.rules[0].rates.push(99);assert.deepEqual(fiscalRuleCatalog().rules[0].rates,[21,11]);
});
test('synthetic standard and confirmed reduced rate bases, official article references',()=>{
 const r=reviewVatInvoice(invoice());
 assert.equal(r.status,'arithmetic_match');assert.deepEqual(r.issues,[]);
 assert.deepEqual(r.expected,{base_bani:35000,vat_bani:4850,gross_bani:39850});
 assert.deepEqual(r.groups.map(g=>[g.rate,g.expected_vat_bani,g.article]),[[21,2100,'291 alin. (1)'],[11,2750,'291 alin. (2)']]);
 assert.equal(r.source_sha256,'a'.repeat(64));assert.equal(r.legal_validation,false);
 assert(!Object.hasOwn(r,'tax_due'));
});
test('positive group rounding is exactly half up; no floating point arithmetic',()=>{
 const b=invoice({groups:[{rate:21,base_bani:50,vat_bani:11,treatment_confirmed:true},{rate:11,base_bani:50,vat_bani:6,treatment_confirmed:true}],total_base_bani:100,total_vat_bani:17,total_gross_bani:117});
 const r=reviewVatInvoice(b);assert.equal(r.status,'arithmetic_match');assert.equal(r.expected.vat_bani,17);
 assert.deepEqual(r.groups.map(g=>g.expected_vat_bani),[11,6]);
});
test('differences require review; original declared amounts are retained without overwriting',()=>{
 const b=invoice({groups:[{rate:21,base_bani:10000,vat_bani:2099,treatment_confirmed:true}],total_base_bani:9999,total_vat_bani:2100,total_gross_bani:12098});
 const r=reviewVatInvoice(b);assert.equal(r.status,'review_required');
 assert.deepEqual(r.issues.map(i=>i.code),['vat_group_difference','base_total_difference','vat_total_difference','gross_total_difference']);
 assert.deepEqual(r.stated,{base_bani:9999,vat_bani:2100,gross_bani:12098});
 assert.equal(r.expected.vat_bani,2100);assert.equal(b.groups[0].vat_bani,2099);
});
test('unsupported legal cases, dates, versions and ambiguous confirmation refuse calculation',()=>{
 for(const b of [
  invoice({rule_version:'other'}),invoice({confirmed:1}),invoice({currency:'EUR'}),invoice({direction:'out'}),
  ...['reverse-charge','cash-accounting','exempt','import','credit-note','advance','transitional-housing','other'].map(treatment=>invoice({treatment})),
  invoice({issue_date:'2026-02-11'}),invoice({issue_date:'2026-02-30',tax_point_date:'2026-02-30'}),
  invoice({issue_date:'2025-07-31',tax_point_date:'2025-07-31'}),invoice({issue_date:'2026-12-30',tax_point_date:'2026-12-30'}),
  invoice({groups:[{rate:9,base_bani:100,vat_bani:9,treatment_confirmed:true}]}),
  invoice({groups:[{rate:11,base_bani:100,vat_bani:11,treatment_confirmed:false}]}),
  invoice({source_sha256:'0'.repeat(64)}),invoice({source_sha256:'BAD'}),invoice({extra:true})
 ])assert.throws(()=>reviewVatInvoice(b),{code:'unsupported_fiscal_case'});
});
test('source boundaries 2025-08-01 and 2026-12-29 inclusive',()=>{
 for(const date of ['2025-08-01','2026-12-29']){
  assert.equal(reviewVatInvoice(invoice({issue_date:date,tax_point_date:date})).status,'arithmetic_match');
 }
});
test('invalid number formats, duplicate rate groups and excessively large values fail closed',()=>{
 for(const base_bani of [-1,-0,0,1.1,'100',NaN,Infinity,L.max_bani+1]){
  assert.throws(()=>reviewVatInvoice(invoice({groups:[{rate:21,base_bani,vat_bani:1,treatment_confirmed:true}]})));
 }
 const g={rate:21,base_bani:100,vat_bani:21,treatment_confirmed:true};
 assert.throws(()=>reviewVatInvoice(invoice({groups:[g,g]})));
 assert.throws(()=>reviewVatInvoice(invoice({groups:[{rate:21,base_bani:L.max_bani,vat_bani:210000000000,treatment_confirmed:true}]})),/limita/);
});
test('period groups only matching selected sources, D300 sales evidence mapped to 9/10 without purchasing deductions',()=>{
 const p=reviewVatPeriod(period([invoice(),invoice({direction:'purchase',invoice_ref:'invoice-2',source_sha256:'b'.repeat(64)})]));
 assert.equal(p.selected_count,2);assert.equal(p.status,'arithmetic_match');assert.equal(p.period_completeness_proven,false);
 assert.deepEqual(p.groups.map(g=>[g.direction,g.rate,g.base_bani,g.invoice_vat_bani]),[['purchase',21,10000,2100],['purchase',11,25000,2750],['sale',21,10000,2100],['sale',11,25000,2750]]);
 assert.deepEqual(p.d300_sales_evidence.rows,[{row:'9',rate:21,observed_base_bani:10000,observed_invoice_vat_bani:2100},{row:'10',rate:11,observed_base_bani:25000,observed_invoice_vat_bani:2750}]);
 assert.equal(p.d300_sales_evidence.partial_evidence_only,true);assert.equal(p.d300_sales_evidence.unit,'bani');assert.equal(p.source_refs.length,2);
 assert(!Object.hasOwn(p,'deductible_vat'));assert(!Object.hasOwn(p,'payable_vat'));
});
test('period declines duplicate sources, cross-client source, previous month, empty population, precomputed projection, unconfirmed selection',()=>{
 const a=invoice();
 for(const b of [period([a,a]),period([a,invoice({invoice_ref:'invoice-2'})]),period([a,invoice({source_sha256:'b'.repeat(64)})]),period([a,invoice({client:'firm-2',source_sha256:'b'.repeat(64),invoice_ref:'invoice-2'})]),period([invoice({issue_date:'2026-01-10',tax_point_date:'2026-01-10'})]),period([]),period([reviewVatInvoice(a)]),period([a],{confirmed_selection:false}),period(Array(501).fill(a))])assert.throws(()=>reviewVatPeriod(b));
});
test('period refuses subtotal when any source needs review; no historical D300 2026 row mapping',()=>{
 const p=reviewVatPeriod(period([invoice(),invoice({invoice_ref:'invoice-2',source_sha256:'b'.repeat(64),total_gross_bani:39851})]));
 assert.equal(p.status,'review_required');assert.equal(p.groups,null);assert.equal(p.d300_sales_evidence,null);
 assert.equal(p.issues[0].invoice_ref,'invoice-2');
 const historical=reviewVatPeriod(period([invoice({issue_date:'2025-09-01',tax_point_date:'2025-09-01'})],{period:'2025-09'}));
 assert.equal(historical.status,'arithmetic_match');assert.equal(historical.d300_sales_evidence,null);
});
test('VAT aggregate accumulates source-rounded amounts rather than recomputing period rounding',()=>{
 const a=invoice({groups:[{rate:21,base_bani:50,vat_bani:11,treatment_confirmed:true}],total_base_bani:50,total_vat_bani:11,total_gross_bani:61});
 const p=reviewVatPeriod(period([a,{...a,invoice_ref:'invoice-2',source_sha256:'b'.repeat(64)}]));
 assert.equal(p.groups[0].base_bani,100);assert.equal(p.groups[0].invoice_vat_bani,22);
});
test('synthetic secondary normal payroll exact whole lei: separate CAS/CASS, income tax, CAM and illustrative net',()=>{
 const r=reviewPayrollCase(salary());
 assert.equal(r.gross_lei,8000);assert.equal(r.cas_lei,2000);assert.equal(r.cass_lei,800);
 assert.equal(r.income_tax_base_lei,5200);assert.equal(r.income_tax_lei,520);assert.equal(r.cam_lei,180);
 assert.equal(r.illustrative_net_lei,4680);assert.equal(r.illustrative_employer_cost_lei,8180);
 assert.equal(r.individual_cam_allocation_only,true);assert.equal(r.legal_validation,false);
 const r2=reviewPayrollCase(salary({gross_lei:8400,period:'2026-01'}));assert.equal(r2.illustrative_net_lei,4914);assert.equal(r2.cam_lei,189);
});
test('payroll fails closed outside exact scenario, supported period, pseudonym and rounding-free guard',()=>{
 for(const b of [salary({gross_lei:7999}),salary({gross_lei:8000.5}),salary({gross_lei:8001}),salary({gross_lei:'8000'}),salary({gross_lei:L.max_gross_lei+1}),salary({confirmed:false}),salary({scenario:'main-employment'}),salary({scenario:'part-time-floor'}),salary({period:'2026-12'}),salary({period:'2025-12'}),salary({period:'2026-00'}),salary({currency:'EUR'}),salary({employee_ref:'1122334455667'}),salary({rule_version:'old'}),salary({benefits:[]})])assert.throws(()=>reviewPayrollCase(b),{code:'unsupported_fiscal_case'});
});
