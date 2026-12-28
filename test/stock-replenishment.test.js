import test from 'node:test';
import assert from 'node:assert/strict';
import {replenishmentCandidates,validateReplenishmentLines,replenishmentCSV,replenishmentQty,handleStockReplenishment} from '../src/stock-replenishment.js';
import {stockReplenishmentHTML} from '../src/stock-replenishment-ui.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const p=(n,minimum,unit='kg')=>({id:id(n),sku:'P'+n,name:'Produs '+n,minimum,unit});
const loc=[{id:id(10),name:'A'},{id:id(11),name:'B'}];
const m=(i,product,from,to,quantity,rev=null)=>({id:id(i),ordinal:i,product_id:id(product),from_location:from==null?null:id(from),to_location:to==null?null:id(to),quantity,reversal_of:rev});
test('minimum shortfall exact by product, across locations, equality not shortage, transfers and reversal immutable',()=>{
 const products=[p(1,5000),p(2,1000,'buc'),p(3,0,'set')];
 const moves=[m(20,1,null,10,2500),m(21,1,10,11,1250),m(22,2,null,10,1000),m(23,1,11,null,250),m(24,1,null,11,250,id(23))];
 const copy=structuredClone(moves);
 const r=replenishmentCandidates(products,loc,moves);
 assert.equal(r.stock_revision,id(24));assert.equal(r.product_count,3);assert.deepEqual(r.items,[{product_id:id(1),sku:'P1',name:'Produs 1',unit:'kg',actual:2500,minimum:5000,shortfall:2500}]);assert.deepEqual(moves,copy);
 assert.equal(replenishmentQty(2501),'2.501');
});
test('user selection exact per-unit, positive qty, no extra fields or duplicates or unrelated product',()=>{
 const items=replenishmentCandidates([p(1,5000)],loc,[]).items;
 const line={product_id:id(1),quantity:'1,005',supplier:'Furnizor declarat'};
 assert.equal(validateReplenishmentLines([line],items)[0].planned,1005);
 for(const invalid of [[line,line],[{...line,product_id:id(2)}],[{...line,quantity:'0'}],[{...line,quantity:1}],[{...line,quantity:'1.2345'}],[{...line,quantity:'1e1'}],[{...line,price:'2'}],[{...line,supplier:'bad\nvalue'}]])assert.throws(()=>validateReplenishmentLines(invalid,items));
 assert.deepEqual(validateReplenishmentLines([],items),[]);
});
test('CSV quotes formula-like supplier/product fields and retains exact quantities, no purchasing action',()=>{
 const s=replenishmentCSV({state:'draft',lines:[{sku:'=1+1',name:'A"B',unit:'kg',actual:1000,minimum:2500,shortfall:1500,planned:1755,supplier:'  @foo'}]});
 assert.match(s,/"'=1\+1"/);assert.match(s,/"A""B"/);assert.match(s,/"'  @foo"/);assert.match(s,/"1.755"/);
});
test('UI escapes labels, defaults to no selected lines, stale plan not reused or exported',()=>{
 const r=replenishmentCandidates([p(1,5000)],loc,[]);r.items[0].name='<script>alert(1)</script>';
 let h=stockReplenishmentHTML([{id:id(4),name:'Client'}],id(4),r,false,'');
 assert.match(h,/&lt;script&gt;/);assert.doesNotMatch(h,/data-select checked/);
 r.draft={state:'reviewed',lines:[{...r.items[0],planned:2000,supplier:'A'}],updated_at:'2026-12-01'};r.draft_stale=true;
 h=stockReplenishmentHTML([],id(4),r,false,'');assert.doesNotMatch(h,/data-select checked/);assert.match(h,/data-replenish="csv" disabled/);
});
test('handler returns null for unrelated route and rejects unauthenticated/collaborator before database',async()=>{
 const req=path=>new Request('https://example.invalid'+path);
 const h={err:(status,m)=>Object.assign(Error(m),{status}),accountant:u=>{if(u.role!=='accountant')throw Object.assign(Error('role'),{status:403})}};
 assert.equal(await handleStockReplenishment(req('/api/other'),{},null,h),null);
 await assert.rejects(handleStockReplenishment(req('/api/stock-replenishment'),{},null,h),{status:401});
 await assert.rejects(handleStockReplenishment(req('/api/stock-replenishment'),{},{role:'collaborator'},h),{status:403});
});
