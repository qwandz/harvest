import test from 'node:test';
import assert from 'node:assert/strict';
import {tradeMonth} from '../src/trade.js';
import {fits} from '../src/trade-pages.js';
import {openCabinet,PASSWORD,SECRET} from './support/cabinet.js';
const ME='12345678',doc=(id,kind,data)=>({id,name:id,kind,data:{number:id,date:'2026-12-05',currency:'RON',net:100,vat:21,total:121,...data}}),sale=(id,x={})=>doc(id,'invoice',{seller:{cui:'RO'+ME},buyer:{cui:'9'},...x}),buy=(id,lines,x={})=>doc(id,'invoice',{seller:{cui:'9',name:'F'},buyer:{cui:ME},lines,...x});
const run=(documents,settlements=[])=>tradeMonth({documents,settlements,clientCui:ME,period:'2026-12'});
const platform={id:'s',channel:'Platformă',reference:'1',bank_cents:9000,totals:{gross_cents:24200,refund_cents:0,fee_cents:2000,expected_cents:22200},rows:[{source_id:'1',date:'2026-12-05',order_ref:'F-1',gross_cents:12100},{source_id:'2',date:'2026-12-06',order_ref:'F-2',gross_cents:12000},{source_id:'3',date:'2026-12-07',order_ref:'',gross_cents:100}]};
test('margin is sales less goods from documents; a platform payout changes nothing',()=>{
 const docs=[sale('F1'),sale('F2'),doc('Z1','z',{}),buy('A',[{account:'371',net:60},{account:'628',net:40}]),buy('B',[{account:'607',net:10}])],a=run(docs),b=run(docs,[platform]);
 assert.deepEqual([a.totals.sales,a.totals.goods,a.totals.difference],[30000,7000,23000]);assert.deepEqual(b.totals,a.totals);assert.equal(a.totals.z_and_invoices,true);
 assert.deepEqual(b.orders.map(o=>[o.document,o.difference]),[['F1',0],['F2',100],[null,null]]);assert.equal(b.platforms[0].difference,9000-22200);
});
test('what cannot be placed is named, never guessed',()=>{
 const r=run([sale('st',{creditNote:true}),sale('eur',{currency:'EUR'}),sale('n',{net:null}),buy('fara',[{net:5}]),doc('bon','receipt',{buyer:{cui:ME}}),buy('alt',[{account:'371',net:1}],{buyer:{cui:'7'}})]);
 assert.deepEqual(r.left.map(x=>[x.id,x.reason]),[['st','special'],['eur','currency'],['n','net'],['fara','account'],['bon','account'],['alt','party']]);assert.equal(r.totals.difference,0);
});
test('a firm is hidden only after its activity was set',()=>{assert(fits(null,'a','online'));assert(fits({b:{online:0}},'a','online'));assert(!fits({a:{online:0}},'a','online'));assert(fits({a:{online:1}},'a','online'))});
test('activities are versioned per firm; the month is private to the workspace',{timeout:60000},async()=>{
 const c=await openCabinet();try{
  const owner=await c.enter('/setup',{workspace:'Synthetic',name:'Owner',username:'trade',email:'trade@example.invalid',secret:SECRET,password:PASSWORD}),a=(await c.post('/clients',{name:'A',cui:ME},owner,201)).client.id;
  const save=(version,x={},code=201)=>c.post('/firm-activities',{client:a,version,retail:true,production:false,online:false,confirm:true,...x},owner,code);
  assert.deepEqual((await c.json('/firm-activities',{cookie:owner})).activities,{});assert.equal((await save(0)).activities[a].retail,1);await save(0,{},409);await save(1,{online:'da'},400);assert.equal((await save(1,{online:true})).activities[a].online,1);
  await save(0,{client:crypto.randomUUID()},404);await assert.rejects(c.DB.prepare('UPDATE firm_activities SET retail=0').run(),/firm_activity_guard/);
  const get=(x,o)=>c.json('/trade-month?client='+x+'&period=2026-12',o);assert.equal((await get(a,{cookie:owner})).totals.sales,0);await get(a,{code:401});await get(crypto.randomUUID(),{cookie:owner,code:404});
 }finally{await c.close()}
});
