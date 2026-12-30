import test from 'node:test';
import assert from 'node:assert/strict';
import {observeRegistry} from '../src/registry-observation.js';
test('same company, different dates, null statuses, absent and unavailable are separate observations',async()=>{
 const client={cui:'12345678'};
 const lookup=async(code,{date})=>{assert.equal(code,client.cui);return {vat:date==='2025-01-01',inactive:null}};
 const first=await observeRegistry(client,'2025-01-01',lookup),later=await observeRegistry(client,'2025-03-01',lookup);
 assert.equal(first.vat,1);assert.equal(later.vat,0);assert.equal(first.inactive,null);
 const down=await observeRegistry(client,'2025-01-01',async()=>{throw Error('offline')});
 assert.equal(down.outcome,'unavailable');assert.equal(down.vat,null);
 assert.equal((await observeRegistry(client,'2025-01-01',async()=>null)).outcome,'not_found');
 await assert.rejects(observeRegistry({cui:'x'},'2025-01-01',lookup));
 await assert.rejects(observeRegistry(client,'2025-02-29',lookup));
});
