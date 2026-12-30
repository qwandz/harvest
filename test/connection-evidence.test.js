import test from 'node:test';
import assert from 'node:assert/strict';
import {connectionOverviewRows as rows} from '../src/connection-evidence.js';
import {accessFacts} from '../src/service-access.js';
import {SERVICE_CATALOG} from '../src/connection-service-catalog.js';
test('a successful firm cannot mask a failed sibling or a revoked cabinet key',()=>{
 const pair=['verified','failed'].map((state,i)=>({client_id:String(i),provider:'fgo',client_name:'Firma '+i,state,checked_at:'2026-11-01 10:42',encrypted:'SECRET'}));
 const result=rows({savedConnections:pair});
 assert.deepEqual(result.map(r=>r.tone),['good','failed']);
 assert.match(result[0].detail,/2026-11-01/);
 assert.doesNotMatch(result[1].detail,/2026-11-01/);
 assert.doesNotMatch(JSON.stringify(result),/SECRET/);
 for(const state of ['revoked','reauthorize','expired']){
  const r=rows({saga:{connected:true,state},checks:pair.map(x=>({...x,provider:'saga'}))});
  assert.equal(r.length,2);assert.ok(r.every(x=>x.tone==='failed'));
 }
 assert.deepEqual(rows({anaf:{connected:false},checks:pair.map(x=>({...x,provider:'anaf'}))}),[]);
});
test('credentials, a mailbox and authorizations are not successful reads',()=>{
 const data=rows({graphConnected:true,savedConnections:[{provider:'sorted',state:'connected',real_enabled:false},{provider:'etransport',state:'ready',environment:'test'},{provider:'oblio',state:'configured'}].map(r=>({...r,client_id:'x'}))});
 assert.equal(data.length,4);
 assert.ok(data.every(r=>r.tone==='pending'&&r.next));
 assert.match(data[1].detail,/test/);
 assert.match(data[0].detail,/dezactivat/);
});
test('access, a completed import and an expired authorization have different names',()=>{
 const one=(r,anaf={connected:true,state:'ready'})=>rows({anaf,checks:[{client_id:'1',provider:'anaf',state:'verified',checked_at:'2026-12-01 10:00',...r}]})[0];
 assert.equal(one({}).tag,'Acces verificat');
 const synced=one({synced_at:'2026-12-29T01:05:00.000Z'});assert.equal(synced.tag,'Sincronizat');assert.match(synced.detail,/Ultima preluare completă · 2026-12-29 01:05 UTC/);
 // An old import does not hide a refused mandate or an expired authorization.
 assert.equal(one({state:'failed',synced_at:'2026-12-29T01:05:00.000Z'}).tag,'Eroare');
 assert.equal(one({synced_at:'2026-12-29T01:05:00.000Z'},{connected:true,state:'expired'}).tag,'Expirat');
 assert.equal(rows({anaf:{connected:true,state:'ready'}})[0].tag,'Configurat');
});
test('each guide includes method, pricing uncertainty, data scope and offboarding',()=>{
 for(const s of SERVICE_CATALOG){const facts=accessFacts(s);assert.equal(facts.length,4);assert.match(facts[1][1],/Verifică la furnizor/)}
});
