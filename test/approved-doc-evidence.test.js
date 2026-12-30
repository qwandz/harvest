import test from 'node:test';
import assert from 'node:assert/strict';
import {approvedDocumentEvidence,documentMinor,documentAmountLabel,renderApprovedDocumentEvidence,prepareDocumentJournal} from '../src/approved-doc-evidence.js';
const d=(id,kind,total,currency='RON',date='2026-12-28',status='approved')=>({id,kind,name:'Synthetic <'+id+'>',client_id:'firm',client_name:'Synthetic',status,data:{total,currency,date}});
test('approved document summary separates types/currency and flags missing rather than coercing zero',()=>{
 const docs=[d('a','receipt',null,'RON',''),d('b','receipt',''),d('c','receipt',undefined),d('d','receipt','1,01'),d('e','receipt',0),d('f','receipt','2.03','EUR'),d('g','invoice','0.10'),d('h','invoice','0.20','RON','2026-02-31','exported'),d('i','z',100),d('j','receipt',100,'RON','2026-12-28','review'),d('k','bank',500),d('l','receipt','2','')];
 const s=approvedDocumentEvidence(docs,{loadedCount:300});
 assert.equal(s.groups.receipt.count,7);assert.equal(s.groups.receipt.known,3);assert.equal(s.groups.receipt.totals.RON,101);assert.equal(s.groups.receipt.totals.EUR,203);assert.equal(s.groups.receipt.missingTotal,3);assert.equal(s.groups.receipt.missingCurrency,1);assert.equal(s.groups.invoice.totals.RON,30);assert.equal(s.groups.invoice.missingDate,1);assert.equal(s.groups.z.totals.RON,10000);assert.equal(s.incomplete.length,5);assert(s.possibleTruncation);
 assert.equal(documentAmountLabel(d('m','receipt','')),'Total lipsă / nevalid');
 assert.equal(documentAmountLabel(d('m','receipt',0)),'0,00 RON');
 for(const v of [null,undefined,'',' ',false,[],{},'1e3','0.123','1.00\n',NaN,Infinity,0.1+0.2])assert.equal(documentMinor(v),null);
 const html=renderApprovedDocumentEvidence(docs,{loadedCount:300});assert.match(html,/data-act="review:a"/);assert.match(html,/data-act="document-journal:d"/);assert.match(html,/Synthetic &lt;a&gt;/);assert.doesNotMatch(html,/Synthetic <a>/);assert.match(html,/Lista poate fi incompletă/);
});
test('draft preparation requires approved RON positive amount and real calendar date, no selected accounts',()=>{
 const v=prepareDocumentJournal(d('a','receipt','1,01'),'firm');assert.deepEqual(v.lines,[{side:'debit',amount:'1.01'},{side:'credit',amount:'1.01'}]);assert.equal(v.entry_date,'2026-12-28');assert.match(v.description,/Document Synthetic <a> · a/);
 for(const x of [d('x','receipt',null),d('x','receipt',0),d('x','receipt',1,'EUR'),d('x','receipt',1,'RON',''),d('x','receipt',1,'RON','2026-12-28','exported')])assert.throws(()=>prepareDocumentJournal(x,'firm'));
 assert.throws(()=>prepareDocumentJournal(d('x','receipt',1),'foreign'));
});
