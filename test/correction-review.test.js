import test from 'node:test';
import assert from 'node:assert/strict';
import {correctionReview as review} from '../src/correction-review.js';
test('D710 comparison stays inside the D100 candidate scope',()=>{
 for(const code of ['121','150','604','605']){
  assert.match(review('2026-03',code,'20','0').summary,/-20 lei/);
  assert.match(review('2026-12',code,'0','999999999999999').summary,/\+999999999999999 lei/);
 }
 for(const [p,c] of [['2026-01','121'],['2025-12','150'],['2026-12','999'],['2026-T3','604']])
  assert.equal(review(p,c,'3','1').manual,true);
 for(const amount of ['',null,'1','-1','1.5','01','1000000000000000'])
  assert.throws(()=>review('2026-12','150','1',amount));
});
