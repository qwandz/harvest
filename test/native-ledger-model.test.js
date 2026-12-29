import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeLedger,appendNativeLedger,projectNativeLedger,NativeLedgerError,NATIVE_LEDGER_LIMITS} from '../src/native-ledger-model.js';
const chart=[
 {id:'cash',revision:'a1',code:'A',name:'Cont bancar fictiv'},
 {id:'capital',revision:'b1',code:'B',name:'Capital fictiv'},
 {id:'cost',revision:'c1',code:'C',name:'Cheltuială fictivă'},
 {id:'unused',revision:'d1',code:'D',name:'Cont neutilizat'}
];
const cfg=()=>({ledger_id:'ledger-demo',firm_id:'firm-demo',chart_revision:'v1',start_month:'2026-01',accounts:structuredClone(chart),
 opening:chart.map((a,i)=>({account_id:a.id,account_revision:a.revision,debit_bani:i===0?10000:0,credit_bani:i===1?10000:0})),opening_confirmed:true});
const create=()=>createNativeLedger(cfg());
const line=(a,side,amount_bani)=>({account_id:a.id,account_revision:a.revision,side,amount_bani});
const post=(id='p1',date='2026-01-12',amount=1234)=>({id,type:'post',date,description:'Achiziție fictivă',source_ref:'source-'+id,lines:[line(chart[2],'debit',amount),line(chart[0],'credit',amount)]});
const close=(month='2026-01',id='c1')=>({id,type:'close',month,review_note:'Revizuire pilot explicită'});
const reverse=(id='r1',date='2026-02-01',target_id='p1')=>({id,type:'reverse',date,target_id,reason:'Corecție fictivă'});
const failCode=(fn,expected)=>assert.throws(fn,e=>e instanceof NativeLedgerError&&e.code===expected);
test('requires balanced explicit opening for all fixed chart accounts',()=>{
 let c=cfg();c.opening.pop();failCode(()=>createNativeLedger(c),'accounts');
 c=cfg();c.opening[3]={...c.opening[0]};failCode(()=>createNativeLedger(c),'duplicate_opening');
 c=cfg();c.opening[0].debit_bani++;failCode(()=>createNativeLedger(c),'unbalanced_opening');
 c=cfg();c.opening_confirmed=false;failCode(()=>createNativeLedger(c),'config');
 c=cfg();c.accounts[1].code='A';failCode(()=>createNativeLedger(c),'duplicate_account');
 c=cfg();c.opening[2].debit_bani=1.23;failCode(()=>createNativeLedger(c),'opening');
 c=cfg();c.opening[2].account_revision='wrong';failCode(()=>createNativeLedger(c),'opening');
});
test('immutable state snapshots, balanced exact activity and zero accounts',()=>{
 const c=cfg(),s=createNativeLedger(c),p=post();
 c.accounts[0].name='mutated';const t=appendNativeLedger(s,p);p.lines[0].amount_bani=1;
 assert.equal(s.events.length,0);assert.equal(t.events.length,1);
 assert.ok(Object.isFrozen(t.events[0].lines[0]));assert.equal(t.events[0].lines[0].amount_bani,1234);
 const r=projectNativeLedger(JSON.parse(JSON.stringify(t)),'2026-01');
 assert.equal(r.trial_balance.find(a=>a.account_id==='cash').closing.debit_bani,8766);
 assert.equal(r.trial_balance.find(a=>a.account_id==='cost').closing.debit_bani,1234);
 assert.equal(r.trial_balance.find(a=>a.account_id==='unused').closing.debit_bani,0);
 assert.deepEqual(r.totals.turnover,{debit_bani:1234,credit_bani:1234});
 assert.equal(r.general_ledger.find(a=>a.account_id==='cash').activity[0].balance_after.debit_bani,8766);
 assert.equal(r.journal[0].sequence,1);assert.equal(r.coverage.statement_complete,false);
 assert.equal(r.coverage.statutory,false);assert.equal(r.coverage.externally_verified,false);
});
test('rejects duplicate identity/source, imbalanced, noninteger, malformed and stale account input',()=>{
 const s=appendNativeLedger(create(),post());
 failCode(()=>appendNativeLedger(s,post()),'event_id');
 const dup=post('p2');dup.source_ref='source-p1';failCode(()=>appendNativeLedger(s,dup),'duplicate_source');
 const stale=post('p2');stale.lines[1].account_revision='stale';failCode(()=>appendNativeLedger(s,stale),'line');
 const invalid=post('p2');invalid.lines[1].amount_bani=1;failCode(()=>appendNativeLedger(s,invalid),'unbalanced_post');
 const self=post('p2');self.lines=[line(chart[0],'debit',1),line(chart[0],'credit',1)];failCode(()=>appendNativeLedger(s,self),'unbalanced_post');
 for(const n of [0,-1,1.01,'10',Infinity,Number.MAX_SAFE_INTEGER])failCode(()=>appendNativeLedger(s,post('p2','2026-01-12',n)),'line');
 failCode(()=>appendNativeLedger(s,{...post('p2'),additional:true}),'posting');
});
test('chronology, valid calendar and monthly close enforce ordered active period',()=>{
 let s=appendNativeLedger(create(),post());
 failCode(()=>appendNativeLedger(s,post('p2','2026-01-11')),'chronology');
 failCode(()=>appendNativeLedger(s,post('p2','2026-02-01')),'chronology');
 failCode(()=>appendNativeLedger(s,post('p2','2026-01-32')),'chronology');
 failCode(()=>appendNativeLedger(s,close('2026-02')),'close');
 s=appendNativeLedger(s,close());
 failCode(()=>appendNativeLedger(s,post('p2','2026-01-31')),'chronology');
 failCode(()=>appendNativeLedger(s,close('2026-01','c2')),'close');
 failCode(()=>appendNativeLedger(s,post('p2','2026-02-29')),'chronology');
 assert.equal(projectNativeLedger(s,'2026-01').period_state,'closed_internal');
 assert.equal(projectNativeLedger(s,'2026-02').period_state,'open');
 assert.equal(projectNativeLedger(s,'2026-02').trial_balance.find(a=>a.account_id==='cash').opening.debit_bani,8766);
 failCode(()=>projectNativeLedger(s,'2026-03'),'report_period');
});
test('reversal in next period is independent immutable opposite posting',()=>{
 let s=appendNativeLedger(create(),post());s=appendNativeLedger(s,close());s=appendNativeLedger(s,reverse());
 assert.equal(s.events[0].type,'post');assert.equal(s.events[2].target_id,'p1');assert.equal(s.events[2].lines,undefined);
 const jan=projectNativeLedger(s,'2026-01'),feb=projectNativeLedger(s,'2026-02');
 assert.equal(jan.journal.length,1);assert.equal(jan.trial_balance.find(a=>a.account_id==='cash').closing.debit_bani,8766);
 assert.equal(feb.journal[0].type,'reverse');assert.equal(feb.journal[0].sequence,3);
 assert.equal(feb.journal[0].lines[0].side,'credit');assert.equal(feb.journal[0].lines[1].side,'debit');
 assert.equal(feb.trial_balance.find(a=>a.account_id==='cash').closing.debit_bani,10000);
 assert.equal(feb.trial_balance.find(a=>a.account_id==='cost').closing.debit_bani,0);
 failCode(()=>appendNativeLedger(s,reverse('r2')),'reversal_target');
 failCode(()=>appendNativeLedger(s,reverse('r2','2026-02-01','r1')),'reversal_target');
 failCode(()=>appendNativeLedger(s,reverse('r2','2026-02-01','unknown')),'reversal_target');
});
test('a closed empty period is not a claim of economic inactivity or completeness',()=>{
 let s=appendNativeLedger(create(),close());
 const r=projectNativeLedger(s,'2026-01');
 assert.equal(r.period_state,'closed_internal');assert.equal(r.coverage.observed_postings,0);
 assert.equal(r.coverage.statement_complete,false);assert.equal(r.coverage.statutory,false);
 assert.deepEqual(r.totals.opening,r.totals.closing);
 failCode(()=>projectNativeLedger({...s,events:[{...s.events[0],month:'2026-03'}]},'2026-01'),'close');
});
test('year change and leap date; cap refusal without silent truncation',()=>{
 const c=cfg();c.start_month='2023-12';
 let s=createNativeLedger(c);s=appendNativeLedger(s,close('2023-12','dec'));s=appendNativeLedger(s,close('2024-01','jan'));
 s=appendNativeLedger(s,post('p1','2024-02-29',NATIVE_LEDGER_LIMITS.amount_bani));
 assert.equal(projectNativeLedger(s,'2024-02').totals.turnover.debit_bani,NATIVE_LEDGER_LIMITS.amount_bani);
 let big={...create(),events:Array.from({length:NATIVE_LEDGER_LIMITS.events+1},(_,i)=>post('p'+i))};
 failCode(()=>projectNativeLedger(big,'2026-01'),'event_limit');
});
