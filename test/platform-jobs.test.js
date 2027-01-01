import test from 'node:test';import assert from 'node:assert/strict';
import {openCabinet,seedCabinet} from './support/cabinet.js';import worker from '../src/worker.js';
import {pageArtifacts,watchTargets} from '../src/platform-jobs.js';
test('page fingerprint follows package names, not page text',()=>{
 const a='<p>vechi</p><a href="AplicatiiDec/D300_v12.pdf">x</a><a href=\'/x/d300.xsd\'>y</a>';
 assert.deepEqual(pageArtifacts(a),['D300_v12.pdf','d300.xsd']);assert.deepEqual(pageArtifacts(a.replace('vechi','nou')),pageArtifacts(a));
 assert.ok(watchTargets().every(t=>new URL(t.url).origin==='https://static.anaf.ro'));
});
test('daily jobs run once, record outages and stop only the form whose file changed',{timeout:90000},async()=>{
 const cab=await openCabinet(),real=globalThis.fetch;let size='100',down=false,calls=0;
 globalThis.fetch=async(raw,o)=>{const url=String(raw);calls++;if(down)throw TypeError('offline');
  if(url.endsWith('/update5/versiuni.xml'))return new Response(Array.from({length:25},(_,i)=>'<S'+(1001+i)+'><versiuneJ>J1.0.'+i+'</versiuneJ></S'+(1001+i)+'>').join(''));
  if(!url.startsWith('https://static.anaf.ro/static/10/Anaf/Declaratii_R/'))return new Response('',{status:503});
  if(o.method==='HEAD')return new Response(null,{headers:{'content-length':url.includes('D300Validator')?size:'5','last-modified':'x'}});
  return new Response('<a href="A.pdf">a</a>')};
 try{
  const s=await seedCabinet(cab),{json,post,DB}=cab,tick=()=>worker.scheduled({},cab.env),age=()=>DB.prepare('UPDATE platform_jobs SET started_at=started_at-86400').run(),status=()=>json('/form-status',{cookie:s.owner});
  await tick();await tick();await tick();const once=calls;await tick();assert.equal(calls,once,'a second run the same day makes no request');
  let jobs=(await json('/platform/jobs',{cookie:s.owner})).jobs;assert.deepEqual(jobs.map(j=>[j.name,j.outcome]),[['eu-calls','failed'],['forms','ok'],['news','failed']]);
  assert.deepEqual((await status()).changed,[]);
  await age();size='101';await tick();await tick();await tick();
  const changed=(await status()).changed;assert.deepEqual([...new Set(changed.map(x=>x.code))],['D300']);assert.equal('observed' in changed[0],false);
  await age();down=true;await tick();await tick();await tick();assert.equal((await status()).changed.length,changed.length,'an outage neither clears nor adds a change');
  assert.equal((await json('/platform/jobs',{cookie:s.owner})).jobs.find(j=>j.name==='forms').outcome,'failed');
  const [x]=(await json('/platform/jobs',{cookie:s.owner})).changed;
  await post('/platform/form-reviewed',{url:x.url,observed:'100|x',confirm:true},s.owner,409);await post('/platform/form-reviewed',{url:x.url,observed:x.observed,confirm:true},s.foreign,403);
  await post('/platform/form-reviewed',{url:x.url,observed:x.observed,confirm:true},s.owner);assert.deepEqual((await status()).changed,[]);
  await post('/platform/jobs',{name:'forms',enabled:false,confirm:true},s.owner);await post('/platform/jobs',{name:'news',enabled:false,confirm:true},s.owner);await post('/platform/jobs',{name:'eu-calls',enabled:false,confirm:true},s.owner);
  await age();down=false;const stopped=calls;await tick();assert.equal(calls,stopped);assert.equal((await status()).enabled,false);
  await cab.call('/form-status',{cookie:s.client,code:403});
 }finally{globalThis.fetch=real;await cab.close()}
});
