import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBook,assetPosition,compareAssets} from '../src/asset-books.js';
import {openCabinet,PASSWORD,SECRET} from './support/cabinet.js';
const base={in_service:'2026-01-20',cls:'technology',method:'linear',cost:'12000',tax_cost:'12000',residual:'0',months:24,tax_months:24,asset_account:'2131',depreciation_account:'2813',events:[]};
const at=(b,m)=>assetPosition(parseBook({...base,...b}),m);
test('depreciation starts the month after use begins and ends exactly at cost',()=>{
 assert.equal(at({},'2026-01').accumulated,0);assert.equal(at({},'2026-02').accumulated,50000);
 const odd=at({cost:'10000,01',tax_cost:'10000,01'},'2030-01');assert.equal(odd.accumulated,1000001);assert.equal(odd.rows.length,24);assert.equal(odd.state,'done');
 assert.equal(at({},'2025-12').cost,0);
});
test('a sale before full depreciation keeps the remaining accounting and tax values apart',()=>{
 const events=[{type:'sell',date:'2026-12-10',price:'5000'}],p=at({tax_months:36,events},'2027-06');
 assert.equal(p.rows.length,11);assert.equal(p.exit.carrying,1200000-550000);assert.equal(p.exit.result,500000-650000);
 assert.equal(p.exit.tax_left,1200000-366667);assert.equal(p.exit.tax_result,500000-833333);
 assert.equal(at({events,exit_month:false},'2027-06').rows.length,10);
 assert.equal(at({events},'2026-11').exit,null,'the sale is not visible before its month');
});
test('upgrades spread the remaining value over the remaining months; storage pauses both sides',()=>{
 const p=at({events:[{type:'modernize',date:'2027-01-15',value:'2400'}]},'2028-01');
 assert.equal(p.rows[11].charge,50000);assert.equal(p.rows[12].charge,70000);assert.equal(p.accumulated,1440000);assert.equal(p.carrying,0);
 assert.throws(()=>at({events:[{type:'modernize',date:'2029-01-15',value:'2400'}]},'2029-02'),/câte luni/);
 const s=at({events:[{type:'suspend',date:'2026-03-05'},{type:'resume',date:'2026-06-05'}]},'2026-07');assert.deepEqual(s.rows.map(r=>r.month),['2026-02','2026-03','2026-07']);
});
test('faster tax methods follow their limits and conditions; the car limit is monthly',()=>{
 const a=at({method:'accelerated',tax_months:36},'2029-01');assert.equal(a.rows.slice(0,12).reduce((n,r)=>n+r.tax,0),600000);assert.equal(a.tax_accumulated,1200000);assert.equal(a.rows[12].tax,25000);
 assert.equal(at({method:'super',new_asset:true,tax_months:36},'2027-01').tax_accumulated,780000);
 assert.throws(()=>at({method:'super',new_asset:true,in_service:'2027-01-05'},'2027-02'),/2026/);assert.throws(()=>at({method:'accelerated',cls:'construction'},'2027-02'));
 const car={cls:'car',cost:'96000',tax_cost:'96000',months:48,tax_months:48};assert.equal(at(car,'2026-02').rows[0].deductible,150000);assert.equal(at({...car,car_full:true},'2026-02').rows[0].deductible,200000);
 assert.equal(at({...car,events:[{type:'sell',date:'2026-05-01',price:'90000'}]},'2026-06').exit.tax_result,null);
});
test('sheets are compared with the trial balance, including accounts nobody has a sheet for',()=>{
 const b=parseBook(base);assert.equal(compareAssets([b],'2026-03','2131;12000;0\n2813;0;1000').exact,true);
 assert.equal(compareAssets([b],'2026-03','2131.01;12000;0\n2813.01;0;1000').exact,true);
 const d=compareAssets([b],'2026-03','2131;12000;0\n2813;0;900\n2133;50;0');assert.deepEqual(d.lines.filter(l=>l.difference).map(l=>[l.account,l.difference]),[['2813',10000],['2133',5000]]);
 const sold=parseBook({...base,events:[{type:'scrap',date:'2026-03-02'}]});assert.equal(compareAssets([sold],'2026-03','1012;1;0').exact,true);
});
test('sheets stay in their firm, keep every version and refuse a stale save',{timeout:60000},async()=>{
 const c=await openCabinet();try{
  const owner=await c.enter('/setup',{workspace:'Synthetic',name:'Owner',username:'assetowner',email:'asset@example.invalid',secret:SECRET,password:PASSWORD});
  const firm=async(name,cui)=>(await c.post('/clients',{name,cui},owner,201)).client.id,a=await firm('A','12345678'),b=await firm('B','23456789');
  const asset=(await c.post('/work-assets/create',{client:a,code:'U-1',name:'Utilaj',kind:'equipment',confirm:true},owner,201)).id;
  const save={client:a,asset,version:0,book:base,confirm:true};
  await c.post('/asset-books',{...save,client:b},owner,404);await c.post('/asset-books',save,owner,201);await c.post('/asset-books',save,owner,409);
  await c.post('/asset-books',{...save,version:1,book:{...base,events:[{type:'sell',date:'2026-06-01',price:'8000'}]}},owner,201);
  const g=await c.json('/asset-books?client='+a+'&month=2026-12',{cookie:owner});assert.equal(g.assets[0].version,2);assert.equal(g.assets[0].position.exit.carrying,1200000-250000);
  assert.equal((await c.json('/asset-books?client='+b+'&month=2026-12',{cookie:owner})).assets.length,0);await c.json('/asset-books?client='+a+'&month=2026-12',{code:401});
  assert.equal((await c.post('/asset-books/compare',{client:a,month:'2026-04',balance:'2131;12000;0\n2813;0;1500'},owner)).exact,true);
  await assert.rejects(c.DB.prepare('DELETE FROM asset_books').run(),/immutable/);
 }finally{await c.close()}
});
