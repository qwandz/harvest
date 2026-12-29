import test from 'node:test';
import assert from 'node:assert/strict';
import {annualMinor,buildOpening,buildBudget,buildPfa} from '../src/annual-finance-work.js';
const today='2026-12-28',project='01234567-89ab-4def-8123-456789abcdef';
const opening={cutover:'2026-12-01',invoice_source:'Export facturi',control_source:'Balanță parteneri',items:[{party:'P01',side:'receivable',currency:'RON',invoice:'A1',invoice_date:'2026-11-20',due:null,outstanding:'100.01'},{party:'P01',side:'receivable',currency:'RON',invoice:'A2',invoice_date:'2026-11-21',due:null,outstanding:'0.02'},{party:'P01',side:'payable',currency:'EUR',invoice:'B1',invoice_date:'2026-11-22',due:null,outstanding:'5.00'}],controls:[{party:'p01',side:'receivable',currency:'RON',balance:'100.03'},{party:'P02',side:'receivable',currency:'RON',balance:'3.00'}]};
test('Opening migration: separate partner, side and currency, exact matching and both missing directions',()=>{
 assert.equal(annualMinor('9999999999,99'),999999999999);
 for(const v of [0,-1,'-1','1e3','1.234','1\n',' 1'])assert.throws(()=>annualMinor(v));
 const {snapshot:s}=buildOpening(opening,today);assert.equal(s.matched,1);assert.equal(s.unresolved,2);assert.equal(s.comparison[0].difference_minor,0);assert.equal(s.comparison[0].items_minor,10003);assert.equal(s.comparison[1].status,'missing_control');assert.equal(s.comparison[2].status,'missing_items');assert.equal(s.comparison[2].difference_minor,-300);
 for(const x of [{control_source:' export  facturi '},{items:[opening.items[0],opening.items[0]]},{controls:[opening.controls[0],opening.controls[0]]},{items:[{...opening.items[0],invoice_date:'2026-12-02'}]}])assert.throws(()=>buildOpening({...opening,...x},today));
});
const months=[{month:'2026-11',plan_revenue:'100.01',plan_expense:'20.02',actual_revenue:'101.01',actual_expense:'19.99',actual_source:'Raport declarat',actual_on:'2026-11-30'},{month:'2026-12',plan_revenue:'100',plan_expense:'21',actual_revenue:null,actual_expense:null,actual_source:null,actual_on:null}];
const budget={target_type:'project',target_id:project,start:'2026-11',currency:'EUR',plan_source:'Estimare declarată',months};
test('Budget monthly comparison: missing actuals remain null, exact differences',()=>{
 const b=buildBudget(budget,today).snapshot;assert.equal(b.totals.plan_net,15899);assert.equal(b.months[0].net_difference,103);assert.equal(b.totals.actual_net,null);assert.equal(b.totals.complete,1);
 const full=buildBudget({...budget,months:[months[0],{...months[1],actual_revenue:'1',actual_expense:'0',actual_source:'Raport',actual_on:'2026-12-01'}]},today).snapshot;assert.equal(full.totals.actual_net,8202);assert.equal(full.totals.complete,2);
 for(const x of [{months:[months[0],{...months[1],month:'2027-01'}]},{months:[months[0],{...months[1],actual_revenue:'1'}]},{months:[{...months[0],actual_on:'2026-12-29'},months[1]]}])assert.throws(()=>buildBudget({...budget,...x},today));
});
const line={date:'2026-12-01',direction:'receipt',channel:'bank',category:'activity',currency:'RON',amount:'1.01',reference:'A1',description:'Sintetic',document_id:null};
test('PFA categories and channels are explicit, separate currencies and no fiscal/net conclusion',()=>{
 const d={period:'2026-12',source:'Evidență declarată',lines:[line,{...line,reference:'B1',direction:'payment',amount:'1.00'},{...line,reference:'EUR 1',currency:'EUR',category:'unclassified',amount:'5.00'}]};
 const s=buildPfa(d,today).snapshot;assert.equal(s.summary.length,2);assert.equal(s.summary[0].receipts_minor,101);assert.equal(s.summary[0].payments_minor,100);assert.equal(s.unclassified,1);assert.equal(s.summary[1].currency,'EUR');assert(!('tax' in s));
 assert.throws(()=>buildPfa({...d,lines:[line,{...line,reference:' a1 '}]},today));
 assert.throws(()=>buildPfa({...d,lines:[{...line,date:'2027-01-01'}]},today));
 assert.throws(()=>buildPfa({...d,lines:[{...line,category:'deductible'}]},today));
});
