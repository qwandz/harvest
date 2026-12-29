import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectSaftSource,SAFT_SOURCE_NAMESPACE,SAFT_SCHEMA_TEST_NAMESPACE} from '../src/saft-source-model.js';
import {inspectSaftLedgerControls} from '../src/saft-ledger-controls.js';
import {saftLedgerControlHTML} from '../src/saft-source-ui.js';
const enc=x=>new TextEncoder().encode(x);
const accounting=(id,opening,closing,side='Debit')=>'<Account><AccountID>'+id+'</AccountID><Opening'+side+'Balance>'+opening+'</Opening'+side+'Balance><Closing'+side+'Balance>'+closing+'</Closing'+side+'Balance></Account>';
const line=(id,n,side)=>'<TransactionLine><AccountID>'+id+'</AccountID><'+side+'Amount><Amount>'+n+'</Amount><CurrencyCode>EUR</CurrencyCode><CurrencyAmount>99.99</CurrencyAmount></'+side+'Amount></TransactionLine>';
const transaction=(lines,date='2026-01-13')=>'<Transaction><GLPostingDate>'+date+'</GLPostingDate>'+lines+'</Transaction>';
const source=({ns=SAFT_SOURCE_NAMESPACE,accounts=accounting('private-account-1','1.00','3.50')+accounting('private-account-2','1','3.5','Credit'),transactions=transaction(line('private-account-1','2.50','Debit')+line('private-account-2','2.50','Credit')),control='<NumberOfEntries>1</NumberOfEntries><TotalDebit>2.50</TotalDebit><TotalCredit>2.50</TotalCredit>',segments='1'}={})=>'<AuditFile xmlns="'+ns+'"><Header><AuditFileVersion>2.0</AuditFileVersion><AuditFileCountry>RO</AuditFileCountry><AuditFileDateCreated>2026-02-02</AuditFileDateCreated><Company><RegistrationNumber>12345678</RegistrationNumber></Company><DefaultCurrencyCode>RON</DefaultCurrencyCode><SelectionCriteria><SelectionStartDate>2026-01-01</SelectionStartDate><SelectionEndDate>2026-01-31</SelectionEndDate></SelectionCriteria><SegmentIndex>1</SegmentIndex><TotalSegmentsInsequence>'+segments+'</TotalSegmentsInsequence></Header><MasterFiles><GeneralLedgerAccounts>'+accounts+'</GeneralLedgerAccounts></MasterFiles><GeneralLedgerEntries>'+control+'<Journal>'+transactions+'</Journal></GeneralLedgerEntries></AuditFile>';
const run=async(xml,scope={clientCui:'12345678',reportPeriod:'2026-01'})=>{const b=enc(xml);return inspectSaftLedgerControls(b,await inspectSaftSource(b,scope))};
test('reconcile precise amounts, transaction count, account balance, never foreign amount or identifier',async()=>{
 const r=await run(source());assert.equal(r.status,'calculated');assert.equal(r.entry_count.match,true);assert.equal(r.total_debit.calculated,'2.50');assert.equal(r.total_credit.match,true);assert.equal(r.account_differences,0);assert.equal(r.balance_difference,'0.00');assert.equal(r.lines,2);assert.equal(r.unbalanced_transactions,0);assert.doesNotMatch(JSON.stringify(r),/private-account|12345678|99.99/);
 const prefixed=source().replace('xmlns="','xmlns:s="').replace(/<(\/?)([A-Z][A-Za-z]+)(?=[\s/>])/g,'<$1s:$2');assert.deepEqual(await run(prefixed),r);
});
test('report precise differences and ordinal positions; missing stated controls remain unknown',async()=>{
 const r=await run(source({transactions:transaction(line('private-account-1','2.49','Debit')+line('private-unknown','2.50','Credit'),'2026-02-01'),control:'<NumberOfEntries>2</NumberOfEntries><TotalDebit>2.50</TotalDebit>'}));
 assert.equal(r.status,'calculated');assert.equal(r.entry_count.match,false);assert.equal(r.total_debit.difference,'-0.01');assert.equal(r.total_credit.match,null);assert.equal(r.unmapped_lines,1);assert.equal(r.out_of_period_transactions,1);assert.equal(r.unbalanced_transactions,1);assert.equal(r.account_differences,2);assert.deepEqual(r.examples.unmapped_lines,[{journal:1,transaction:1,line:2}]);assert.equal(r.examples.transactions[0].difference,'-0.01');assert.doesNotMatch(saftLedgerControlHTML(r),/private-unknown/);
 assert.match(saftLedgerControlHTML(r),/Control aritmetic al registrului contabil/);
});
test('ambiguous data and unconfirmed scope fail closed without partial numbers',async()=>{
 for(const xml of [source({accounts:accounting('x','1','3')+accounting('x','1','3')}),source().replace('<Amount>2.50</Amount>','<Amount>2.50</Amount><Amount>3.50</Amount>'),source().replace('<Amount>2.50</Amount>','<Amount>2.501</Amount>'),source().replace('<GLPostingDate>2026-01-13</GLPostingDate>',''),source().replace('<ClosingDebitBalance>3.50</ClosingDebitBalance>','')]){
  const r=await run(xml);assert.deepEqual(Object.keys(r).sort(),['reason','status','version']);assert.equal(r.reason,'ambiguous_or_unsupported_structure');
 }
 for(const xml of [source({ns:SAFT_SCHEMA_TEST_NAMESPACE}),source({segments:'2'}),source().replace('12345678','12345679'),source().replace('2026-01-31','2026-01-30')])assert.equal((await run(xml)).reason,'scope_unconfirmed');
});
test('signed exact amounts and large balances use integer precision, absent controls not assumed zero',async()=>{
 const r=await run(source({accounts:accounting('d','9999999999999999.99','9999999999999999.98')+accounting('c','9999999999999999.99','9999999999999999.98','Credit'),transactions:transaction(line('d','-0.01','Debit')+line('c','-0.01','Credit')),control:''}));assert.equal(r.status,'calculated');assert.equal(r.account_differences,0);assert.equal(r.total_debit.calculated,'-0.01');assert.equal(r.entry_count.declared,null);assert.equal(r.total_debit.match,null);
});
