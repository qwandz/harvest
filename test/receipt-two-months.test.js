// One purchase must not enter the books twice because its photo was sent for two months.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openCabinet,seedCabinet} from './support/cabinet.js';
test('the same file stays in one month, and a second photo of an approved receipt needs an explicit decision',{timeout:60000},async t=>{
 const cab=await openCabinet();t.after(()=>cab.close());const seed=await seedCabinet(cab),owner=seed.owner,client=seed.clients[0].id,other=seed.clients[1].id;
 const send=(tail,period,to=client)=>{const f=new FormData();f.append('file',new File([new Uint8Array([0xff,0xd8,0xff,0xe0,tail,1,2,3])],'bon'+tail+'.jpg',{type:'image/jpeg'}));f.append('kind','receipt');f.append('client_id',to);f.append('period',period);return cab.request('/documents',{method:'POST',body:f,cookie:owner})};
 const first=await (await send(1,'2026-12')).json();
 const refused=await send(1,'2027-01');assert.equal(refused.status,409);assert.match((await refused.json()).error,/deja în dosarul 2026-12/);
 const again=await (await send(1,'2026-12')).json();assert.deepEqual(again,{id:first.id,duplicate:true,period:'2026-12'});
 // iOS writes different bytes for the same photo: accepted as a file, caught before it counts.
 const second=await send(2,'2027-01');assert.equal(second.status,201);const copy=await second.json();
 const data=x=>({number:'77',date:'2026-12-30',total:121,net:100,vat:21,currency:'RON',seller:{name:'Magazin',cui:'RO12345674'},...x});
 const approve=(id,x={},extra={})=>cab.request('/documents/'+id+'/approve',{method:'POST',cookie:owner,body:{data:data(x),confirm:true,...extra}});
 assert.equal((await approve(first.id)).status,200);
 for(const seller of [{name:'Magazin',cui:'12345674'},{name:'',cui:''}]){const r=await approve(copy.id,{seller});assert.equal(r.status,409);const e=await r.json();assert.equal(e.code,'same_receipt');assert.match(e.error,/bon1\.jpg, în dosarul 2026-12/)}
 const state=async id=>(await cab.DB.prepare('SELECT status FROM documents WHERE id=?').bind(id).first()).status;assert.equal(await state(copy.id),'review');
 // Another shop, another amount or another firm is another purchase.
 const ok=async(id,x)=>{assert.equal((await approve(id,x)).status,200)};
 await ok((await (await send(3,'2027-01')).json()).id,{seller:{name:'Alt',cui:'99'}});await ok((await (await send(4,'2027-01')).json()).id,{total:122,net:101});await ok((await (await send(5,'2027-01',other)).json()).id,{});
 assert.equal((await approve(copy.id,{},{distinct_receipt:true})).status,200);
});
