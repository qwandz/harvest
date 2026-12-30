import test from 'node:test';import assert from 'node:assert/strict';
import {openCabinet,seedCabinet} from './support/cabinet.js';
import worker from '../src/worker.js';import {ANAF_TOKEN,ANAF_HELLO,ANAF_BASE} from '../src/integrations.js';
import {firmState} from '../src/anaf-auto-ui.js';
test('nightly import reads only verified firms, survives an outage and stops on refusal or expiry',{timeout:90000},async()=>{
 const cab=await openCabinet({origin:'https://harvest.example.invalid'}),real=globalThis.fetch;let mode='ok',lists=[];
 globalThis.fetch=async(raw,o)=>{const url=new URL(String(raw)),at=url.origin+url.pathname;
  if(at===ANAF_TOKEN)return mode==='expired'?Response.json({error:'invalid_grant'},{status:400}):Response.json({access_token:'synthetic-access',refresh_token:'synthetic-refresh'});
  if(at===ANAF_HELLO)return new Response('ok');
  if(at===ANAF_BASE+'listaMesajeFactura'){lists.push(url.searchParams.get('cif'));
   if(mode==='expired')return new Response('',{status:401});if(mode==='down')return new Response('',{status:503});if(mode==='refused')return new Response('',{status:403});
   return Response.json({eroare:'Nu exista mesaje in intervalul selectat'})}
  return real(raw,o)};
 try{
  const s=await seedCabinet(cab,{firms:3}),{post,json,request,DB}=cab,[a,b]=s.clients,tick=()=>worker.scheduled({},cab.env),state=async()=>json('/anaf/auto',{cookie:s.owner});
  // Shared public-source jobs have their own test and would take the first ticks.
  await DB.prepare('UPDATE platform_jobs SET enabled=0').run();
  const later=h=>DB.prepare('UPDATE anaf_auto_runs SET started_at=started_at-?').bind(h*3600).run();
  const on={enabled:true,frequency:'daily',budget:200,confirm:true};
  await post('/anaf/auto',on,s.owner,409);await post('/anaf/auto',on,s.client,403);
  await post('/anaf/config',{client_id:'synthetic-app-id',client_secret:'synthetic-app-secret'},s.owner);
  const token=(await post('/anaf/link',{confirm:true},s.owner,201)).link.split('=')[1],r=await request('/anaf/link/start',{method:'POST',body:{token,confirm:true}});
  await request('/anaf/callback?code=synthetic&state='+new URL((await r.json()).url).searchParams.get('state'),{cookie:r.headers.get('set-cookie').split(';')[0]});
  for(const c of [a,b])assert.equal((await post('/anaf/check',{client_id:c.id},s.owner)).state,'verified');
  lists=[];await tick();assert.deepEqual(lists,[],'off by default');
  await post('/anaf/auto',{...on,confirm:false},s.owner,400);await post('/anaf/auto',{...on,budget:5000},s.owner,400);await post('/anaf/auto',on,s.owner);
  await tick();assert.deepEqual([...lists].sort(),[a.cui,b.cui].sort(),'the untested firm is not read');
  await tick();assert.equal(lists.length,2,'one completed run per night');
  let v=await state();assert.equal(v.used,2);assert.equal(v.firms.find(f=>f.id===a.id).auto.outcome,'complete');assert.equal(firmState(v.firms.find(f=>f.id===a.id)).text,'La zi');
  // An outage is retried the next night and access is confirmed again.
  await later(24);mode='down';await tick();mode='ok';await later(24);lists=[];await tick();assert.equal(lists.length,2);
  assert.equal((await state()).firms.find(f=>f.id===a.id).access,'verified');
  // A refused mandate is not repeated.
  await later(24);mode='refused';await tick();mode='ok';await later(24);lists=[];await tick();assert.deepEqual(lists,[]);
  assert.equal((await state()).settings.state,'ready');
  // An expired authorization stops the whole cabinet and raises the alert.
  for(const c of [a,b])await post('/anaf/check',{client_id:c.id},s.owner);
  mode='expired';await tick();v=await state();assert.equal(v.settings.state,'reauthorize');assert.equal((await json('/anaf/auto?mode=alert',{cookie:s.owner})).reauthorize,true);
  mode='ok';await later(24);lists=[];await tick();assert.deepEqual(lists,[]);
  await post('/anaf/auto',{...on,enabled:false},s.owner);assert.equal((await json('/anaf/auto?mode=alert',{cookie:s.owner})).reauthorize,false);
  assert.equal((await DB.prepare('SELECT count(*) n FROM runtime_errors').first()).n,0);
 }finally{globalThis.fetch=real;await cab.close()}
});
