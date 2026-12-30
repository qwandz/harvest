import test from 'node:test';
import assert from 'node:assert/strict';
import {clientPortalMetrics,clientRequestAttention,updateClientBatchKind} from '../src/client-portal-flow.js';
test('monthly client metrics use backend counts, not displayed list length',()=>{
 assert.deepEqual(clientPortalMetrics({total:1000,received:12,verified:980,correction:6,unavailable:2}),{total:1000,received:12,verified:980,attention:8});
 assert.deepEqual(clientPortalMetrics(undefined),{total:null,received:null,verified:null,attention:null});
 assert.equal(clientPortalMetrics({correction:3}).attention,null);
 assert.equal(clientRequestAttention({waiting:2,correction:1,unavailable:1,closed:9}),4);
 assert.equal(clientRequestAttention({waiting:2}),null);
});
test('batch type selection fills unclassified rows while preserving individual choices',()=>{
 const rows=[{kind:''},{kind:'receipt',kindExplicit:true},{kind:'invoice',kindExplicit:false}];
 updateClientBatchKind(rows,'invoice','z');
 assert.deepEqual(rows.map(x=>x.kind),['z','receipt','z']);
 updateClientBatchKind(rows,'z','other');
 assert.deepEqual(rows.map(x=>x.kind),['other','receipt','other']);
});

import {preferredName,greeting,uploadSummary} from '../src/client-portal-flow.js';
test('portal only uses an explicit preference, independently of legal name order',()=>{
 for(const name of ['Popescu Ana Maria','Ana Maria Popescu',null]){
  const profile={name};assert.equal(greeting(profile.preferredName),'Bună!');
  profile.preferredName=' Ana  Maria ';assert.equal(greeting(profile.preferredName),'Bună, Ana Maria!');
 }
 assert.equal(preferredName('Ștefan-Andrei'),'Ștefan-Andrei');
 assert.equal(preferredName('<div>'),null);assert.equal(preferredName('a'.repeat(61)),null);
 assert.equal(greeting(' '),'Bună!');
});
test('status distinguishes received, duplicate and retry',()=>{
 assert.match(uploadSummary({sent:10,total:12,duplicates:0,month:'decembrie'}),/10 din 12.*decembrie.*Reîncearcă 2/);
 assert.match(uploadSummary({sent:9,total:12,duplicates:2,month:'decembrie'}),/9 din 12.*Deja în dosar: 2.*Reîncearcă 1/);
});
import {captureOptions} from '../src/client-capture.js';
test('requests lock the month and the photo tools preserve the selected source',()=>{
 const row={id:2,period:'2026-12',preview:'blob:test'};
 assert.match(captureOptions(row,false),/value="2026-12"/);
 assert.doesNotMatch(captureOptions(row,true),/data-capture-period/);
 assert.match(captureOptions(row,true),/data-capture-crop/);
 assert.doesNotMatch(captureOptions({id:3,period:'" onclick="bad'},false),/onclick/);
});
