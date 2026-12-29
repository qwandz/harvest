import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateD300ReviewTotals} from '../src/operational-declaration-ui.js';
import {readFileSync} from 'node:fs';
const field={R17_2:'200',R28_2:'100',R29_2:'0',R30_2:'0',R31_2:'0',R35_2:'0',R36_2:'0',R38_2:'0',R39_2:'0'};
test('D300 explicit confirmed inputs drive exact aggregate formulas, no missing zero inference',()=>{
 assert.deepEqual(calculateD300ReviewTotals(field),{R32_2:'100',R33_2:'0',R34_2:'100',R37_2:'100',R40_2:'0',R41_2:'100',R42_2:'0'});
 assert.equal(calculateD300ReviewTotals({...field,R28_2:'400',R38_2:'50'}).R42_2,'250');
 for(const invalid of [{...field,R38_2:'',R35_2:'1'},{...field,R35_2:'1',R38_2:'1'},{...field,R28_2:'100.01'},{...field,R28_2:100},{...field,R28_2:'999999999999999',R29_2:'1'}])assert.throws(()=>calculateD300ReviewTotals(invalid));
});
test('operational editor uses selected company and explicit review, no dummy values or external transmission',()=>{
 const s=readFileSync(new URL('../src/operational-declaration-ui.js',import.meta.url),'utf8');
 assert.match(s,/company:\{cui:client.cui,name:client.name,address:address.value\}/);
 assert.doesNotMatch(s,/FIRMA DEMO|12345678|fetch\(|localStorage|synthetic-local|PILOT/);
 assert.match(s,/approve.checked&&result===snapshot/);
});
