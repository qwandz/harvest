import test from 'node:test';
import assert from 'node:assert/strict';
import {STATUTORY_RECORD_CATALOG as catalog,sampleStatutoryRecordInput as sample,buildStatutoryRecordReport as build,renderStatutoryRecordHtml as html,renderStatutoryRecordCsv as csv} from '../src/statutory-record-reports.js';
const clone=structuredClone;
function modify(k,fn){const i=sample(k);fn(i);return i}
test('seven source-dated pilot forms map and render, with exact field counts and watermark',()=>{
 assert.deepEqual(catalog.map(c=>c.code),['14-1-1/b','14-1-2/b','14-1-1','14-1-2','14-4-7A','14-6-30','14-1-3']);
 for(const c of catalog){const i=sample(c.id),r=build(i);assert.equal(r.columns.length,r.rows[0].cells.length);assert.equal(r.sourceUrl,c.sourceUrl);assert.ok(r.sourceDate);assert.match(r.watermark,/PILOT.*DATE FICTIVE/);assert.match(html(i),/PILOT.*NU ESTE REGISTRU CONTABIL OFICIAL/);assert.match(html(i),/Content-Security-Policy/);assert.match(csv(i),/DEMO-DOC-1/);assert.ok(csv(i).startsWith('\uFEFF'));assert.deepEqual(build(clone(i)),r)}
});
test('PFA cash/bank receipts/payments exact bani and chronological monthly totals',()=>{
 const i=sample('pfa-receipts-payments');i.period={start:'2026-01-01',end:'2026-12-31'};i.rows.reverse();
 let r=build(i);assert.equal(r.rows[0].cells[0],'1');assert.deepEqual(r.rows[0].cells.slice(4),['123,45','0,00','0,00','0,00']);assert.deepEqual(r.rows[1].cells.slice(4),['0,00','0,00','0,00','67,89']);
 assert.equal(r.summaries.length,12);assert.equal(r.summaries[0].rowCount,0);assert.equal(r.summaries[10].rowCount,2);assert.deepEqual(r.summaries[10].cells.slice(4),['123,45','0,00','0,00','67,89']);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[0].date='2026-11-31')),/Dată/);assert.throws(()=>build(modify(i.kind,x=>x.rows[0].date='2026-10-30')),/perioadei/);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[1].number=1)),/duplicat/);assert.throws(()=>build(modify(i.kind,x=>x.rows[0].date='2026-11-04')),/cronologică/);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[0].amountBani=0.01)),/întreg/);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[0].channel='card')),/numerar\/bancă/);
});
test('PFA and SRL inventory are different templates and signed difference exactly book minus inventory',()=>{
 const p=build(sample('pfa-inventory'));assert.deepEqual(p.rows[0].cells,['1','Echipament fictiv','2400,00']);assert.equal(p.totals,null);
 const r=build(sample('double-inventory'));assert.deepEqual(r.rows[0].cells.slice(2,5),['2000,00','1900,00','100,00']);
 const b=build(modify('double-inventory',x=>x.rows[0].inventoryBani=202000));assert.equal(b.rows[0].cells[4],'-20,00');
 assert.throws(()=>build(modify('double-inventory',x=>x.rows[0].reason='')),/cauza/);
 assert.throws(()=>build(modify('pfa-inventory',x=>x.options.inventoryEvent='other-reviewed')),/permite/);
});
test('double journal preserves simple balanced articles, document date and sequence',()=>{
 const i=sample('double-journal');const r=build(i);assert.deepEqual(r.rows[0].cells.slice(4),['5311','4111','250,00','250,00']);assert.deepEqual(r.totals.cells.slice(6),['250,00','250,00']);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[0].creditCode='5311')),/distincte/);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[0].documentDate='2026-11-04')),/după înregistrare/);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[0].amountBani=-1)),/întreg/);
});
test('cash report: previous balance explicitly referenced; exact day and future balance',()=>{
 const i=sample('double-cash'),r=build(i);assert.deepEqual(r.opening.cells.slice(4),['100,00','0,00']);assert.equal(r.opening.sourceRef,'DEMO-SOLD-01');assert.deepEqual(r.totals.cells.slice(4),['350,00','100,00']);assert.match(r.notes.join(' '),/250,00 lei/);assert.match(csv(i),/DEMO-SOLD-01/);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[0].direction='payment')),/negativ/);assert.throws(()=>build(modify(i.kind,x=>x.options.openingSourceRef='')),/Referința/);assert.throws(()=>build(modify(i.kind,x=>x.period.start='2026-11-29')),/Perioada/);
});
test('trial balance distinguishes four equality checks and permits diagnostic imbalance',()=>{
 const i=sample('double-trial-balance'),r=build(i);assert.deepEqual(r.checks.equalities,[true,true,true,true]);assert.deepEqual(r.totals.cells.slice(2),['100,00','100,00','250,00','250,00','350,00','350,00','350,00','350,00']);
 const u=build(modify(i.kind,x=>x.rows[0].currentDebitBani=25001));assert.deepEqual(u.checks.equalities,[true,false,false,false]);assert.match(u.notes.join(' '),/DIFERENȚĂ/);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[1].account=x.rows[0].account)),/duplicat/);assert.throws(()=>build(modify(i.kind,x=>x.rows[0].openingCreditBani=1)),/simultan/i);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[1].account='5311.1')),/subcont/);
});
test('general ledger supplies every month and unique explicit debit correspondents',()=>{
 const i=sample('double-general-ledger'),r=build(i);assert.equal(r.columns[1].title,'4111');assert.deepEqual(r.opening.cells.slice(-2),['100,00','0,00']);assert.equal(r.opening.sourceRef,'DEMO-DESCHIDERE');
 assert.deepEqual(r.rows[0].cells,['2026-01','250,00','250,00','0,00','350,00','0,00']);assert.deepEqual(r.rows[1].cells,['2026-02','0,00','0,00','100,00','250,00','0,00']);
 assert.throws(()=>build(modify(i.kind,x=>x.rows.pop())),/fiecare lună/);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[1].month='2026-01')),/duplicat/);
 assert.throws(()=>build(modify(i.kind,x=>x.rows[0].debitCorrespondence.push({account:'4111',bani:1}))),/duplicat/);
});
test('reject real-mode, unknown fields, other entities, unwitnessed records, mixed regimes and invalid dates',()=>{
 const k='pfa-receipts-payments';
 for(const m of [x=>x.pilot=false,x=>x.entity.id='1234567',x=>x.entity.regimeConfirmed=false,x=>x.entity.regime='double',x=>x.rows[0].reviewed=false,x=>x.rows[0].entityId='DEMO-OTHER',x=>x.rows[0].sourceRef='original-real',x=>x.rows[0].id=x.rows[1].id,x=>x.rows[0].extra=true,x=>x.period.end='2026-02-30',x=>x.rows[0].amountBani=1e20,x=>x.coverage='certified',x=>x.options.fake=true])assert.throws(()=>build(modify(k,m)));
 const i=sample(k);i.rows=Array.from({length:1001},()=>clone(i.rows[0]));assert.throws(()=>build(i),/Maximum/);
});
test('empty selections remain labelled and report only zero observed rows, never certify inactivity',()=>{
 const i=modify('pfa-receipts-payments',x=>x.rows=[]),r=build(i);assert.equal(r.rows.length,0);assert.match(r.notes.join(' '),/nu atestă lipsa activității/);assert.match(csv(i),/fără poziții declarate/);
});
test('HTML escapes every input and CSV neutralizes formula strings; rendering immutable',()=>{
 const i=modify('pfa-receipts-payments',x=>{x.entity.name='<img src=x onerror=alert(1)>';x.rows[0].description='=HYPERLINK("https://example.invalid")';x.rows[1].description='<script>alert("x")</script>'});
 const h=html(i),c=csv(i);assert.ok(!h.includes('<script>')&&!h.includes('<img'));assert.match(h,/&lt;script&gt;/);assert.match(c,/"'=HYPERLINK\(""https:\/\/example.invalid""\)"/);
 const r=build(i);r.columns[0].title='Unexpected';assert.equal(build(i).columns[0].title,'Nr. crt.');
});
