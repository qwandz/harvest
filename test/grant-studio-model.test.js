import assert from 'node:assert/strict';
import { test } from 'node:test';
import {emptyGrantStudio,validateGrantStudio,calculateGrantStudio,grantStudioEvidenceIds} from '../src/grant-studio-model.js';

function fixture() {
  const m=emptyGrantStudio();
  Object.assign(m.budget.guide,{url:'https://example.org/guide',version:'v1',date:'2025-01-01',reviewedDate:'2025-02-01',
    rateBps:5000,capCents:6000,capRule:'capped',vatRule:'ineligible',rateReference:'p. 1',capReference:'p. 2',
    vatReference:'p. 3',conditions:'Owner confirmed test conditions',conditionsReference:'p. 4',verified:true,
    requirementsComplete:true,currentReviewConfirmed:true,ownWritingRule:'prohibited',ownWritingReference:'p. 5',evidenceReferences:['guide-1']});
  m.budget.lines=[{id:'l1',label:'Equipment',netCents:15001,vatCents:2850,eligibility:'eligible',reference:'p. 6',evidenceReferences:['quote-2']},
    {id:'l2',label:'Other',netCents:3000,vatCents:570,eligibility:'ineligible',reference:'p. 7',evidenceReferences:['quote-2']}];
  m.forecast={months:[{month:'2025-01',revenueCents:10001,costCents:7000,cashInCents:8000,cashOutCents:5000},
    {month:'2025-02',revenueCents:9000,costCents:3000,cashInCents:7000,cashOutCents:8000}],
    openingCashCents:2000,revenueChangeBps:-1000,costChangeBps:1000,cashInChangeBps:-2000,cashOutChangeBps:500,
    assumptions:'Owner estimates, cash timings separate'};
  for (const k of Object.keys(m.project)) m.project[k]='Owner notes';
  m.checklist=[{id:'r1',label:'Registration',status:'confirmed',reference:'p. 8',rationale:'',evidenceReferences:['reg-3']},
    {id:'r2',label:'Optional partner',status:'not_applicable',reference:'p. 9',rationale:'No partner',evidenceReferences:[]}];
  return m;
}
test('empty draft has no financial aggregate or implied readiness',()=>{
  const m=emptyGrantStudio();
  assert.deepEqual(validateGrantStudio(m),m);
  const r=calculateGrantStudio(m);
  assert.equal(r.budget.totalGrossCents,null);
  assert.equal(r.budget.grantCents,null);
  assert.equal(r.forecast.base.revenueCents,null);
  assert.equal(r.readyToFreeze,false);
});
test('exact cents, cap, VAT treatment and both own contribution figures',()=>{
  const m=fixture(),r=calculateGrantStudio(m);
  assert.deepEqual(r.budget,{totalNetCents:18001,totalVatCents:3420,totalGrossCents:21421,eligibleCents:15001,grantCents:6000,
    eligibleOwnContributionCents:9001,ownContributionCents:15421});
  m.budget.guide.capCents=null; m.budget.guide.capRule='uncapped';
  assert.equal(calculateGrantStudio(m).budget.grantCents,7500);
  m.budget.guide.vatRule='eligible';
  assert.equal(calculateGrantStudio(m).budget.grantCents,8925);
});
test('incomplete/unverified rules, unknown eligibility and missing references never imply grant amount',()=>{
  for(const modify of [
    m=>{m.budget.guide.verified=false;}, m=>{m.budget.guide.capRule='unknown';},
    m=>{m.budget.guide.capCents=null;}, m=>{m.budget.guide.vatRule='unknown';},
    m=>{m.budget.guide.conditions='';},m=>{m.budget.guide.evidenceReferences=[];},
    m=>{m.budget.guide.rateBps=null;}, m=>{m.budget.lines[0].eligibility='unknown';},
    m=>{m.budget.lines[0].evidenceReferences=[];},m=>{m.budget.lines[0].vatCents=null;}
  ]) {const m=fixture(); modify(m); const r=calculateGrantStudio(m);
    assert.equal(r.budget.grantCents,null);assert.equal(r.readyToFreeze,false);}
});
test('forecasts calculate separate profit and cash scenarios, rounded per month',()=>{
  const m=fixture(),f=calculateGrantStudio(m).forecast;
  assert.deepEqual(f.base,{revenueCents:19001,costCents:10000,cashInCents:15000,cashOutCents:13000,profitCents:9001,closingCashCents:4000});
  assert.deepEqual(f.sensitivity,{revenueCents:17101,costCents:11000,cashInCents:12000,cashOutCents:13650,profitCents:6101,closingCashCents:350});
  assert.equal(f.months[0].base.closingCashCents,5000);
  m.forecast.months[0].revenueCents=null;
  m.forecast.cashInChangeBps=null;
  const partial=calculateGrantStudio(m).forecast;
  assert.equal(partial.base.revenueCents,null);
  assert.equal(partial.base.profitCents,null);
  assert.equal(partial.base.closingCashCents,4000);
  assert.equal(partial.sensitivity.closingCashCents,null);
  assert.equal(partial.sensitivity.costCents,11000);
});
test('checked evidence, owner-confirmed completeness and restrictions are necessary even for saved draft',()=>{
  const m=fixture(); assert.equal(calculateGrantStudio(m).readyToFreeze,true);
  assert.deepEqual(grantStudioEvidenceIds(m),['guide-1','quote-2','reg-3']);
  m.budget.guide.requirementsComplete=false;
  assert.equal(calculateGrantStudio(m).readyToFreeze,false);
  m.budget.guide.requirementsComplete=true;
  m.checklist[0].evidenceReferences=[];
  m.checklist[1].rationale='';
  assert.deepEqual(calculateGrantStudio(m).checklist,{total:2,confirmed:0,notApplicable:0,remaining:2});
  assert.equal(calculateGrantStudio(m).readyToFreeze,false);
  m.budget.guide.ownWritingRule='unknown';
  assert.ok(calculateGrantStudio(m).readinessIssues.some(x=>x.includes('redactarea proprie')));
});
test('bounds, types, identities, dates and currencies are validated',()=>{
  for(const modify of [
    m=>{m.currency='USD';},m=>{m.budget.guide.rateBps=10001;},m=>{m.budget.guide.verified='true';},
    m=>{m.budget.guide.url='javascript:alert(1)';},m=>{m.budget.guide.date='2025-02-30';},
    m=>{m.budget.lines[0].netCents=1.5;},m=>{m.budget.lines[0].netCents=-1;},
    m=>{m.budget.lines[0].netCents=Number.MAX_SAFE_INTEGER;},m=>{m.budget.lines[0].netCents='100';},
    m=>{m.budget.lines.push(m.budget.lines[0]);},m=>{m.checklist[0].evidenceReferences=['../bad'];},
    m=>{m.forecast.months[1].month='2025-03';},m=>{m.forecast.costChangeBps=-10001;},
    m=>{m.project.title='x'.repeat(4001);}
  ]) {const m=fixture();modify(m);assert.throws(()=>validateGrantStudio(m),/Invalid grant studio/);}
});
test('explicit zeros remain zeros, and negative opening cash is permitted',()=>{
  const m=fixture(); m.budget.guide.rateBps=0; m.forecast.openingCashCents=-100;
  assert.equal(calculateGrantStudio(m).budget.grantCents,0);
  assert.equal(calculateGrantStudio(m).forecast.base.closingCashCents,1900);
});
