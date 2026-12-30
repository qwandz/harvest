import test from 'node:test';import assert from 'node:assert/strict';
import {openCabinet,seedCabinet,PASSWORD} from './support/cabinet.js';
import {maskSensitive} from '../src/personal-data.js';
import {totp} from '../src/totp.js';
test('originals, personal data, lost phone and key change',async t=>{
 const cab=await openCabinet(),s=await seedCabinet(cab,{firms:2}),{post,json,call,DB,FILES,env}=cab,id=s.clients[0].id;
 t.after(()=>cab.close());
 await t.test('a missing original opens an incident, blocks the seal, and only the identical file closes it',async()=>{
  const row=await DB.prepare('SELECT object_key FROM documents WHERE id=?').bind(s.z).first(),bytes=new Uint8Array(await(await FILES.get(row.object_key)).arrayBuffer());
  assert.equal((await post('/originals/check',{client_id:id,confirm:true},s.owner)).missing,0);
  await FILES.delete(row.object_key);
  await call('/documents/'+s.z+'/file',{cookie:s.owner,code:404});
  assert.deepEqual((await json('/originals',{cookie:s.owner})).incidents.map(i=>[i.document_id,i.kind,i.period]),[[s.z,'missing','2026-12']]);
  const seal=period=>DB.prepare("INSERT INTO work_month_seals(id,workspace_id,client_id,period,version,state,source_hash,snapshot,report,reason,actor) SELECT ?,'harvest-owner',?,?,1,'sealed',?,'[]','{}','test',id FROM users WHERE username='contabil'").bind(crypto.randomUUID(),id,period,'a'.repeat(64)).run();
  await assert.rejects(seal('2026-12'),/original_incident_open/);await seal('2026-10');
  const restore=async(b,code,cookie=s.owner)=>{const f=new FormData();f.set('document_id',s.z);f.set('confirm','true');f.set('file',new File([b],'z.png'));return call('/originals/restore',{method:'POST',body:f,cookie,code})};
  await restore(new Uint8Array([1,2,3]),409);assert.equal(await FILES.head(row.object_key),null);
  await restore(bytes,404,s.foreign);await restore(bytes,403,s.client);await restore(bytes,200);
  await call('/documents/'+s.z+'/file',{cookie:s.owner});assert.equal((await json('/originals',{cookie:s.owner})).incidents.length,0);
  await seal('2026-12');
  // Bounded pages continue from the last identifier and the total is cumulative.
  for(let i=0;i<41;i++)await s.upload(s.owner,s.clients[1].id,s.png(i+50),'act-'+i+'.png','other');
  const one=await post('/originals/check',{client_id:s.clients[1].id,confirm:true},s.owner);assert.equal(one.checked,40);assert.ok(one.next);
  const two=await post('/originals/check',{client_id:s.clients[1].id,after:one.next,confirm:true},s.owner);assert.deepEqual([two.checked,two.next],[1,null]);
  const c=(await json('/originals?client='+s.clients[1].id,{cookie:s.owner})).checks[0];assert.deepEqual([c.checked,c.complete],[41,1]);
 });
 await t.test('owner resets a lost factor with own password; previous key still opens stored values',async()=>{
  const start=await post('/mfa/start',{password:PASSWORD,confirm:true},s.client);
  // A key change in the middle: the current key moves to PREVIOUS.
  env.TOKEN_ENCRYPTION_KEY_PREVIOUS=env.TOKEN_ENCRYPTION_KEY;env.TOKEN_ENCRYPTION_KEY='synthetic_changed_'.repeat(3);
  await post('/mfa/enable',{password:PASSWORD,confirm:true,setup_id:start.setup_id,code:await totp(start.secret,Math.floor(Date.now()/30000))},s.client);
  delete env.TOKEN_ENCRYPTION_KEY_PREVIOUS;
  await post('/login',{username:'client',password:PASSWORD},undefined,401);
  const person=(await json('/mfa-reset',{cookie:s.owner})).people[0];assert.equal(person.kind,'client');
  await post('/mfa-reset',{user_id:person.id,password:'gresita-gresita-1',confirm:true},s.owner,401);
  await post('/mfa-reset',{user_id:person.id,password:PASSWORD,confirm:true},s.foreign,404);
  await post('/mfa-reset',{user_id:person.id,password:PASSWORD,confirm:true},s.owner);
  s.client=await cab.enter('/login',{username:'client',password:PASSWORD});
 });
 await t.test('personal data: masked view, scoped copy, closed account keeps documents',async()=>{
  const view=await json('/personal-data?client='+id,{cookie:s.owner}),person=view.accounts[0];
  assert.equal(person.email,'c***@example.invalid');assert.ok(view.held.documents>=2);
  await call('/personal-data?client='+id,{cookie:s.foreign,code:404});await call('/personal-data?client='+id,{cookie:s.client,code:403});
  const copy=await post('/personal-data/export',{client_id:id,confirm:true},s.owner),text=JSON.stringify(copy);
  assert.equal(copy.documente.length,view.held.documents);assert.deepEqual(copy.incomplet,[]);assert.ok(!/password|NOTA INTERNA|object_key|STRAINA/.test(text));
  await post('/personal-data/close-account',{client_id:id,user_id:person.id,confirm:true},s.foreign,404);
  await post('/personal-data/close-account',{client_id:id,user_id:person.id,confirm:true},s.owner);
  await call('/me',{cookie:s.client,code:401});await post('/login',{username:'client',password:PASSWORD},undefined,401);
  const left=await DB.prepare('SELECT name,email,username FROM users WHERE id=?').bind(person.id).first();assert.ok(!/Popescu|client@/.test(JSON.stringify(left)));
  await call('/documents/'+s.invoice+'/file',{cookie:s.owner});
  await post('/personal-data/close-account',{client_id:id,user_id:person.id,confirm:true},s.owner,404);
 });
});
test('CNP and IBAN are masked in free text, other numbers stay',()=>{
 assert.equal(maskSensitive('CNP 1960101410019, IBAN RO49AAAA1B31007593840000, CUI 87654321'),'CNP 1•••••••••019, IBAN RO49 •••• 0000, CUI 87654321');
});
