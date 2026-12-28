import test from 'node:test';
import assert from 'node:assert/strict';
import {projectLedgerMigration,LEDGER_MIGRATION_HEADERS,LEDGER_MIGRATION_LIMITS} from '../src/ledger-migration-model.js';

const source='S-001',from='2026-01-01',to='2026-01-31',currency='RON';
const csv=(table,rows)=>[LEDGER_MIGRATION_HEADERS[table],...rows].map(row=>row.join(',')).join('\n');
const bal=(date,account,debit,credit)=>[source,date,account,currency,debit,credit];
const mov=(transaction,line,date,account,debit,credit)=>[source,transaction,line,date,account,currency,debit,credit];
const opening=[bal(from,'101',100,0),bal(from,'201',0,100),bal(from,'301',0,0)];
const transactions=[mov('T01','L01','2026-01-20','301',25,0),mov('T01','L02','2026-01-20','101',0,15),mov('T01','L03','2026-01-20','201',0,10)];
const closing=[bal(to,'101',85,0),bal(to,'201',0,110),bal(to,'301',25,0)];
const fixture=(o=opening,t=transactions,c=closing)=>({source,from,to,currency,opening:csv('opening',o),transactions:csv('transactions',t),closing:csv('closing',c)});
const invalid=(input,code)=>{
 const p=projectLedgerMigration(input);
 assert.equal(p.status,'invalid',JSON.stringify(p.issues));assert.equal(p.withheld,true);
 assert.equal(p.issues[0].code,code);assert.deepEqual(p.accounts,[]);
 assert.equal(p.totals,null);assert.equal(p.entries,null);
 assert.equal(p.transactions_count,0);assert.equal(p.lines_count,0);
};
test('exact compound transaction and per-account reconciliation preserve source records without posting',()=>{
 const p=projectLedgerMigration(fixture());
 assert.equal(p.status,'matched');assert.equal(p.withheld,false);assert.deepEqual(p.issues,[]);
 assert.equal(p.lines_count,3);assert.equal(p.transactions_count,1);
 assert.deepEqual(p.accounts.map(r=>[r.account,r.opening_debit_minor,r.opening_credit_minor,r.debit_minor,r.credit_minor,r.expected_debit_minor,r.expected_credit_minor,r.closing_debit_minor,r.closing_credit_minor,r.difference_minor]),[
 ['101',100,0,0,15,85,0,85,0,0],['201',0,100,0,10,0,110,0,110,0],['301',0,0,25,0,25,0,25,0,0]]);
 assert.deepEqual(p.totals,{opening_debit_minor:100,opening_credit_minor:100,debit_minor:25,credit_minor:25,closing_debit_minor:110,closing_credit_minor:110,expected_debit_minor:110,expected_credit_minor:110,difference_minor:0});
 assert.deepEqual(p.entries.transactions[0],{account:'301',currency:'RON',date:'2026-01-20',record:2,debit_minor:25,credit_minor:0,transaction_id:'T01',line_id:'L01'});
});
test('balanced totals cannot mask equal and opposite differences across accounts',()=>{
 const p=projectLedgerMigration(fixture(opening,transactions,[bal(to,'101',80,0),bal(to,'201',0,110),bal(to,'301',30,0)]));
 assert.equal(p.status,'mismatch');assert.equal(p.withheld,false);assert.equal(p.totals.difference_minor,0);
 assert.deepEqual(p.accounts.map(r=>r.difference_minor),[-5,0,5]);
 assert.deepEqual(p.issues,[{code:'closing_mismatch',table:'closing',record:2},{code:'closing_mismatch',table:'closing',record:4}]);
});
test('empty movement period can reconcile only an explicitly supplied matching closing and opening for every account',()=>{
 assert.equal(projectLedgerMigration(fixture(opening,[],opening.map(r=>[r[0],to,...r.slice(2)]))).status,'matched');
 invalid(fixture(opening.slice(0,2),transactions,closing),'missing_opening_account');
 invalid(fixture(opening,transactions,closing.slice(0,2).map(r=>r[2]==='101'?bal(to,'101',110,0):r)),'missing_closing_account');
 invalid(fixture([],[],[]),'missing_balance');
 invalid(fixture(opening,transactions,[...closing,bal(to,'999',0,0)]),'missing_opening_account');
});
test('individual transaction integrity, unique line ids, trial account uniqueness and independent source totals are required',()=>{
 invalid(fixture([...opening,opening[2]],transactions,closing),'duplicate_account');
 invalid(fixture([bal(from,'101',99,0),...opening.slice(1)],transactions,closing),'unbalanced_trial_balance');
 invalid(fixture(opening,transactions,[bal(to,'101',84,0),...closing.slice(1)]),'unbalanced_trial_balance');
 invalid(fixture(opening,transactions.slice(0,2),closing),'unbalanced_transaction');
 const offset=[mov('T1','1',from,'101',10,0),mov('T2','2',to,'201',0,10)];
 invalid(fixture(opening,offset,closing),'unbalanced_transaction');
 invalid(fixture(opening,[transactions[0],transactions[1],mov('T02','L01','2026-01-20','201',0,10)],closing),'duplicate_line');
 invalid(fixture(opening,[transactions[0],transactions[1],mov('T01','L03','2026-01-21','201',0,10)],closing),'transaction_date');
});
test('dates, source references, currency, account codes and exact unambiguous amounts are strict',()=>{
 for(const date of ['2026-02-30','2026-01-32','2026-1-20','2025-12-31','2026-01-20 ','2026-01-20\r','0000-01-01']){
  const p=fixture(opening,[mov('T01','L01',date,'301',25,0),...transactions.slice(1)],closing);
  invalid(p,date.includes('\r')?'csv_line_endings':'date');
 }
 for(const amount of ['','00','01','1.0','1e1','+1','-1',' 1','1 ','10000000000','99999999999','1\r','NaN','Infinity','١']){
  invalid(fixture(opening,[mov('T01','L01',from,'301',amount,0),...transactions.slice(1)],closing),amount.includes('\r')?'csv_line_endings':'amount');
 }
 invalid(fixture(opening,[mov('T01','L01',from,'301',25,1),...transactions.slice(1)],closing),'amount');
 invalid(fixture(opening,[mov('T01','L01',from,'301',0,0),...transactions.slice(1)],closing),'amount');
 invalid(fixture(opening,[mov('T01','L01',from,'=1+1',25,0),...transactions.slice(1)],closing),'account');
 invalid(fixture(opening,[mov('T01','=1+1',from,'301',25,0),...transactions.slice(1)],closing),'identity');
 invalid({...fixture(),source:'S-001\n'},'identity');
 invalid({...fixture(),currency:'EUR'},'currency');
 invalid({...fixture(),to:'2026-02-29'},'period');
 invalid({...fixture(),transactions:fixture().transactions.replace('S-001,T01,L01','S-002,T01,L01')},'source');
 invalid({...fixture(),transactions:fixture().transactions.replace('301,RON','301,EUR')},'currency');
 invalid({...fixture(),closing:fixture().closing.replace('2026-01-31','2026-01-30')},'date');
});
test('bounded narrow CSV, optional quoted fields and BOM, exact header and row structure',()=>{
 const p=fixture();
 const quoted=s=>'\uFEFF'+s.split('\n').map(line=>line.split(',').map(v=>'"'+v+'"').join(',')).join('\r\n')+'\r\n';
 assert.equal(projectLedgerMigration({...p,opening:quoted(p.opening),transactions:quoted(p.transactions),closing:quoted(p.closing)}).status,'matched');
 invalid({...p,opening:p.opening.replace('source,date','date,source')},'header');
 invalid({...p,opening:p.opening+'\n\n'},'width');
 invalid({...p,opening:p.opening.replace('S-001,2026','"S-001,2026')},'csv_quotes');
 invalid({...p,opening:p.opening.replace('S-001,2026','S-001,,2026')},'width');
 invalid({...p,opening:'x'.repeat(LEDGER_MIGRATION_LIMITS.fileBytes+1)},'file_limit');
 const rows=Array.from({length:LEDGER_MIGRATION_LIMITS.rows+1},(_,i)=>mov('T'+i,'L'+i,from,'101',1,0));
 invalid(fixture(opening,rows,closing),'row_limit');
 const accounts=Array.from({length:LEDGER_MIGRATION_LIMITS.accounts+1},(_,i)=>bal(from,'A'+i,0,0));
 invalid(fixture(accounts,[],accounts.map(r=>[r[0],to,...r.slice(2)])),'account_limit');
 invalid({...p,unexpected:'x'},'input');
});
