import test from 'node:test';import assert from 'node:assert/strict';
import {openCabinet,seedCabinet} from './support/cabinet.js';import {correctionArea} from '../src/document-corrections.js';
test('marked area is bounded',()=>{
 assert.equal(correctionArea(null),null);assert.deepEqual(correctionArea({x:.1,y:.2,width:.33333,height:.5}),{x:.1,y:.2,width:.333,height:.5});
 for(const x of [{x:0,y:0,width:2,height:1},{x:.9,y:0,width:.5,height:.5},{x:0,y:0,width:0,height:.1},{x:0,y:0,width:1},'x',{x:NaN,y:0,width:1,height:1}])assert.throws(()=>correctionArea(x));
});
test('a new photo answers one correction, keeps the refused original and frees the month',{timeout:90000},async()=>{
 const cab=await openCabinet();try{
  const s=await seedCabinet(cab),{json,post,request,DB}=cab,old=await DB.prepare('SELECT id,kind,client_id,intake_period FROM documents WHERE id=?').bind(s.invoice).first();
  await DB.prepare("UPDATE documents SET intake_period='2026-12',status='review' WHERE id=?").bind(old.id).run();
  const month=async()=>(await json('/client/checklist?period=2026-12',{cookie:s.client})).packet,ready=async()=>(await json('/monthly-readiness?period=2026-12&client='+old.client_id,{cookie:s.owner})).rows[0].corrections;
  await post('/documents/'+old.id+'/reject',{note:'Totalul nu se vede',area:{x:0,y:0,width:3,height:1}},s.owner,400);
  await post('/documents/'+old.id+'/reject',{note:'Totalul nu se vede',area:{x:0,y:.6,width:1,height:.4}},s.owner);
  await DB.prepare("UPDATE documents SET note='NOTA INTERNA' WHERE id=?").bind(old.id).run();
  const seen=(await json('/documents/'+old.id,{cookie:s.client})).document;assert.equal(seen.correction.area.y,.6);assert.equal(seen.correction_message,'Totalul nu se vede');assert.doesNotMatch(JSON.stringify(seen),/NOTA INTERNA/);
  assert.equal((await month()).correction,1);assert.equal(await ready(),1);
  const send=async(cookie,kind,body,status)=>{const f=new FormData();f.append('file',new File([body],'poza-noua.pdf',{type:'application/pdf'}));f.append('kind',kind);f.append('client_id',old.client_id);f.append('replaces',old.id);const r=await request('/documents',{method:'POST',cookie,body:f});assert.equal(r.status,status,await r.clone().text());return r.json()};
  await send(s.client,'other','%PDF-1.4 wrong kind',400);
  const sent=await send(s.client,old.kind,'%PDF-1.4 clear photo',201);assert.equal(sent.replaced,true);
  await send(s.client,old.kind,'%PDF-1.4 second photo',409);
  assert.equal((await month()).correction,0);assert.equal(await ready(),0);
  const before=(await json('/documents/'+old.id,{cookie:s.owner})).document,after=(await json('/documents/'+sent.id,{cookie:s.owner})).document;
  assert.equal(before.status,'rejected');assert.equal(before.correction.replacement.id,sent.id);assert.equal(after.replaces.id,old.id);
  assert.equal((await DB.prepare('SELECT intake_period FROM documents WHERE id=?').bind(sent.id).first()).intake_period,'2026-12');
  // If the new photo is deleted, the correction opens again and accepts another one.
  await DB.prepare('DELETE FROM documents WHERE id=?').bind(sent.id).run();assert.equal((await month()).correction,1);
  const third=await send(s.client,old.kind,'%PDF-1.4 third photo',201);assert.equal(third.replaced,true);assert.equal((await month()).correction,0);
  assert.equal((await request('/documents/'+old.id+'/file',{cookie:s.owner})).status,200);
 }finally{await cab.close()}
});
