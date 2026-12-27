import test from 'node:test';import assert from 'node:assert/strict';
import {portfolioRows,filterPortfolio} from '../src/portfolio.js';
test('portfolio prioritizes actual outstanding actions and never calls an unconfirmed packet ready',()=>{
 const clients=['a','b','c','d','e','f'].map(id=>({id,name:id==='d'?'Țară SRL':id,cui:id+'123'}));
 const packets=[{client_id:'a',status:'submitted',total:3,rejected:1},{client_id:'b',status:'submitted',total:5,review:2},{client_id:'c',status:'submitted',total:0},{client_id:'d',status:'submitted',total:2},{client_id:'e',status:'draft',total:1}];
 const tasks=[{client_id:'a',status:'open',due_date:'2026-12-01'},{client_id:'d',status:'done'},{client_id:'e',status:'done'}];
 const r=portfolioRows(clients,packets,tasks,'2026-12-27');
 assert.deepEqual(r.map(x=>[x.id,x.status]),[['a','overdue'],['b','review'],['e','unconfirmed'],['f','unconfirmed'],['c','unplanned'],['d','ready']]);
 assert.equal(r[0].rejected,1);assert.equal(r[1].docs,5);assert.equal(r[5].confirmed,true);
 assert.equal(filterPortfolio(r,{query:'tara'})[0].id,'d');assert.equal(filterPortfolio(r,{status:'ready'}).length,1);assert.equal(filterPortfolio(r,{query:'f123'})[0].id,'f');
});
