import test from 'node:test';
import assert from 'node:assert/strict';
import {monthCosts,booksFor} from '../src/firm-books.js';
import {openCabinet,PASSWORD,SECRET} from './support/cabinet.js';
const doc=(id,x={},kind='invoice')=>({id,kind,name:id,data:JSON.stringify({number:id,date:'2026-12-05',currency:'RON',net:100,vat:21,total:121,buyer:{cui:'RO12345678'},seller:{name:'Furnizor',cui:'1'},...x})});
const draft=(id,x={})=>({id,entry_date:'2026-12-06',description:id,source_document_id:null,legacy_source_document_id:null,lines:JSON.stringify([{code:'628',side:'debit',amount:10000},{code:'4426',side:'debit',amount:2100},{code:'401',side:'credit',amount:12100}]),...x});
test('a draft and its document are one cost; a draft without a document is its own',()=>{
 const r=monthCosts([doc('a'),doc('b',{net:null},'receipt')],[draft('j',{source_document_id:'a'}),draft('k',{legacy_source_document_id:'b'}),draft('m')],'12345678');
 assert.equal(r.total,10000+12100+10000);assert.deepEqual(r.items.map(i=>[i.id,i.source,i.drafts.length]),[['a','document',1],['b','document',1],['m','draft',0]]);assert.equal(r.items[1].with_vat,true);
});
test('sales are not costs; storno, other currencies and orphan drafts are named, never added',()=>{
 const r=monthCosts([doc('sale',{buyer:{cui:'9'}}),doc('eur',{currency:'EUR'}),doc('st',{creditNote:true}),doc('gol',{net:null,total:null})],[draft('x',{source_document_id:'eur'}),draft('y',{source_document_id:'gone'})],'12345678');
 assert.equal(r.total,0);assert.deepEqual(r.excluded.map(e=>[e.id,e.reason]),[['eur','currency'],['st','special'],['gol','amount'],['x','draft_excluded'],['y','draft_elsewhere']]);
});
test('the program in force follows the month and the latest correction',()=>{
 const h=[{version:3,system:'saga_web',since:'2027-01'},{version:2,system:'saga_c',since:'2026-01'},{version:1,system:'ciel',since:'2026-01'}];
 assert.equal(booksFor(h,'2026-12').system,'saga_c');assert.equal(booksFor(h,'2027-02').system,'saga_web');assert.equal(booksFor(h,'2025-12'),null);
});
test('the choice is per firm, versioned and permanent',{timeout:60000},async()=>{
 const c=await openCabinet();try{
  const owner=await c.enter('/setup',{workspace:'Synthetic',name:'Owner',username:'books',email:'books@example.invalid',secret:SECRET,password:PASSWORD}),make=async(name,cui)=>(await c.post('/clients',{name,cui},owner,201)).client.id;
  const a=await make('A','12345678'),b=await make('B','23456789'),save=(client,version,x={},code=201)=>c.post('/firm-books',{client,period:'2026-12',since:'2026-01',system:'saga_c',version,confirm:true,...x},owner,code),read=(x,o={cookie:owner})=>c.json('/firm-books?client='+x+'&period=2026-12',o);
  assert.equal((await read(a)).current,null);assert.equal((await save(a,0)).current.system,'saga_c');await save(a,0,{},409);await save(a,1,{system:'other'},400);await save(a,1,{system:'excel'},400);
  assert.equal((await save(a,1,{system:'other',label:'Program propriu',since:'2027-01'})).current.system,'saga_c');assert.equal((await read(a)).history.length,2);assert.equal((await read(b)).current,null);
  await read(a,{code:401});await read(crypto.randomUUID(),{cookie:owner,code:404});
  await assert.rejects(c.DB.prepare("UPDATE firm_books SET system='ciel'").run(),/firm_books_guard/);await assert.rejects(c.DB.prepare('DELETE FROM firm_books').run(),/firm_books_guard/);
 }finally{await c.close()}
});
