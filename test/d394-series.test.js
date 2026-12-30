import test from 'node:test';
import assert from 'node:assert/strict';
import {invoiceSeries} from '../src/d394-series.js';
const data=['F001','F003','Z1','F1','F2'].map((number,id)=>({id,number,direction:id===4?'purchase':'sale'}));
test('only selected sales count, with explicit cancellations and unique receipt references',()=>{
 assert.equal(invoiceSeries(data,[0,1,2,4]).issues.length,1);
 const x=invoiceSeries(data,[0,1,2],'F2','F001|A-1');
 assert.equal(x.summary.length,2);assert.equal(x.pairs,1);assert.deepEqual(x.issues,[]);
 assert.equal(invoiceSeries(data,[0,1,3],'F002\nF003','F1|Z\nF3|Z\nF2|X').issues.length,4);
});
test('large intervals are not expanded and ambiguous numbers remain visible',()=>{
 const x=invoiceSeries(data,[0],'F999999999999999\nABC');
 assert.equal(x.issues.length,2);assert.match(x.issues[1],/999999999999998/);
});
