import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDepreciationPlan,depreciationSchedule,depreciationCSV,handleAssetDepreciation} from '../src/asset-depreciation.js';
import {assetDepreciationHTML} from '../src/asset-depreciation-ui.js';
const b={cost:'100.00',currency:'RON',residual:'10.00',opening_accumulated:'20.01',start_month:'2026-12',remaining_months:3};
test('cent exact even quotient remainder, year transition and opening accumulation',()=>{
 const p=parseDepreciationPlan(b),r=depreciationSchedule(p);
 assert.deepEqual(r.map(x=>x.month),['2026-12','2027-01','2027-02']);
 assert.deepEqual(r.map(x=>x.charge),[2333,2333,2333]);assert.equal(r[0].opening,7999);assert.equal(r.at(-1).carrying,1000);
 const s=depreciationSchedule(parseDepreciationPlan({...b,opening_accumulated:'20.00'}));assert.deepEqual(s.map(x=>x.charge),[2334,2333,2333]);
 assert.equal(s.at(-1).accumulated,9000);
});
test('explicit money currency and dates; rejects typed numbers, ambiguous formats and invalid remaining term',()=>{
 for(const x of [{cost:100},{cost:'1e2'},{residual:'10.001'},{opening_accumulated:'100'},{currency:''},{remaining_months:121},{remaining_months:'3'},{remaining_months:0},{start_month:'2026-13'},{start_month:'2099-12'}])assert.throws(()=>parseDepreciationPlan({...b,...x}));
 const p=parseDepreciationPlan({...b,residual:'80',opening_accumulated:'20'});assert(depreciationSchedule(p).every(r=>r.charge===0&&r.carrying===8000));
});
test('CSV exact and formula-safe and UI escapes names, does not infer declared value',()=>{
 const p={...parseDepreciationPlan(b),asset_code:'=1',asset_name:'<script>',id:'one',ordinal:1,asset_revision:'x'};
 assert.match(depreciationCSV(p),/"'=1"/);assert.match(depreciationCSV(p),/"10.00"/);
 const html=assetDepreciationHTML([], 'client','asset',{assets:[{id:'asset',name:'<script>',code:'=1',revision:'y',declared_value:123456}],history:[p]},false,'','one');
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/123456/);assert.match(html,/non|nefiscal|fiscal/);assert.match(html,/modificat după salvare/);
});
test('owner-only route denies unauthenticated and non-accountant before DB',async()=>{
 const r=new Request('https://example.invalid/api/asset-depreciation'),h={err:(status,m)=>Object.assign(Error(m),{status}),accountant:u=>{if(u.role!=='accountant')throw Object.assign(Error('role'),{status:403})}};
 await assert.rejects(handleAssetDepreciation(r,{},null,h),{status:401});await assert.rejects(handleAssetDepreciation(r,{},{role:'client'},h),{status:403});
});
