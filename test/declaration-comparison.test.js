import test from 'node:test';
import assert from 'node:assert/strict';
import {compareDeclaration as compare} from '../src/declaration-comparison.js';
const tax={result:'10,30',add:'0,10',subtract:'0.20',loss:'2',sourceResult:'8.20',tax:'3',paid:'4',sourceBalance:'-1',reason:'Registru fiscal'};
test('D101 keeps annual results, earlier payments and signed balances separate',()=>{
 assert.equal(compare('D101','2025',tax).matched,true);
 const next={...tax,result:'-2',loss:'0',sourceResult:'-2.1',tax:'0',paid:'0',sourceBalance:'0'};
 assert.equal(compare('D101','2026',next).matched,true);
 assert.equal(compare('D101','2026',{...next,paid:'0,01'}).matched,false);
 for(const x of [{loss:'11'},{tax:'-1'},{reason:''},{result:'12.001'}])assert.throws(()=>compare('D101','2026',{...tax,...x}));
 assert.throws(()=>compare('D101','2026-01',tax));
});
test('D112 requires evidence references and checks each independent total',()=>{
 const x={people:'1',reportedPeople:'1',base:'40',reportedBase:'40',contributions:'4',reportedContributions:'4',times:'P',contracts:'C',leave:'A',payroll:'S'};
 assert.equal(compare('D112','2026-T1',x).matched,true);
 for(const k of ['people','base','contributions'])assert.equal(compare('D112','2026-03',{...x,[k]:'0'}).matched,false);
 for(const k of ['times','contracts','leave','payroll'])assert.throws(()=>compare('D112','2026-03',{...x,[k]:''}));
 assert.throws(()=>compare('D112','2026-03',{...x,people:'0.50'}));
});
test('special VAT reviews require dated evidence for the selected form only',()=>{
 const v={date:'2026-05-01',event:'E',status:'V',proof:'A',reason:'I',value:'-10',reported:'-9'};
 for(const code of ['D301','D307','D311']){
  const r=compare(code,'2026-T2',v);
  assert.equal(r.matched,false);assert.ok(r.lines[0].includes(code));
  for(const x of [{status:''},{reason:''},{date:'2026-04-31'},{date:'2026-01-01'}])
   assert.throws(()=>compare(code,'2026-T2',{...v,...x}));
 }
});
test('private withholding reconciliation isolates beneficiary, residence and income; missing evidence remains visible',()=>{
 for(const code of ['D205','D207']){
  const x={rows:'A|RO|DIV|10|0|R1\nA|RO|DIV|0|10|R2',reason:'Verificat'};
  assert.equal(compare(code,'2026',x).matched,true);
  for(const replacement of ['B|RO|DIV','A|FR|DIV','A|RO|INT']){
   const r=compare(code,'2026',{...x,rows:x.rows.replace('A|RO|DIV',replacement)});
   assert.equal(r.matched,false);assert.equal(r.lines.length,2);
  }
  assert.equal(compare(code,'2026',{...x,rows:x.rows.replace('R2','-')}).matched,false);
  for(const rows of ['A|RO','1234567890123|RO|DIV|1|1|A','A|RO|DIV|0||A'])assert.throws(()=>compare(code,'2026',{...x,rows}));
 }
});
test('annual D212 compares sources and contributions independently',()=>{
 const data={rows:'A|I|S|10|11|R\nB|I|S|11|10|X',cas:'5',reportedCas:'5',cass:'7',reportedCass:'7',reason:'Formular'};
 assert.equal(compare('D212','2025',data).matched,false);
 data.rows='A|I|S|10|10|R';
 assert.equal(compare('D212','2025',data).matched,true);
 assert.equal(compare('D212','2025',{...data,cass:'8'}).matched,false);
});
test('D390 keeps goods and services separate and flags missing VIES references',()=>{
 const x={rows:'P1\tDE\tA\t10\t0\tV1\nP1\tDE\tS\t0\t10\tV2',reason:'XSD'};
 assert.equal(compare('D390','2026-12',x).matched,false);
 assert.equal(compare('D390','2026-12',{...x,rows:'P1|DE|A|10|10|-'}).matched,false);
});
test('D300 distinguishes purchase VAT from deductible VAT and retains invoice, credit and rate history',()=>{
 const x={rows:'R1|J|F1|2025-05-01|19|19|10|1|-0,1|10,90\nR2|J|S1|2026-01-01|21%|-21|-10|0|0|-10',reason:'Synthetic'};
 const result=compare('D300','2026-01',x);
 assert.equal(result.matched,true);assert.equal(result.lines.length,3);
 assert.equal(compare('D300','2026-01',{...x,rows:x.rows.replace('10,90','10,91')}).matched,false);
 assert.throws(()=>compare('D300','2026-01',{...x,rows:x.rows.replace('-21','-1')}));
});
test('D394 keeps sales and purchases separate and requires a reason for D300 differences',()=>{
 const values={sales:'1',reportedSales:'0',purchases:'0',reportedPurchases:'1',scope:'Lot A',reason:'Document date'};
 assert.equal(compare('D394','2026-11',values).matched,false);
 assert.throws(()=>compare('D394','2026-11',{...values,reason:''}));
});
