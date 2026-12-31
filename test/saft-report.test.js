// Report texts below were written by ANAF's own D406 validator J2.2.18 (DUKIntegrator 1.4.18) for a fictional file.
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {parseReport,locateReport,compareRuns,openParts,reportKey} from '../src/saft-report.js';import {reviewSaft} from '../src/saft-review.js';
const good=readFileSync(new URL('./fixtures/d406-lunar-fictiv.xml',import.meta.url),'utf8'),cui='12345674';
const BADACC="E: GeneralLedgerEntries (1) sectiune Journal (1) sectiune Transaction (1) sectiune TransactionLine (2) sectiune AccountID (1)\r\n eroare regula: AccountID: ID-ul contului [7999] trebuie sa se gaseasca in planul de conturi.\r\n";
const BADTAX="E: MasterFiles (1) sectiune TaxTable (1) sectiune TaxTableEntry (1) sectiune TaxCodeDetails (1) sectiune TaxCode (1)\n eroare atribut: : valoarea '999999' nu se afla in lista\nE: SourceDocuments (1) sectiune SalesInvoices (1) sectiune Invoice (1) sectiune InvoiceLine (1) sectiune TaxInformation (1) sectiune TaxCode (1)\n eroare atribut: : valoarea '999999' nu se afla in lista\n";
test('the file accepted by ANAF has no problem here either, only empty sections to confirm',()=>{
 const r=reviewSaft(good,{cui});assert.equal(r.bad,0);assert.deepEqual(r.problems.map(p=>p.id),['section_MasterFiles/Suppliers','section_MasterFiles/AnalysisTypeTable','section_SourceDocuments/PurchaseInvoices','section_SourceDocuments/Payments']);
});
test('what ANAF lets through is still found: unbalanced entry, unknown client, wrong closing balance',()=>{
 const ids=x=>{assert.notEqual(x,good);return reviewSaft(x,{cui}).problems.filter(p=>p.level==='bad').map(p=>p.id)};
 assert(ids(good.replace('<Amount>121.00</Amount>','<Amount>120.00</Amount>')).includes('unbalanced'));assert.deepEqual(ids(good.replaceAll('<CustomerID>0014399840</CustomerID><SupplierID>0</SupplierID>','<CustomerID>0012345674</CustomerID><SupplierID>0</SupplierID>')),['missing_customer']);assert.deepEqual(ids(good.replace('<ClosingDebitBalance>221.00','<ClosingDebitBalance>229.00')),['account_balance','close_net']);
 // Refused by ANAF as "elementul lipsa": totals without any invoice.
 assert.deepEqual(ids(good.replace('<PurchaseInvoices/>','<PurchaseInvoices><NumberOfEntries>0</NumberOfEntries></PurchaseInvoices>')),['section_SourceDocuments/PurchaseInvoices']);
});
test('each reported error leads to its line and record',()=>{
 const at=(text,xml=good)=>locateReport(xml,parseReport(text)),line=needle=>good.slice(0,good.indexOf(needle)).split('\n').length;
 let r=at(BADACC);assert.deepEqual([r.items.length,r.unplaced,r.items[0].line,r.items[0].record],[1,0,line('<RecordID>2</RecordID>'),'nota N1']);assert.match(r.items[0].message,/7999/);
 r=at(BADTAX);assert.deepEqual(r.items.map(i=>[i.line,i.record]),[[line('<TaxTable>'),'codul de taxă 310309'],[line('<InvoiceLine>'),'factura F1']]);
 r=at(BADACC.replace('Transaction (1)','Transaction (7)'));assert.equal(r.unplaced,1);assert.equal(r.items[0].line,null);
 assert.equal(parseReport('ok').ok,true);for(const x of ['','alt text','E: x'])assert.throws(()=>parseReport(x));
});
test('a corrected file shows what was solved, what is left and what is new',()=>{
 const keys=t=>parseReport(t).items.map(i=>({key:reportKey(i)}));assert.deepEqual(compareRuns(keys(BADACC.replace('TransactionLine (2)','TransactionLine (9)')),keys(BADACC+BADTAX)),{fixed:2,left:1,fresh:0});assert.deepEqual(compareRuns(keys(BADTAX),keys(BADACC)),{fixed:1,left:0,fresh:2});
});
test('the history is kept per firm, without the XML, and only by the office',{timeout:90000},async()=>{
 const {openCabinet,seedCabinet}=await import('./support/cabinet.js'),c=await openCabinet();try{
  const s=await seedCabinet(c),[a]=s.clients,b={client_id:a.id,report:'L',starts:'2026-11-01',ends:'2026-11-30',segment:1,segments:1,file_name:'d406.xml',sha256:'a'.repeat(64),bad:1,checks:0,outcome:'errors',validator:'J2.2.18',errors:1,items:[{key:'k',message:'m',record:'nota N1',line:12}],confirm:true};
  for(const x of [{confirm:false},{report:'X'},{sha256:'z'},{segment:2},{errors:0},{validator:''},{outcome:'ok'},{outcome:'none'},{items:[{key:'k'}]},{starts:'2026-12-01'}])await c.post('/saft-runs',{...b,...x},s.owner,400);
  await c.post('/saft-runs',b,s.client,403);await c.post('/saft-runs',{...b,client_id:'nu'},s.owner,404);
  await c.post('/saft-runs',b,s.owner,201);await c.post('/saft-runs',{...b,bad:0,outcome:'ok',errors:0,items:[]},s.owner,201);
  assert.deepEqual((await c.json('/saft-runs?client='+a.id,{cookie:s.owner})).runs.map(r=>[r.outcome,r.items.length]),[['ok',0],['errors',1]]);await assert.rejects(c.DB.prepare('UPDATE saft_runs SET errors=0').run(),/saft_runs_fixed/);
 }finally{await c.close()}
});
test('a large file is still searched quickly, and missing parts are named',()=>{
 const start=good.indexOf('<Transaction>'),end=good.indexOf('</Transaction>')+14,one=good.slice(start,end),n=20000;
 const big=good.slice(0,start)+Array.from({length:n},(_,i)=>one.replace('N1','N'+(i+1))).join('\n')+good.slice(end),t=Date.now();
 const r=locateReport(big,parseReport(BADACC.replace('Transaction (1)','Transaction ('+n+')')));assert.equal(r.items[0].record,'nota N'+n);assert(Date.now()-t<15000);
 const p=(segment,outcome)=>({report:'L',starts:'2026-11-01',ends:'2026-11-30',segments:3,segment,outcome});
 assert.deepEqual(openParts([p(1,'ok'),p(2,'errors'),p(2,'ok')],p(1)),[2,3]);assert.deepEqual(openParts([p(3,'ok'),p(2,'ok'),p(1,'ok'),p(1,'errors')],p(1)),[]);
});
