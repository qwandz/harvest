import test from 'node:test';
import assert from 'node:assert/strict';
import {receiptScopeMatches} from '../src/saga-receipt-ui.js';

test('SAGA receipts require the exact loaded company and month',()=>{
 const batch={company:{id:'cab-a'},period:'2026-12'};
 assert.equal(receiptScopeMatches(batch,'cab-a','2026-12'),true);
 for(const [company,month] of [['cab-b','2026-12'],['cab-a','2027-01'],['','2026-12'],['cab-a','']]){
  assert.equal(receiptScopeMatches(batch,company,month),false);
 }
 assert.equal(receiptScopeMatches(null,'cab-a','2026-12'),false);
});
