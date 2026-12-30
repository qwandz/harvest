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
