import test from 'node:test';
import assert from 'node:assert/strict';
import {openCabinet,seedCabinet} from './support/cabinet.js';
import {ANAF_TOKEN,ANAF_HELLO,ANAF_BASE} from '../src/integrations.js';

test('certificate holder authorizes ANAF from another computer without a Harvest account',{timeout:90000},async()=>{
 const cab=await openCabinet({origin:'https://harvest.example.invalid'}),real=globalThis.fetch;
 let mode='ok',calls=0,agents=new Set();
 globalThis.fetch=async(raw,o)=>{
  const url=String(raw).split('?')[0];
  if(url===ANAF_TOKEN){calls++;agents.add(o.headers['User-Agent']);
   if(mode==='refused')return Response.json({error:'invalid_client',error_description:'PRIVATE_DETAIL'},{status:401});
   return Response.json({access_token:'synthetic-access',refresh_token:'synthetic-refresh'})}
  if(url===ANAF_HELLO){agents.add(o.headers['User-Agent']);return new Response('changed demo page',{status:503})}
  if(url===ANAF_BASE+'listaMesajeFactura')return Response.json({eroare:'Nu exista mesaje in intervalul selectat'});
  return real(raw,o);
 };
 try{
  const s=await seedCabinet(cab),{post,json,request}=cab,location=r=>r.headers.get('Location').split('#')[1];
  await post('/anaf/link',{confirm:true},s.owner,400);
  await post('/anaf/config',{client_id:'synthetic-app-id',client_secret:'synthetic-app-secret'},s.owner);
  const issue=async()=>(await post('/anaf/link',{confirm:true},s.owner,201)).link.split('=')[1];
  const token=await issue();
  assert.equal((await post('/anaf/link/open',{token})).workspace,'Cabinet Sintetic');
  await post('/anaf/link/start',{token},undefined,400);
  const start=async t=>{const r=await request('/anaf/link/start',{method:'POST',body:{token:t,confirm:true}});assert.equal(r.status,200);
   assert.match(r.headers.get('set-cookie'),/HttpOnly; SameSite=Lax; Max-Age=1800; Secure/);
   return {state:new URL((await r.json()).url).searchParams.get('state'),cookie:r.headers.get('set-cookie').split(';')[0]}};
  const back=(state,cookie,q='&code=synthetic')=>request('/anaf/callback?state='+state+q,{cookie});
  // Another browser cannot finish the attempt, and no code is exchanged.
  let a=await start(token);
  assert.equal(location(await back(a.state,undefined)),'anaf-rezultat=eroare');assert.equal(calls,0);
  assert.equal((await json('/anaf/status',{cookie:s.owner})).link.reason,'state_session');
  // A refusal leaves a safe reason and the same link can be retried.
  mode='refused';a=await start(token);assert.equal(location(await back(a.state,a.cookie)),'anaf-rezultat=eroare');
  const failed=(await json('/anaf/status',{cookie:s.owner})).link;
  assert.equal(failed.reason,'token_http');assert.equal(failed.provider_error,'invalid_client');assert.equal(failed.http_status,401);
  assert.doesNotMatch(JSON.stringify(failed),/PRIVATE|hash/);
  mode='ok';a=await start(token);assert.equal(location(await back(a.state,a.cookie)),'anaf-rezultat=ok');
  assert.equal((await json('/anaf/status',{cookie:s.owner})).connected,true);
  assert.equal(location(await back(a.state,a.cookie)),'anaf-rezultat=sesiune','a spent state is not replayable');
  await post('/anaf/link/open',{token},undefined,404);
  const checked=await post('/anaf/check',{client_id:s.clients[0].id},s.owner);
  assert.equal(checked.state,'verified','the demo endpoint does not decide e-Factura access');
  assert.deepEqual([...agents],['HarvestConta/1.0']);
  // The link holder obtains no Harvest session or data.
  assert.equal((await request('/clients',{cookie:a.cookie})).status,401);
  // Replacing the profile or revoking the link stops an outstanding attempt.
  const second=await issue();a=await start(second);const before=calls;
  await post('/anaf/config',{client_id:'synthetic-other-id',client_secret:'synthetic-other-secret'},s.owner);
  assert.equal(location(await back(a.state,a.cookie)),'anaf-rezultat=sesiune');assert.equal(calls,before);
  const third=await issue();await post('/anaf/link/revoke',{confirm:true},s.owner);await post('/anaf/link/open',{token:third},undefined,404);
  await post('/anaf/link',{confirm:true},s.client,403);await post('/anaf/link',{confirm:true},s.foreign,403);
  const dump=JSON.stringify((await cab.DB.prepare('SELECT * FROM anaf_authorization_links').all()).results);
  assert(!dump.includes(token)&&!dump.includes(a.state));
 }finally{globalThis.fetch=real;await cab.close()}
});
