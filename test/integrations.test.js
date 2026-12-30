import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {ANAF_AUTH,ANAF_TOKEN,ANAF_HELLO,ANAF_BASE,SAGA_BALANCE,callbackUrl,authorizeUrl,readAnafMessages,checkSagaRead} from '../src/integrations.js';
import {ANAF_REGISTRY} from '../src/anaf-registry.js';
import {storedInvoice} from './fixture-ubl.js';
import worker from '../src/worker.js';
const migration=name=>readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8');
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{const results=[];for(const statement of statements)results.push({meta:await statement.run()});db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};}
test('official endpoints, empty list distinct from denial, read-only SAGA',async()=>{
 assert.throws(()=>callbackUrl('http://public.invalid'));
 const auth=new URL(authorizeUrl({clientId:'demo-app-id',redirectUri:'https://example.invalid/api/anaf/callback'},'state'));
 assert.equal(auth.origin+auth.pathname,ANAF_AUTH);assert.equal(auth.searchParams.get('token_content_type'),'jwt');assert.equal(auth.searchParams.get('state'),'state');assert.equal(auth.searchParams.has('client_secret'),false);
 assert.deepEqual(await readAnafMessages(Response.json({eroare:'Nu exista mesaje in intervalul selectat',titlu:'Lista Mesaje'})),[]);
 await assert.rejects(readAnafMessages(Response.json({eroare:'Nu aveti drept in SPV pentru CIF=12345678'})));
 await assert.rejects(readAnafMessages(new Response('<html>maintenance</html>')));
 const checked=await checkSagaRead({key:'synthetic-old-key',company:'12345678',account:'5311',date:'01.12.2026',side:'D',fetcher:async(url,opts)=>{
  assert.equal(new URL(url).origin+new URL(url).pathname,SAGA_BALANCE);assert.equal(opts.method,'GET');assert.equal(opts.headers['X-Saga-Cod-Fiscal'],'12345678');assert.equal(opts.redirect,'error');assert.equal(new URL(url).searchParams.get('cont'),'5311');
  return Response.json({success:true,data:'123.45'},{headers:{'X-Saga-Refresh-Token':'synthetic-new-key'}});
 }});
 assert.deepEqual(checked,{verified:true,httpStatus:200,token:'synthetic-new-key',reauthorize:false});
});
test('accountant connection wizard: encrypted credentials, OAuth state, per-client checks and rotation',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(migration(n));
 const env={DB:adapter(db),TOKEN_ENCRYPTION_KEY:'synthetic-encryption-key-0000000000000000'},origin='https://example.invalid';
 const users=[['owner','w',null,'accountant','a'],['client','w','c1','client','b'],['other','other',null,'accountant','c']];
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run('c1','w','Demo','12345678');
 db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run('c2','other','Other','87654321');
 for(const [id,w,clientId,role,char] of users){db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash) VALUES(?,?,?,?,?,?,?)').run(id,w,clientId,id+'@example.invalid',id,role,'not-used');const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600)}
 const call=async(path,who='a',method='GET',body,expected=200)=>{const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,Cookie:'harvest_session='+who.repeat(64),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env);assert.equal(r.status,expected,path+' '+(r.status!==expected?await r.text():''));return expected===303?r:await r.json()};
 const files=new Map(),xml=readFileSync(new URL('sample-invoice.xml',import.meta.url));
 env.FILES={put:async(k,b)=>files.set(k,b),delete:async k=>files.delete(k),get:async k=>files.has(k)?new Response(files.get(k)):null};
 let messages=[],denied=false,tokenCount=0,sagaAttempts=0,requests=[];
 const realFetch=globalThis.fetch;
 globalThis.fetch=async(raw,opts)=>{const url=new URL(raw),endpoint=url.origin+url.pathname;requests.push(endpoint);
  assert.equal(opts.redirect,'error');
  if(endpoint===ANAF_TOKEN){assert.equal(opts.method,'POST');assert.equal(opts.headers.Authorization,'Basic '+btoa('synthetic-client-id:synthetic-client-secret'));tokenCount++;assert.equal(opts.body.get('grant_type'),tokenCount===1?'authorization_code':'refresh_token');if(tokenCount===1)assert.equal(opts.body.get('redirect_uri'),origin+'/api/anaf/callback');return Response.json({access_token:'synthetic-access-'+tokenCount,refresh_token:'synthetic-refresh-'+tokenCount})}
  if(endpoint===ANAF_HELLO){if(opts.headers.Authorization==='Bearer synthetic-access-1')return new Response('',{status:401});assert.equal(opts.headers.Authorization,'Bearer synthetic-access-2');return new Response('Hello, Harvest\nheaders=Authorization: Bearer DO-NOT-RETURN')}
  if(endpoint===ANAF_BASE+'descarcare')return new Response(storedInvoice(xml));
  if(endpoint===ANAF_BASE+'listaMesajeFactura'){assert.equal(opts.method,'GET');assert.equal(url.searchParams.get('cif'),'12345678');assert.equal(url.searchParams.get('zile'),'1');if(!denied&&messages.length)return Response.json({mesaje:messages});return Response.json(denied?{eroare:'Nu aveti drept in SPV pentru CIF=12345678'}:{eroare:'Nu exista mesaje in intervalul selectat'})}
  if(endpoint===ANAF_REGISTRY){assert.equal(opts.method,'POST');return Response.json({found:[{date_generale:{cui:12345678,denumire:'DEMO',adresa:'TEST'}}],notFound:[]})}
  if(endpoint===SAGA_BALANCE){assert.equal(opts.method,'GET');assert.equal(opts.headers.Authorization,'Bearer '+(sagaAttempts++===0?'synthetic-saga-first':'synthetic-saga-rotated'));return Response.json({success:true,data:'987654.32'},{headers:{'X-Saga-Refresh-Token':'synthetic-saga-rotated'}})}
  throw Error('Unapproved upstream call');
 };
 try{
  assert.equal((await call('/anaf/status')).configured,false);
  await call('/anaf/config','b','POST',{client_id:'synthetic-client-id',client_secret:'synthetic-client-secret'},403);
  await call('/anaf/config','a','POST',{client_id:'synthetic-client-id',client_secret:'synthetic-client-secret'});
  const stored=db.prepare('SELECT encrypted FROM anaf_apps').get().encrypted;assert.doesNotMatch(stored,/synthetic-client-secret/);
  const status=await call('/anaf/status');assert.equal(status.configured,true);assert.equal(status.connected,false);assert.equal(status.callback,origin+'/api/anaf/callback');assert.doesNotMatch(JSON.stringify(status),/synthetic-client/);assert.equal((await call('/anaf/status','c')).configured,false);
  const connect=await call('/anaf/connect','a','POST',{}),state=new URL(connect.url).searchParams.get('state');assert.ok(state);
  const callback=await call('/anaf/callback?state='+state+'&code=test-code','a','GET',null,303);assert.equal(callback.headers.get('Location'),origin+'/#connections');
  assert.equal((await call('/anaf/callback?state='+state+'&code=test-code','a','GET',null,303)).headers.get('Location'),origin+'/#connections-error');assert.equal(tokenCount,1);
  assert.equal((await call('/anaf/status')).connected,true);
  const a=await call('/anaf/check','a','POST',{client_id:'c1'});assert.equal(a.state,'verified');assert.equal(tokenCount,2);assert.doesNotMatch(JSON.stringify(a),/DO-NOT-RETURN|synthetic-access/);
  const report=await call('/anaf/sync','a','POST',{client_id:'c1',days:1});
  assert.equal(report.complete,true);assert.equal(report.cui,'12345678');assert.equal(report.days,1);
  assert.deepEqual((await call('/anaf/sync-report?client_id=c1&days=1')).report,report);
  messages=[{tip:'FACTURA TRIMISA',id:'41',id_solicitare:'55'}];
  const imported=await call('/anaf/sync','a','POST',{client_id:'c1',days:1});
  assert.equal(imported.breakdown.sent.imported,1);
  const source=db.prepare('SELECT * FROM anaf_invoice_origins').get();
  assert.equal(source.upload_id,'55');assert.equal(source.direction,'sent');
  const path='/invoice-origins/'+source.document_id;
  await call(path,'b','GET',null,403);await call(path,'c','GET',null,404);
  assert.equal((await call(path)).origin.download_id,'41');
  const download=await worker.fetch(new Request(origin+'/api'+path+'/xml',{headers:{Cookie:'harvest_session='+'a'.repeat(64)}}),env);
  assert.equal(download.status,200);assert.deepEqual(Buffer.from(await download.arrayBuffer()),xml);
  assert.equal((await call('/anaf/sync','a','POST',{client_id:'c1',days:1})).skipped,1);
  denied=true;await call('/anaf/sync','a','POST',{client_id:'c1',days:1},502);
  assert.equal((await call('/integrations/status')).checks.find(x=>x.provider==='anaf').state,'failed');
  assert.equal((await call('/anaf/check','a','POST',{client_id:'c1'})).state,'failed');denied=false;
  await call('/anaf/check','a','POST',{client_id:'c2'},404);
  assert.equal((await call('/registry/check','a','POST',{client_id:'c1'})).state,'verified');
  const observations=(await call('/registry/history?client=c1')).items;assert.equal(observations.length,1);assert.equal(observations[0].outcome,'found');assert.ok(observations[0].operation_date);assert.ok(observations[0].checked_at);await call('/registry/history?client=c2','a','GET',null,404);
  await call('/saga/connect','a','POST',{key:'synthetic-saga-first'});
  for(let i=0;i<2;i++){const s=await call('/saga/check','a','POST',{client_id:'c1',account:'5311',date:'2026-12-01',side:'D'});assert.equal(s.state,'verified');assert.doesNotMatch(JSON.stringify(s),/987654|synthetic-saga/)}
  const checks=await call('/integrations/status');assert.equal(checks.checks.length,3);assert.equal((await call('/integrations/status','c')).checks.length,0);
  await call('/integrations/status','b','GET',null,403);
  await call('/anaf/config','a','POST',{client_id:'synthetic-new-client',client_secret:'synthetic-new-secret'});assert.equal((await call('/anaf/status')).connected,false);assert.equal((await call('/integrations/status')).checks.some(x=>x.provider==='anaf'),false);
  await call('/saga/disconnect','a','POST',{});assert.equal((await call('/saga/status')).connected,false);
  assert.equal(requests.some(x=>x.endsWith('/Import')),false);
 }finally{globalThis.fetch=realFetch;db.close()}
});
test('ANAF diagnostic outcomes are safe, scoped, one-time and never expose upstream raw error data',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(migration(n));
 const env={DB:adapter(db),TOKEN_ENCRYPTION_KEY:'synthetic-encryption-key-0000000000000000'},origin='https://example.invalid';
 for(const [id,w,chars] of [['owner','w',['a','d']],['other','other',['c']]]){db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);db.prepare('INSERT INTO users(id,workspace_id,email,name,role,password_hash) VALUES(?,?,?,?,?,?)').run(id,w,id+'@example.invalid',id,'accountant','unused');for(const ch of chars){const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ch.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600)}}
 const call=async(path,who='a',method='GET',body,expected=200)=>{const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,Cookie:'harvest_session='+who.repeat(64),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env);assert.equal(r.status,expected,path+' '+(r.status!==expected?await r.text():''));return expected===303?r:await r.json()};
 const start=async()=>new URL((await call('/anaf/connect','a','POST',{})).url).searchParams.get('state'),status=async()=> (await call('/anaf/status')).lastAuthorizationAttempt,callback=async(q,who='a')=>call('/anaf/callback?'+q,who,'GET',null,303);
 const original=globalThis.fetch;let count=0,mode='401';globalThis.fetch=async (u,o)=>{assert.equal(u,ANAF_TOKEN);count++;if(mode==='401')return Response.json({error:'invalid_client',error_description:'DO_NOT_LEAK_PRIVATE_TOKEN'}, {status:401});if(mode==='network')throw Error('DO_NOT_LEAK_PRIVATE_NETWORK');if(mode==='invalid')return new Response('<html>PRIVATE</html>',{status:200});return Response.json({access_token:'synthetic-access',refresh_token:'synthetic-refresh'})};
 try{
  await call('/anaf/config','a','POST',{client_id:'synthetic-app-id',client_secret:'synthetic-app-secret'});
  let s=await start();assert.equal((await status()).stage,'started');
  await callback('error=access_denied');assert.equal((await status()).reason,'state_missing');assert.equal((await status()).provider_error,'access_denied');assert.equal(count,0);
  await callback('state='+s+'&error=access_denied&error_description=DO_NOT_LEAK');assert.equal((await status()).reason,'callback_error');assert.equal((await status()).stage,'failed');assert.equal(count,0);
  s=await start();await callback('state='+s+'&code=x','d');assert.equal(count,0);assert.equal((await status()).stage,'started');
  await callback('state='+s+'&code=x');assert.equal(count,1);const failure=await status();assert.equal(failure.stage,'failed');assert.equal(failure.reason,'token_http');assert.equal(failure.provider_error,'invalid_client');assert.equal(failure.http_status,401);assert.doesNotMatch(JSON.stringify(failure),/DO_NOT_LEAK|synthetic-app/);assert.equal((await call('/anaf/status','c')).lastAuthorizationAttempt,null);
  await callback('state='+s+'&code=x');assert.equal(count,1);assert.equal((await status()).reason,'token_http');
  s=await start();mode='network';await callback('state='+s+'&code=x');assert.equal((await status()).reason,'token_network');assert.equal((await status()).http_status,null);
  s=await start();mode='invalid';await callback('state='+s+'&code=x');assert.equal((await status()).reason,'token_response');
  s=await start();mode='ok';await callback('state='+s+'&code=x');assert.equal((await status()).stage,'authorized');assert.equal((await call('/anaf/status')).connected,true);
  await call('/anaf/config','a','POST',{client_id:'synthetic-new-id',client_secret:'synthetic-new-secret'});assert.equal((await status()),null);
 }finally{globalThis.fetch=original;db.close()}
});
