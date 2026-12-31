import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTakeover,checkTakeover} from '../src/takeover.js';
import {good} from './takeover-sample.js';
import {openCabinet,PASSWORD,SECRET} from './support/cabinet.js';
const issues=x=>checkTakeover(parseTakeover({...good,...x})).issues;
test('a complete takeover reconciles; every kind of gap is named with its amount',()=>{
 assert.deepEqual(issues({}),[]);assert.deepEqual(issues({control:'15.301,00'}).map(i=>[i.kind,i.difference]),[['control',-100]]);
 assert.deepEqual(issues({partners:good.partners.replace(';1000;0',';900;0')}).map(i=>i.kind),['partners','open']);
 assert.deepEqual(issues({open:good.open.replace(';;700',';;650')}).map(i=>[i.kind,i.difference]),[['open',-5000]]);
 assert(issues({open:good.open+'\n4111;222;F3;07.10.2026;;0,01'}).some(i=>i.kind==='duplicate'));
 assert.equal(issues({assets:''}).filter(i=>i.kind==='assets').length,2);assert.equal(issues({partners:'',open:''}).length,2);
 assert.throws(()=>parseTakeover({...good,open:'4111;1;F;31.02.2026;;1'}),/rândul 1/);assert.throws(()=>parseTakeover({...good,partners:'4111;1;X;1'}),/5 coloane/);
});
test('drafts can be replaced or discarded; an approved takeover is final and needs a reason for gaps',{timeout:60000},async()=>{
 const c=await openCabinet();try{
  const owner=await c.enter('/setup',{workspace:'Synthetic',name:'Owner',username:'takeover',email:'takeover@example.invalid',secret:SECRET,password:PASSWORD}),make=async(name,cui)=>(await c.post('/clients',{name,cui},owner,201)).client.id;
  const client=await make('A','12345678'),other=await make('B','23456789'),save=(v,x={},code=201)=>c.post('/takeover',{client,...good,...x,version:v,confirm:true},owner,code);
  assert.equal((await c.post('/takeover/preview',{client,...good},owner)).issues.length,0);
  await save(0);await save(0,{},409);const bad=await save(1,{control:'1'});assert.deepEqual(bad.history.map(r=>r.state),['draft','discarded']);assert.equal(bad.current.issues.length,1);
  const id=bad.current.id;await c.post('/takeover/approve',{client:other,id,confirm:true},owner,409);await c.post('/takeover/approve',{client,id,confirm:true},owner,400);
  assert.equal((await c.post('/takeover/approve',{client,id,reason:'Rotunjire în programul vechi',confirm:true},owner)).current.state,'approved');
  await c.post('/takeover/discard',{client,id,confirm:true},owner,409);await save(2,{},409);await assert.rejects(c.DB.prepare("UPDATE takeovers SET reason='x'").run(),/takeover_guard/);
  assert.equal((await c.json('/takeover?client='+other,{cookie:owner})).current,null);
 }finally{await c.close()}
});
