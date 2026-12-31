import test from 'node:test';
import assert from 'node:assert/strict';
import {packedQuantity} from '../src/stock-work.js';
import {openCabinet,PASSWORD,SECRET} from './support/cabinet.js';
test('packs convert exactly or not at all',()=>{
 assert.equal(packedQuantity('2','12'),24000);assert.equal(packedQuantity('1,5','0,5'),750);assert.throws(()=>packedQuantity('0.001','0.5'),/exact/);assert.throws(()=>packedQuantity('999999','999999'),/exact/);
});
test('returns belong to their sale and inventory differences post once, together',{timeout:60000},async()=>{
 const c=await openCabinet();try{
  const owner=await c.enter('/setup',{workspace:'Synthetic',name:'Owner',username:'stockkinds',email:'stock@example.invalid',secret:SECRET,password:PASSWORD});
  const client=(await c.post('/clients',{name:'A',cui:'12345678'},owner,201)).client.id,make=async(a,b)=>(await c.post('/stock-work/'+a,{client,...b,confirm:true},owner,201)).id;
  const p=await make('product',{name:'Apă',sku:'APA',unit:'buc',minimum:'0'}),q=await make('product',{name:'Suc',sku:'SUC',unit:'buc',minimum:'0'}),loc=await make('location',{name:'Magazin'});
  const read=()=>c.json('/stock-work?client='+client,{cookie:owner});
  const move=async(kind,quantity,x={},code=201)=>c.post('/stock-work/move',{client,revision:(await read()).revision,product_id:p,kind,quantity,description:'Document sintetic',confirm:true,...(['reception','customer_return'].includes(kind)?{to_location:loc}:{from_location:loc}),...x},owner,code);
  await move('reception','2',{pack_unit:'bax',pack_size:'12'});let s=await read();assert.equal(s.items.find(i=>i.id===p).quantity,24000);assert.equal(s.moves[0].entered,'2 bax × 12');
  await move('sale','25',{},409);await move('reception','1',{from_location:loc,to_location:''},409);await move('shortage','1',{},400);
  const sale=(await move('sale','10')).id;await move('customer_return','1',{},400);await move('customer_return','1',{sale_id:sale,product_id:q},409);
  const back=(await move('customer_return','4',{sale_id:sale})).id;await move('customer_return','7',{sale_id:sale},409);
  s=await read();const item=s.items.find(i=>i.id===p);assert.deepEqual([item.quantity,item.sold,item.returned,item.net_sold],[18000,10000,4000,6000]);
  const undo=async(entry,code)=>c.post('/stock-work/reverse',{client,revision:(await read()).revision,entry,reason:'Corecție sintetică',confirm:true},owner,code);
  await undo(sale,409);await undo(back,201);await undo(sale,201);s=await read();assert.equal(s.items.find(i=>i.id===p).net_sold,0);
  // Count: one shortage and one surplus, posted together after approval.
  const count=async(values)=>{
   let x=(await c.post('/stock-counts',{client,location_id:loc,product_ids:[p,q],confirm:true},owner,201)).session;
   x=(await c.json('/stock-counts/'+x.id,{method:'PATCH',cookie:owner,body:{revision:x.revision,actual:x.lines.map(l=>({product_id:l.product_id,quantity:values[l.product_id]})),reason:'Numărat',confirm:true}})).session;return x};
  let x=await count({[p]:'22',[q]:'3'});const post=(x,code)=>c.post('/stock-work/adjust',{client,count:x.id,revision:x.revision,confirm:true},owner,code);
  await post(x,409);x=(await c.post('/stock-counts/'+x.id+'/review',{revision:x.revision,reason:'Verificat',confirm:true},owner)).session;
  assert.equal((await post(x,201)).posted,2);await post(x,409);s=await read();assert.deepEqual(s.items.map(i=>i.quantity).sort(),[22000,3000]);
  assert.equal((await c.json('/stock-counts/'+x.id,{cookie:owner})).session.posted,2);
  // A movement after the count makes its difference unreliable: nothing is posted.
  let y=await count({[p]:'20',[q]:'3'});y=(await c.post('/stock-counts/'+y.id+'/review',{revision:y.revision,reason:'Verificat',confirm:true},owner)).session;await move('consumption','1');await post(y,409);
  assert.equal((await read()).items.find(i=>i.id===p).quantity,21000);
 }finally{await c.close()}
});
