import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import {CLIENT_TEMPLATE,parseClientCSV,inspectClientRows,normalizeClientCui} from '../src/client-import.js';import worker from '../src/worker.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{for(const s of statements)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('Romanian CSV preview, accents, quoted separator, alternate delimiter, ignored columns, duplicate and format errors',()=>{
 const sample=parseClientCSV(CLIENT_TEMPLATE);assert.equal(sample.rows.length,2);assert(sample.rows.every(r=>!r.errors.length));
 const r=parseClientCSV('\uFEFFDenumire firmă;CIF;E-mail;Note\r\n"Taximetrie; Demo";RO 00123456;DEMO@example.invalid;ignored\r\nAl doilea;123456;not-an-email;ignored\r\nInvalid;abc;;ignored',[],false);
 assert.equal(r.ignored,1);assert.equal(r.rows[0].name,'Taximetrie; Demo');assert.equal(r.rows[0].cui,'123456');assert.equal(r.rows[0].email,'demo@example.invalid');assert(r.rows[0].errors.some(e=>e.includes('duplicat')));assert(r.rows[1].errors.some(e=>e.includes('Email')));assert(r.rows[2].errors.some(e=>e.includes('CUI invalid')));
 const comma=parseClientCSV('Nume,CUI\nTaxi Demo,12345',[{cui:'00012345'}]);assert(comma.rows[0].errors.some(e=>e.includes('existent')));
 const pilot=parseClientCSV('Denumire\tCUI\tEmail\nDemo\t12345\tprivate@example.invalid',[],true);assert.equal(pilot.rows[0].email,'');assert.deepEqual(pilot.rows[0].errors,[]);
 assert.throws(()=>parseClientCSV('Denumire;Denumire;CUI\nX;Y;12345'),/Antet/);assert.throws(()=>parseClientCSV('Nume;CUI\n"unterminated;12345'),/CSV/);assert.throws(()=>parseClientCSV('X'.repeat(128001)),/128 KB/);
 assert.throws(()=>parseClientCSV('Denumire;CUI\n'+Array.from({length:51},(_,i)=>'Demo '+i+';'+(10000+i)).join('\n')),/50/);
 assert.equal(normalizeClientCui(' RO 001234 '),'1234');assert.equal(normalizeClientCui('ABC1234'),null);assert.equal(normalizeClientCui('0000'),null);
 assert(inspectClientRows([{name:'X\nY',cui:'12345'}])[0].errors.length);
});
test('atomic CSV bulk import revalidates quota, normalized duplicates, roles and tenant isolation',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:adapter(db),BOOTSTRAP_SECRET:'synthetic-bootstrap-import-12345678'},origin='https://example.invalid',password='synthetic-import-password-42';
 const call=async(path,method='GET',data,session='',status=200,orig=origin)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:orig,'CF-Connecting-IP':'192.0.2.22',Cookie:session,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
 };
 const owner=await call('/setup','POST',{workspace:'Synthetic cabinet',name:'Test Owner',username:'testowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
 const pilot=await call('/register','POST',{username:'trial-test',workspace:'Test pilot',name:'Test Pilot',password,password_confirmation:password,pilot_ack:true});
 const ownerMe=(await call('/me','GET',null,owner.cookie)).user,pilotMe=(await call('/me','GET',null,pilot.cookie)).user;
 const count=w=>db.prepare('SELECT count(*) n FROM clients WHERE workspace_id=?').get(w).n;
 const bulk=(rows,session,status=201,confirm=true)=>call('/clients/import','POST',{rows,confirm},session,status);
 const interest=await call('/plan-interest','POST',{requested_plan:'pro',confirm:true},pilot.cookie);
 assert.equal(interest.billing_active,false);
 assert.equal(interest.active_plan,'free');
 assert.equal(interest.requested_plan,'pro');
 await call('/plan-interest','POST',{requested_plan:'pro',confirm:true},owner.cookie,409);
 await bulk([{name:'Bad form',cui:'123456',legal_form:'__proto__'}],owner.cookie,400);
 const base=[{name:'Taxi Demo Unu',legal_form:'pfa',cui:'RO 00123456',email:'test@example.invalid'},{name:'Taxi Demo Doi',cui:'234567'}];
 await bulk(base,owner.cookie,400,false);assert.equal(count(ownerMe.workspace_id),0);
 await call('/clients/import','POST',{rows:base,confirm:true},owner.cookie,403,'https://wrong.invalid');
 await bulk([{name:'Invalid',cui:'ABCDE'}],owner.cookie,400);await bulk([{name:'Invalid',cui:'345678',email:'not-email'}],owner.cookie,400);
 await bulk([{name:'Extra',cui:'345678',workspace_id:pilotMe.workspace_id}],owner.cookie,400);
 await bulk([{name:'Dup',cui:'RO00123456'},{name:'Dup 2',cui:'123456'}],owner.cookie,400);
 await bulk(Array.from({length:51},(_,i)=>({name:'Demo '+i,cui:String(50000+i)})),owner.cookie,400);
 assert.equal(count(ownerMe.workspace_id),0);
 assert.equal((await bulk(base,owner.cookie)).imported,2);assert.equal(count(ownerMe.workspace_id),2);
 const c1=db.prepare('SELECT id,cui,email FROM clients WHERE workspace_id=? AND cui=?').get(ownerMe.workspace_id,'123456');assert.equal(c1.email,'test@example.invalid');
 const profile=()=>db.prepare('SELECT legal_form,source FROM client_profiles WHERE workspace_id=? AND client_id=?').get(ownerMe.workspace_id,c1.id);
 assert.equal(profile().legal_form,'pfa');assert.equal(profile().source,'import');
 await bulk([{...base[0],legal_form:'srl'}],owner.cookie,409);
 assert.equal(profile().legal_form,'pfa');
 const c2=db.prepare('SELECT email FROM clients WHERE workspace_id=? AND cui=?').get(ownerMe.workspace_id,'234567');assert.equal(c2.email,'');
 // Existing padded CUI and mixed new rows: all rejected, never partial.
 await call('/clients','POST',{cui:'00034567',name:'Legacy padded'},owner.cookie,201);
 await bulk([{name:'New',cui:'45678'},{name:'Conflict',cui:'34567'}],owner.cookie,409);assert.equal(count(ownerMe.workspace_id),3);
 await bulk([{name:'New',cui:'45678'},{name:'Conflict',cui:'234567'}],owner.cookie,409);assert.equal(count(ownerMe.workspace_id),3);
 // Same CUI in a different cabinet is allowed; pilot email is always omitted.
 await bulk(base,pilot.cookie);assert.equal(count(pilotMe.workspace_id),2);
 assert.equal(db.prepare('SELECT email FROM clients WHERE workspace_id=? AND cui=?').get(pilotMe.workspace_id,'123456').email,'');
 const nine=Array.from({length:9},(_,i)=>({name:'Demo '+i,cui:String(60000+i)}));await bulk(nine,pilot.cookie,429);assert.equal(count(pilotMe.workspace_id),2);
 await bulk(nine.slice(0,8),pilot.cookie);assert.equal(count(pilotMe.workspace_id),10);
 await bulk([{name:'Over cap',cui:'78901'}],pilot.cookie,429);assert.equal(count(pilotMe.workspace_id),10);
 const i=await call('/invite','POST',{client_id:c1.id,email:'synthetic-client@example.invalid'},owner.cookie);const client=await call('/invite/redeem','POST',{code:new URL(i.link).hash.split('=')[1],username:'syntheticclient',name:'Test client',password});
 await bulk([{name:'Denied',cui:'45678'}],client.cookie,403);
 const si=await call('/team/invite','POST',{email:'staff@example.invalid',client_ids:[c1.id],confirm:true},owner.cookie,201);const staff=await call('/team/redeem','POST',{code:new URL(si.link).hash.split('=')[1],username:'syntheticstaff',name:'Test staff',password,password_confirmation:password});
 await bulk([{name:'Denied',cui:'45678'}],staff.cookie,403);
 await bulk([{name:'Denied',cui:'45678'}],'',401);
 assert.equal(count(ownerMe.workspace_id),3);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='client.created' AND detail='bulk_import'").get().n,12);
 db.close();
});

