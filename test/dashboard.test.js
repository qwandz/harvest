import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardSummary,workflowNext,greetingName,dayGreeting} from '../src/dashboard.js';
test('dashboard counts true workflow state, not unsupported exports',()=>{
 const s=dashboardSummary([{status:'review'},{status:'approved',kind:'invoice',data:{currency:'RON'}},{status:'approved',kind:'z',data:{currency:'RON'}},{status:'approved',kind:'invoice',data:{currency:'EUR'}},{status:'exported'},{status:'rejected'}],[{}]);
 assert.deepEqual({...s},{review:1,approved:3,exported:1,rejected:1,invalid:0,ready:1,total:6,clients:1,completed:4,completion:67,capped:false});
 assert.equal(workflowNext(s).action,'filter:review');
});
test('empty cabinet prioritizes adding a client rather than fake data',()=>{
 const s=dashboardSummary([],[]);assert.equal(s.completion,0);assert.equal(workflowNext(s).action,'client-add');
 assert.equal(workflowNext(dashboardSummary([{status:'approved',kind:'invoice',data:{currency:'RON'}}],[{}])).action,'nav:exports');
});

test('Romanian greeting uses given name after family name',()=>{assert.equal(greetingName('Ionescu Andrei'),'Andrei');assert.equal(greetingName('  Ionescu   Ana Maria  '),'Ana');assert.equal(greetingName('Ioana'),'Ioana');assert.equal(greetingName(''),'contabil')});

test('damaged rows are not counted as ready or completed',()=>{const s=dashboardSummary([{status:'approved',kind:'invoice',data_issue:'invalid_json',data:null},{status:'exported',data_issue:'invalid_json'},{status:'review'}],[{}]);assert.equal(s.invalid,2);assert.equal(s.completed,0);assert.equal(s.ready,0);assert.equal(workflowNext(s).action,'filter:invalid')});

import {dashboardFocus} from '../src/dashboard.js';
import {DASHBOARD_NAV,WORKSPACE_SECTIONS,workspaceSection,routeAction} from '../src/workspace-navigation.js';
test('one dashboard focus uses saved overdue tasks, invalid documents and actionable next steps',()=>{
 const day='2026-12-27',client=[{}],due=[{status:'open',due_date:'2026-12-26',kind:'invoice'},{status:'done',due_date:'2026-12-25'},{status:'submitted',due_date:'2026-12-27'}];
 let focus=dashboardFocus(dashboardSummary([],[]),[],[],day);assert.equal(focus.next.action,'nav:harvest-ai');
 focus=dashboardFocus(dashboardSummary([{status:'approved',data_issue:'bad'}],client),due,[],day);assert.equal(focus.next.action,'filter:invalid');
 focus=dashboardFocus(dashboardSummary([{status:'review'}],client),due,[],day);assert.equal(focus.overdue,1);assert.equal(focus.next.action,'reminders-open:overdue');
 focus=dashboardFocus(dashboardSummary([{status:'review'}],client),[],[],day);assert.equal(focus.next.action,'filter:review');
 focus=dashboardFocus(dashboardSummary([],client),[],[{status:'submitted'}],day);assert.equal(focus.next.action,'nav:work');
 focus=dashboardFocus(dashboardSummary([{status:'approved',kind:'invoice',data:{currency:'RON'}}],client),[],[],day);assert.equal(focus.next.action,'nav:exports');
 focus=dashboardFocus(dashboardSummary([],client),[],[],day);assert.equal(focus.next.action,'upload');
});
test('navigation groups retain every existing accountant module and modal action without duplicates',()=>{
 const leaf=['home','harvest-ai','harvest-migration','historical-staging','historical-ledger','work','mail-inbox','supplier-gap-suggestions','activity-tariff-annex','owner-task-timer','engagement-evidence','practice-runbook','daily-review','monthly-readiness','documents','declaration-queue','declaration-profiles','declaration-work','efactura-local-audit','fiscal-artifact-package','saft-source','payroll-employees','payroll-monthly-time','payroll-absence-evidence','payroll-handoff','payroll-variable-evidence','private-client-digest','production-variance-evidence','product-contribution-evidence','taxi-desk','fiscal-news','grant-finder','grant-reviews','clients','practice-worklog','practice-fees','contract-renewal-decisions','team-firm-responsibilities','team-task-responsibilities','team-capacity','team-handover','practice-projects','practice-milestones','project-budget','monthly-quality','prospect-intake','hub','bank','receivable-followup-cases','sales-delivery-match','sales-pickpack','sales-rma','courier-settlements','marketplace-settlements','settlement-bank-compare','settlement-exception-review','retail-tender-review','bank-expected-accounts','bank-statement-controls','bank-continuity','bank-row-review','cashbook','tracker','invoice-installments','cash-forecast','fx-review','balance-confirmation','payment-proposals','counterparties','partner-aging','management','z-evidence','commercial','commercial-occurrence-reviews','commercial-meter-worksheets','customer-orders','partner-price-lists','cost-centres','deferred-schedules','asset-depreciation','advance-settlement','stock-work','stock-counts','stock-replenishment','stock-recipes','stock-lots','stock-landed-cost','asset-custody','vehicle-fuel','supplier-quotes','purchase-commitments','purchase-receipts','procurement-match','work-assets','work-accounts','journal-drafts','draft-report-views','current-account-rollforward','fiscal-account-comparison','spv-authority-register','draft-account-activity','draft-trial-balance','invoice-evidence','document-security-review','payment-instrument-evidence','archive','connections','sorted-cabinet','connectors','anaf','exports','export-manifest-control','export-import-results','recovery-integrity','audit'];
 const routes=DASHBOARD_NAV.map(x=>x[0]);assert.equal(WORKSPACE_SECTIONS.length,13);assert.equal(new Set(routes).size,routes.length);
 for(const r of leaf){assert.ok(routes.includes(r),r);if(r!=='home')assert.ok(workspaceSection(r),r);}
 for(const r of ['reminders-open','onboarding-open','team-manager','account-security'])assert.ok(WORKSPACE_SECTIONS.some(g=>g.items.some(([id])=>routeAction(id)===r)));
 for(const g of WORKSPACE_SECTIONS){assert.equal(workspaceSection(g.id),g);assert.ok(routes.includes(g.id));}
});
test('the greeting and the date follow the clock in Romania, in winter and in summer',()=>{
 const at=t=>dayGreeting(new Date(t));
 assert.deepEqual(at('2027-01-01T05:06:00Z'),{hello:'Bună dimineața',date:'Vineri, 1 ianuarie 2027'});
 assert.deepEqual(['2027-01-01T02:59:00Z','2027-01-01T03:00:00Z','2027-01-01T09:59:00Z','2027-01-01T10:00:00Z','2027-01-01T15:59:00Z','2027-01-01T16:00:00Z','2027-07-01T09:00:00Z'].map(t=>at(t).hello),['Bună seara','Bună dimineața','Bună dimineața','Bună ziua','Bună ziua','Bună seara','Bună ziua']);
 assert.equal(at('2027-01-01T22:30:00Z').date,'Sâmbătă, 2 ianuarie 2027');
});
