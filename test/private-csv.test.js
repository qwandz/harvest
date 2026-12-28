import test from 'node:test';
import assert from 'node:assert/strict';
import {privateCsvCell} from '../src/reviewed-invoice-csv.js';
import {stockCountCSV} from '../src/stock-counts-ui.js';
import {replenishmentCSV} from '../src/stock-replenishment.js';
import {depreciationCSV} from '../src/asset-depreciation.js';
import {deferredSummaryCSV,deferredDetailCSV} from '../src/deferred-schedules-ui.js';
import {advanceSettlementCSV} from '../src/advance-settlement-ui.js';
import {draftBalanceCSV,draftActivityCSV} from '../src/draft-ledger-reports-ui.js';
import {invoiceEvidenceCSV} from '../src/invoice-evidence.js';
test('all new private CSV exports neutralize hidden and fullwidth formula prefixes, preserve signed exact integers',()=>{
 const hostile='\u200b＝formula';
 const plan={title:hostile,reference:'ref',direction:'expense',currency:'RON',start_period:'2026-12',end_period:'2026-12',months:1,amount_minor:100,current_minor:100,planned_to_minor:100,remaining_minor:0};
 const deferred={client:{name:hostile},period:'2026-12',plans:[plan]};
 const group={account_id:'a',code:'601',name:hostile,debit:0,credit:100,net_movement:-100,line_count:1,draft_count:1};
 const report={period:'2026-12',accounts:[group],selected_account:group,totals:{debit:100,credit:100,difference:0,lines:2,drafts:1},activity:[{source_id:'draft',source_revision:'rev',entry_date:'2026-12-01',line_no:1,description:hostile,side:'credit',amount:100,movement:-100,cumulative_movement:-100,opposite_accounts:[]}]};
 const outputs=[
  stockCountCSV({client_name:hostile,location_name:'loc',state:'draft',lines:[{sku:'P',name:hostile,unit:'kg',expected_milli:100,actual_milli:0,difference_milli:-100}]}),
  replenishmentCSV({state:'draft',lines:[{sku:'P',name:hostile,unit:'kg',actual:0,minimum:100,shortfall:100,planned:100,supplier:hostile}]}),
  depreciationCSV({asset_code:'A',asset_name:hostile,cost:100,residual:0,opening_accumulated:0,start_month:'2026-12',remaining_months:1,currency:'RON'}),
  deferredSummaryCSV(deferred),deferredDetailCSV(deferred,plan),
  advanceSettlementCSV({advance:{client_name:hostile,reference:'ref',holder:hostile,currency:'RON',amount_minor:100,expense_minor:0,return_minor:0,remaining_minor:100},entries:[{kind:'expense',reference:hostile,date:'2026-12-01',amount_minor:-100}]}),
  draftBalanceCSV(report,hostile),draftActivityCSV(report,hostile),
  invoiceEvidenceCSV({client:{name:hostile},period:'2026-12',from:'2026-12-01',to:'2026-12-31',included:[{id:'x',number:hostile,reasons:[],net_cents:100,vat_cents:0,gross_cents:100}],excluded:[]})
 ];
 for(const csv of outputs)assert(csv.includes('"\''+hostile+'"'),csv);
 assert.equal(privateCsvCell(-100),'"-100"');assert.equal(privateCsvCell(100),'"100"');
 for(const raw of ['\u200b=1','\u2060＋1','\t@foo','\uFEFF－10','\u2028=1'])assert.match(privateCsvCell(raw),/^"'/);
 assert.equal(privateCsvCell('A\r\nB'),'"A  B"');
 for(const csv of [outputs[0],outputs[5],outputs[6],outputs[7]])assert(csv.includes('"-100"'));
});