test('Harvest AI learns only explicitly confirmed successful batches, cabinet isolated and bounded',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:adapter(db),BOOTSTRAP_SECRET:'synthetic-bootstrap-ai-123456789'},origin='https://example.invalid',password='synthetic-ai-password-42';
 const call=async(path,method='GET',data,session='',status=200)=>{const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.54',Cookie:session,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 try{
  const owner=await call('/setup','POST',{workspace:'Synthetic AI',name:'Test Owner',username:'aiowner',email:'aiowner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
  const peer=await call('/register','POST',{username:'aipeer',workspace:'Test Peer',name:'Test Peer',password,password_confirmation:password,pilot_ack:true});
  const ownerMe=(await call('/me','GET',null,owner.cookie)).user;
  const hints=[{fingerprint:'a'.repeat(64),field:'name'},{fingerprint:'b'.repeat(64),field:'cui'}];
  let rows=[{name:'Synthetic',cui:'12345678'}];const inp={rows,confirm:true,learn:hints};
  await call('/clients/import','POST',inp,owner.cookie,400);
  await call('/clients/import','POST',{...inp,confirm_learning:true,learn:[{fingerprint:'raw header',field:'name'}]},owner.cookie,400);
  assert.equal((await call('/clients/import-hints','GET',null,owner.cookie)).hints.length,0);
  const saved=await call('/clients/import','POST',{...inp,confirm_learning:true},owner.cookie,201);assert.equal(saved.imported,1);assert.equal(saved.learned_total,2);
  const result=await call('/clients/import-hints','GET',null,owner.cookie);assert.equal(result.hints.length,2);assert.equal(result.hints[0].confirmations,1);
  assert.equal((await call('/clients/import-hints','GET',null,peer.cookie)).hints.length,0);
  await call('/clients/import','POST',{...inp,confirm_learning:true,learn:[{fingerprint:'c'.repeat(64),field:'name'}]},owner.cookie,409);
  assert.equal((await call('/clients/import-hints','GET',null,owner.cookie)).hints.length,2);
  await call('/clients/import','POST',{rows:[{name:'Second',cui:'23456789'}],confirm:true,confirm_learning:true,learn:hints},owner.cookie,201);
  assert.equal((await call('/clients/import-hints','GET',null,owner.cookie)).hints[0].confirmations,2);
  for(let i=0;i<118;i++)db.prepare('INSERT INTO harvest_ai_hints(workspace_id,fingerprint,field) VALUES(?,?,?)').run(ownerMe.workspace_id,i.toString(16).padStart(64,'0'),'name');
  assert.equal((await call('/clients/import-hints','GET',null,owner.cookie)).hints.length,120);
  const capped=await call('/clients/import','POST',{rows:[{name:'Third',cui:'34567890'}],confirm:true,confirm_learning:true,learn:[{fingerprint:'d'.repeat(64),field:'name'}]},owner.cookie,201);
  assert.equal(capped.imported,1);assert.equal(capped.learned_total,120);
  const clientId=db.prepare('SELECT id FROM clients WHERE workspace_id=? LIMIT 1').get(ownerMe.workspace_id).id;
  const i=await call('/invite','POST',{client_id:clientId,email:'aiclient@example.invalid'},owner.cookie);
  const client=await call('/invite/redeem','POST',{code:new URL(i.link).hash.split('=')[1],username:'aiclient',name:'Synthetic client',password});
  await call('/clients/import-hints','GET',null,client.cookie,403);
  await call('/clients/import-hints','GET',null,'',401);
  // Reset requires owner confirmation and never affects a different cabinet or client records.
  await call('/clients/import','POST',{rows:[{name:'Peer synthetic',cui:'45678901'}],confirm:true,confirm_learning:true,learn:hints},peer.cookie,201);
  const before=db.prepare('SELECT count(*) n FROM clients WHERE workspace_id=?').get(ownerMe.workspace_id).n;
  await call('/clients/import-hints/reset','POST',{confirm:false},owner.cookie,400);
  await call('/clients/import-hints/reset','POST',{confirm:true,workspace_id:'other'},owner.cookie,400);
  await call('/clients/import-hints/reset','POST',{confirm:true},client.cookie,403);
  await call('/clients/import-hints/reset','POST',{confirm:true},'',401);
  assert.equal((await call('/clients/import-hints','GET',null,owner.cookie)).hints.length,120);
  assert.equal((await call('/clients/import-hints/reset','POST',{confirm:true},owner.cookie)).learned_total,0);
  assert.equal((await call('/clients/import-hints','GET',null,peer.cookie)).hints.length,2);
  assert.equal(db.prepare('SELECT count(*) n FROM clients WHERE workspace_id=?').get(ownerMe.workspace_id).n,before);
  assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE workspace_id=? AND action='harvest_ai.hints_reset'").get(ownerMe.workspace_id).n,1);
  await call('/clients/import-hints/reset','POST',{confirm:true},owner.cookie);
  assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE workspace_id=? AND action='harvest_ai.hints_reset'").get(ownerMe.workspace_id).n,1);
  await call('/clients/import','POST',{rows:[{name:'New learning',cui:'98765432'}],confirm:true,confirm_learning:true,learn:hints},owner.cookie,201);
  assert.equal((await call('/clients/import-hints','GET',null,owner.cookie)).hints.length,2);

 }finally{db.close()}
});

test('CSV displays original identifiers and imports only explicit legal forms',()=>{
 const data=parseClientCSV('Denumire;CUI;Forma juridică\nȘofer;RO001203;Întreprindere individuală\nTest PFA;10003;\nABC;10004;altceva');
 assert.equal(data.rows[0].originalCui,'RO001203');
 assert.equal(data.rows[0].cui,'1203');
 assert.equal(data.rows[0].legal_form,'ii');
 assert.equal(data.rows[1].legal_form,undefined);
 assert.match(data.rows[2].errors.join(' '),/juridică/);
});
