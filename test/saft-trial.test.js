import test from 'node:test';
import assert from 'node:assert/strict';
import {trialComparison} from '../src/saft-trial.js';
test('D406 trial balance catches offsets, missing sections and partial files',()=>{
 const total={match:true,calculated:'2.10'};
 const r={company_match:true,period_match:true,metadata:{total_segments:1,sections:{Header:1,MasterFiles:1,GeneralLedgerEntries:1,SourceDocuments:1}},ledger_control:{status:'calculated',opening_net:'-1.00',closing_net:'-1.00',total_debit:total,total_credit:total,entry_count:{match:true},unbalanced_transactions:0,out_of_period_transactions:0,unmapped_lines:0,account_differences:0}};
 const values={opening_net:'-1',closing_net:'-1',total_debit:'2,10',total_credit:'2.10'};
 assert.equal(trialComparison(r,values).matched,true);
 assert.equal(trialComparison(r,{...values,total_debit:'2.11',total_credit:'2.11'}).matched,false);
 r.ledger_control.account_differences=1;assert.equal(trialComparison(r,values).matched,false);
 r.metadata.total_segments=2;assert.throws(()=>trialComparison(r,values));
 r.metadata.total_segments=1;r.metadata.sections.SourceDocuments=0;assert.throws(()=>trialComparison(r,values));
});
