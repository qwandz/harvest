import test from 'node:test';
import assert from 'node:assert/strict';
import {nextVerb} from '../src/next-verb.js';
test('the next step says how much there is to do, with correct Romanian numbers',()=>{
 assert.equal(nextVerb({route:'documents',count:1}),'Verifică un act');assert.equal(nextVerb({route:'documents',count:3}),'Verifică 3 acte');assert.equal(nextVerb({route:'documents',count:20}),'Verifică 20 de acte');
 assert.equal(nextVerb({route:'hub',count:2}),'Răspunde la 2 mesaje');assert.equal(nextVerb({kind:'filing'}),'Deschide declarația');assert.equal(nextVerb({route:'documents'}),'Verifică actele');
});
