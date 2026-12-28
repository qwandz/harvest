import test from 'node:test';import assert from 'node:assert/strict';
import {evidenceInput,readPublicEvidence,readSagaTrial,sampleEvidence,PUBLIC_EFACTURA,PUBLIC_ANNUAL,SAGA_TRIAL,EVIDENCE_MAX_BYTES} from '../src/institution-evidence.js';
import {INSTITUTIONS} from '../src/institution-directory.js';
const today='2026-12-28',base={client_id:'synthetic-firm',mode:'official',confirm:true},evidence=(kind,fields)=>evidenceInput({...base,kind,...fields},today);
test('explicit scopes, precise month boundaries, and conservative limits',()=>{
 assert.deepEqual(evidence('saga_trial',{month:'2024-02',type:'0'}),{client_id:base.client_id,mode:base.mode,kind:'saga_trial',month:'2024-02',start:'2024-02-01',end:'2024-02-29',type:'0'}); // confirm stripped by model
});
test('invalid dates, ranges, current incomplete month and missing consent rejected',()=>{
 for(const data of [{kind:'efactura',date:'2026-02-30'},{kind:'efactura',date:'2027-01-01'},{kind:'annual',year:2026},{kind:'annual',year:'2025'},{kind:'saga_trial',month:'2026-12',type:'0'},{kind:'saga_trial',month:'2026-00',type:'1'},{kind:'saga_trial',month:'2026-11',type:1},{kind:'efactura',date:today,confirm:false}])assert.throws(()=>evidenceInput({...base,...data},today),e=>e.status===400);
});
test('ANAF official public registry query scopes date and CUI and does not infer obligation',async()=>{
 const input=evidence('efactura',{date:today});let calls=0;
 const response=await readPublicEvidence(input,'12345678',{fetcher:async(url,opts)=>{calls++;assert.equal(url,PUBLIC_EFACTURA);assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');assert.deepEqual(JSON.parse(opts.body),[{cui:12345678,data:today}]);return Response.json({found:[{cui:12345678,denumire:'Ignored',adresa:'Ignored private field',registru:'A',stare:false,dataInscriere:'2026-01-01'}],notFound:[]})}});assert.equal(calls,1);assert.equal(response.state,'reported');assert.equal(response.rows.find(x=>x.label==='Stare publicată').value,'false');assert.doesNotMatch(JSON.stringify(response),/Ignored/);
 assert.deepEqual(await readPublicEvidence(input,'12345678',{fetcher:async()=>Response.json({found:[],notFound:[12345678]},{status:404})}),{state:'not_found',rows:[]});
 for(const payload of [{found:[],notFound:[]},{found:[{cui:87654321,stare:true}],notFound:[]},{found:[{cui:12345678}],notFound:[]},{found:[{cui:12345678,stare:true}],notFound:[12345678]}])await assert.rejects(readPublicEvidence(input,'12345678',{fetcher:async()=>Response.json(payload)}),e=>e.status===502);
 await assert.rejects(readPublicEvidence(input,'12345678',{fetcher:async()=>new Response('upstream secret',{status:429})}),e=>e.status===429&&!e.message.includes('secret'));
});
test('ANAF annual response verifies exact year/CUI and all supplied indicators, no amounts inferred',async()=>{
 const input=evidence('annual',{year:2025}),fixture={an:2025,cui:12345678,i:[{indicator:'I1',val_den_indicator:'Exemplu',val_indicator:0},{indicator:'I2',val_den_indicator:'Exemplu 2',val_indicator:'123.45'}]};
 const r=await readPublicEvidence(input,'12345678',{fetcher:async(url,opts)=>{assert.equal(new URL(url).origin+new URL(url).pathname,PUBLIC_ANNUAL);assert.equal(new URL(url).searchParams.get('an'),'2025');assert.equal(new URL(url).searchParams.get('cui'),'12345678');assert.equal(opts.method,'GET');return Response.json(fixture)}});assert.deepEqual(r.rows,[{label:'I1 · Exemplu',value:'0'},{label:'I2 · Exemplu 2',value:'123.45'}]);
 for(const v of [{...fixture,an:2024},{...fixture,cui:12345679},{...fixture,i:[...fixture.i,fixture.i[0]]},{...fixture,i:[{...fixture.i[0],val_indicator:1.01}]},{...fixture,i:[{...fixture.i[0],val_indicator:'unknown'}]}])await assert.rejects(readPublicEvidence(input,'12345678',{fetcher:async()=>Response.json(v)}),e=>e.status===502);
 await assert.rejects(readPublicEvidence(input,'12345678',{fetcher:async()=>new Response('x'.repeat(EVIDENCE_MAX_BYTES+1))}),e=>e.status===502);
 await assert.rejects(readPublicEvidence(input,'12345678',{fetcher:async()=>new Response('unknown',{status:404})}),e=>e.status===502);
});
test('SAGA trial balance uses exact endpoint headers and closed month, bounded byte-for-byte XML; rotate even on unusable response',async()=>{
 const input=evidence('saga_trial',{month:'2026-11',type:'1'}),xml='<?xml version="1.0"?><Synthetic>ă &amp; ü</Synthetic>',opts={key:'synthetic-key',company:'12345678'};
 const checked=await readSagaTrial(input,{...opts,fetcher:async(url,opt)=>{const u=new URL(url);assert.equal(u.origin+u.pathname,SAGA_TRIAL);assert.deepEqual(Object.fromEntries(u.searchParams),{dataStart:'01.11.2026',dataEnd:'30.11.2026',tipBalanta:'1'});assert.equal(opt.method,'GET');assert.equal(opt.redirect,'error');assert.equal(opt.headers.Authorization,'Bearer synthetic-key');assert.equal(opt.headers['X-Saga-Cod-Fiscal'],'12345678');return new Response(xml,{headers:{'X-Saga-Refresh-Token':'synthetic-new-key'}})}});assert.equal(checked.reauthorize,false);assert.equal(checked.token,'synthetic-new-key');assert.equal(Buffer.from(checked.result.base64,'base64').toString(),xml);assert.match(checked.result.sha256,/^[a-f0-9]{64}$/);
 for(const body of ['<html>error</html>','<!DOCTYPE x [<!ENTITY e SYSTEM "https://example.invalid/">]><x>&e;</x>','<x><?evil?></x>','not XML','<x>'+'a'.repeat(EVIDENCE_MAX_BYTES)+'</x>']){const bad=await readSagaTrial(input,{...opts,fetcher:async()=>new Response(body,{headers:{'X-Saga-Refresh-Token':'synthetic-new-key'}})});assert.equal(bad.result,null);assert.equal(bad.token,'synthetic-new-key');}
 const denied=await readSagaTrial(input,{...opts,fetcher:async()=>new Response('sensitive error',{status:403})});assert.equal(denied.reauthorize,true);assert.equal(denied.result,null);
});
test('sample never claims provider data, source directory groups and uses https',async()=>{
 const r=await sampleEvidence(evidence('saga_trial',{month:'2026-11',type:'0'}));assert.match(Buffer.from(r.base64,'base64').toString(),/ExempluFictivHarvest/);assert.ok(INSTITUTIONS.flatMap(g=>g.items).length>=30);assert.equal(INSTITUTIONS.at(-1).items.length,10);assert.ok(INSTITUTIONS.flatMap(g=>g.items).every(x=>x[3].startsWith('https://')));
});
