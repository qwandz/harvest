import test from 'node:test';
import assert from 'node:assert/strict';
import {minorText,plainAmount} from '../src/amounts.js';
test('amounts read and copy the Romanian way',()=>{
 assert.deepEqual([123456789,-50,0,100000,null].map(minorText),['1.234.567,89','−0,50','0,00','1.000,00','—']);
 assert.deepEqual(['1.234.567,89 lei','−1.234,50 RON','-3,00 EUR','12,30','1.234.567,89\u00a0lei'].map(plainAmount),['1234567,89','-1234,50','-3,00','12,30','1234567,89']);
 for(const x of ['','31.12.2026','F 12,30','12.34,56','19%','1.2,34',null])assert.equal(plainAmount(x),null,String(x));
});
