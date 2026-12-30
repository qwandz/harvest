// The cases stated in docs/IMPLEMENTARE.md for J04 and G05, on the actual Worker and local D1/R2.
import test from 'node:test';import assert from 'node:assert/strict';
import {openCabinet,seedCabinet} from './support/cabinet.js';
test('journal drafts refuse a one-ban difference, an archived account and a sealed month, and keep the earlier version',{timeout:90000},async()=>{
 const cab=await openCabinet();try{
  const s=await seedCabinet(cab),{json,post,DB}=cab,client=s.clients[0].id;
  const account=async(name,code)=>(await post('/work-accounts',{client,name,code,confirm:true},s.owner,201)).account;
  const a=await account('Cheltuieli','628'),b=await account('Furnizori','401'),old=await account('Cont vechi','999');
  const lines=(d,c,x=b)=>[{account_id:a.id,account_revision:a.revision,side:'debit',amount:d},{account_id:x.id,account_revision:x.revision,side:'credit',amount:c}];
  const draft=(l,date='2026-11-10',code=201)=>post('/journal-drafts',{client,entry_date:date,description:'Chirie birou',lines:l,confirm:true},s.owner,code);
  await draft(lines('100.00','100.01'),undefined,400);
  const d=(await draft(lines('100.00','100.00'))).draft;
  await post('/work-accounts/'+old.id+'/archive',{revision:old.revision,confirm:true},s.owner);await draft(lines('1.00','1.00',old),undefined,409);
  await json('/journal-drafts/'+d.id,{method:'PATCH',cookie:s.owner,body:{entry_date:'2026-11-10',description:'Chirie corectată',lines:lines('100.01','100.01'),confirm:true,revision:d.revision}});
  const {versions}=await json('/journal-drafts/'+d.id+'/history',{cookie:s.owner});assert.deepEqual(versions.map(v=>[v.description,v.lines[0].amount]),[['Chirie corectată',10001],['Chirie birou',10000]]);
  await DB.prepare("INSERT INTO work_month_seals(id,workspace_id,client_id,period,version,state,source_hash,snapshot,report,reason,actor) SELECT 'seal',workspace_id,id,'2026-10',1,'sealed',?,'[]','{}','Lună verificată',(SELECT id FROM users WHERE workspace_id=clients.workspace_id AND role='accountant' LIMIT 1) FROM clients WHERE id=?").bind('a'.repeat(64),client).run();
  await draft(lines('5.00','5.00'),'2026-10-10',409);
 }finally{await cab.close()}
});
test('a photo taken at the cabinet and later sent through the portal stays one document with its first source',{timeout:90000},async()=>{
 const cab=await openCabinet();try{
  const s=await seedCabinet(cab),{json,request,DB}=cab,client=s.clients[0].id,first=await s.upload(s.owner,client,s.png(9),'bon-cabinet.png','receipt');
  const origin=async()=>(await json('/documents/'+first.id,{cookie:s.owner})).document.intake_origin;assert.deepEqual(await origin(),{channel:'office',operator:'Ana Exemplu'});
  const f=new FormData();f.set('file',new File([s.png(9)],'alt-nume.png',{type:'image/png'}));f.set('kind','receipt');f.set('period',s.period);
  const again=await request('/documents',{method:'POST',cookie:s.client,body:f}),r=await again.json();assert.ok(again.ok,JSON.stringify(r));assert.equal(r.duplicate,true);assert.equal(r.id,first.id);
  assert.equal((await DB.prepare("SELECT count(*) n FROM documents WHERE client_id=? AND kind='receipt'").bind(client).first()).n,1);assert.equal((await origin()).channel,'office');
 }finally{await cab.close()}
});
