import test from 'node:test';
import assert from 'node:assert/strict';
import {compareTakings,distinctRows,cardPayout} from '../src/daily-takings.js';
import {zIdentity} from '../src/paperwork.js';
import {openCabinet,PASSWORD,SECRET} from './support/cabinet.js';
const z=(number,date,x={},status='approved')=>{const data={zMode:'standard',number,device:'AB1234567890',date,currency:'RON',net:100,vat:21,total:121,cash:21,card:100,other:0,...x};return {id:'z'+number,kind:'z',status,name:'Z'+number,intake_period:date.slice(0,7),duplicate_key:zIdentity(data),identity_count:1,data}};
const run=x=>compareTakings({period:'2026-12',docs:[],cash:[],statements:[],settlements:[],...x});
test('till cash and card are compared by day; unchecked reports are listed, not counted',()=>{
 const r=run({docs:[z('0001','2026-12-01'),z('0002','2026-12-02'),z('0003','2026-12-03',{},'review'),z('0004','2026-12-04',{zMode:'taxi',card:null,cash:null,other:null})],
  cash:[{entry_date:'2026-12-01',direction:'in',kind:'cash',amount:2100},{entry_date:'2026-12-01',direction:'in',kind:'pos',amount:10000},{entry_date:'2026-12-02',direction:'in',kind:'cash',amount:2000},{entry_date:'2026-12-02',direction:'out',kind:'cash',amount:500}]});
 assert.deepEqual(r.days.slice(0,2).map(d=>[d.cash_difference,d.pos_difference]),[[0,0],[-100,-10000]]);assert.equal(r.days[2].split,false);assert.equal(r.days[2].cash_difference,null);assert.deepEqual(r.skipped.map(s=>s.id),['z0003']);assert.equal(r.totals.z,36300);
});
test('overlapping statements count a payout once, equal payouts in one statement twice',()=>{
 const a={date:'2026-12-05',cents:9800,description:'Decontare POS',reference:'1'},s=(...rows)=>({account:'RO1',rows});
 assert.equal(distinctRows([s(a),s(a)],'2026-12').length,1);assert.equal(distinctRows([s(a,a),s(a)],'2026-12').length,2);assert.equal(distinctRows([s(a)],'2026-11').length,0);
 assert(cardPayout(a));assert(!cardPayout({cents:5,description:'Factura Cardinal SRL'}));assert(!cardPayout({cents:-5,description:'POS'}));
 assert.equal(run({docs:[z('0001','2026-12-01')],statements:[s(a)]}).totals.card_open,200);
});
test('a net platform payout never adds revenue: sales are gross less refunds',()=>{
 const r=run({settlements:[{id:'s',channel:'Platformă',reference:'12',totals:{gross_cents:100000,fee_cents:15000,refund_cents:10000,adjustment_cents:0,expected_cents:75000},bank_cents:75000}]});
 assert.equal(r.totals.platform_sales,90000);assert.equal(r.platforms[0].difference,0);assert.equal(r.totals.z,0);
});
test('takings read only the chosen firm, for the accountant',{timeout:60000},async()=>{
 const c=await openCabinet();try{
  const owner=await c.enter('/setup',{workspace:'Synthetic',name:'Owner',username:'takings',email:'takings@example.invalid',secret:SECRET,password:PASSWORD}),make=async(name,cui)=>(await c.post('/clients',{name,cui},owner,201)).client.id;
  const a=await make('A','12345678'),b=await make('B','23456789'),ws=await c.DB.prepare('SELECT id FROM workspaces').first(),me=await c.DB.prepare('SELECT id FROM users').first();
  await c.DB.batch([c.DB.prepare("INSERT INTO cash_workbooks(id,workspace_id,client_id,period,opening,revision,created_by) VALUES('b',?,?,'2026-12',0,'r',?)").bind(ws.id,a,me.id),c.DB.prepare("INSERT INTO cash_work_entries(id,book_id,ordinal,entry_date,direction,amount,description,created_by,kind) VALUES('e','b',1,'2026-12-02','in',5000,'Test',?,'pos')").bind(me.id)]);
  const read=(x,o={cookie:owner})=>c.json('/daily-takings?client='+x+'&period=2026-12',o);assert.equal((await read(a)).totals.pos,5000);assert.equal((await read(b)).days.length,0);await read(a,{code:401});await read(crypto.randomUUID(),{cookie:owner,code:404});
 }finally{await c.close()}
});
