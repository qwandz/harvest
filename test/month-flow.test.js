import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {openCabinet,seedCabinet} from './support/cabinet.js';
const sample=readFileSync(new URL('./sample-invoice.xml',import.meta.url),'utf8');
test('one supplier decision clears the same invoice at many firms; anything unusual stays with a person',{timeout:120000},async()=>{
 const cab=await openCabinet();try{
  const s=await seedCabinet(cab),{json,post,DB,FILES}=cab,[a,b,c]=s.clients,F='/month-flow',Q=F+'?period=2026-12';
  const xml=(cuiTo,no,edit=x=>x)=>edit(sample.replace('RO87654321','RO'+cuiTo).replace('DEMO-001',no)),put=(firm,no,edit)=>s.upload(s.owner,firm.id,xml(firm.cui,no,edit),no+'.xml','invoice');
  const one=await put(b,'F-10'),two=await put(c,'F-11'),zero=await put(c,'F-12',x=>x.replace(/>21(\.00)?<\/cbc:Percent>/,'>0</cbc:Percent>')),foreign=await s.upload(s.foreign,s.foreignClient.id,xml(s.foreignClient.cui,'X-1'),'x.xml','invoice');
  const load=async()=>Object.fromEntries((await json(Q,{cookie:s.owner})).items.map(x=>[x.id,x]));
  let now=await load();assert.equal(now[foreign.id],undefined);assert.deepEqual([one,two].map(x=>now[x.id].state),['teach','teach']);assert.equal(now[zero.id].state,'check');
  const rule={supplier_cui:'RO12345678',account:'628',deduction:'',reverse:'no',cash_vat:'no',clients:[b.id,c.id],confirm:true};
  await post(F+'/rules',{...rule,clients:[b.id,s.foreignClient.id]},s.owner,404);await post(F+'/rules',{...rule,account:'abc'},s.owner,400);await post(F+'/rules',rule,s.client,403);
  const stale=now[one.id].version;await post(F+'/rules',rule,s.owner,201);now=await load();
  assert.deepEqual([one,two].map(x=>now[x.id].state),['clean','clean']);assert.equal(now[s.invoice].state,'teach','a firm that was not chosen keeps waiting');
  const pick=(...ids)=>ids.map(x=>({id:x.id,version:now[x.id].version}));
  // What was seen before the decision, or needs a person, is never approved in a group.
  assert.deepEqual(await post(F+'/approve',{items:[{id:one.id,version:stale},...pick(zero)],confirm:true},s.owner),{approved:0,skipped:2});
  assert.deepEqual(await post(F+'/approve',{items:pick(one,two),confirm:true},s.owner),{approved:2,skipped:0});
  const saved=JSON.parse((await DB.prepare('SELECT data FROM documents WHERE id=?').bind(one.id).first()).data);assert.deepEqual([saved.lines[0].account,saved.reverse,saved.cashVAT],['628','no','no']);
  now=await load();assert.equal(now[one.id].state,'ready');
  const lot={period:'2026-12',client_id:b.id,ids:pick(one),confirm:true};await post(F+'/prepare',{...lot,client_id:c.id},s.owner,409);
  const made=await post(F+'/prepare',lot,s.owner,201);assert.equal(made.count,1);await post(F+'/prepare',lot,s.owner,409);
  const file=await (await FILES.get((await DB.prepare('SELECT object_key FROM exports WHERE id=?').bind(made.id).first()).object_key)).text();assert.match(file,/F-10/);assert.match(file,/<Cont>628<\/Cont>/);
  // Next month a different description at the same supplier needs no new decision.
  const next=await put(b,'F-20',x=>x.replace(/(<cbc:Name>)[^<]+/,'$1Servicii ianuarie'));assert.equal((await load())[next.id].state,'clean');
 }finally{await cab.close()}
});
