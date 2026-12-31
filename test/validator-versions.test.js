import test from 'node:test';import assert from 'node:assert/strict';import worker from '../src/worker.js';
import {readCatalog,outdated,VALIDATOR_CATALOG} from '../src/validator-versions.js';import {openCabinet,seedCabinet} from './support/cabinet.js';
const catalog=(d300='J12.0.1')=>'<versiuni><integrator><versiune>1.4</versiune></integrator><!-- <D999>\n<versiuneJ>J1.0.0</versiuneJ></D999> -->'+Array.from({length:25},(_,i)=>'<S'+(1001+i)+'>\r\n\t<versiuneJ>J1.0.'+i+'</versiuneJ>\n<versiuneP>P1</versiuneP></S'+(1001+i)+'>').join('')+'<D300>\n <versiuneJ>'+d300+'</versiuneJ></D300></versiuni>';
test('the catalogue is read strictly and versions are compared by number',()=>{
 const r=readCatalog(catalog());assert.equal(r.get('D300'),'J12.0.1');assert.equal(r.has('D999'),false);assert.throws(()=>readCatalog('<html>eroare</html>'));
 assert.equal(outdated('J12.0.1','J12.0.1'),false);assert.equal(outdated('12.0.1','J12.0.1'),false);assert.equal(outdated('J12.0.0','J12.0.1'),true);assert.equal(outdated('nu știu','J12.0.1'),false);assert.equal(outdated('J1.0',undefined),false);
});
test('a new version reaches the accountant; an outage or a strange page changes nothing',{timeout:90000},async()=>{
 const c=await openCabinet(),real=globalThis.fetch;let reply=()=>new Response(catalog('J13.0.0'));globalThis.fetch=async u=>String(u)===VALIDATOR_CATALOG?reply():new Response('',{status:503});
 try{
  const s=await seedCabinet(c),run=async()=>{await c.DB.prepare('UPDATE platform_jobs SET started_at=0').run();await worker.scheduled({},c.env);await worker.scheduled({},c.env)},desk=async()=>(await c.json('/declaration-desk?client='+s.clients[0].id+'&month=2026-11',{cookie:s.owner})).validators;
  assert.equal((await desk()).D300,'J12.0.1');await run();assert.equal((await desk()).D300,'J13.0.0');assert.equal((await c.DB.prepare("SELECT previous FROM anaf_validators WHERE code='D300'").first()).previous,'J12.0.1');
  for(const bad of [()=>new Response('<html></html>'),()=>{throw TypeError('offline')}]){reply=bad;await run();assert.equal((await desk()).D300,'J13.0.0')}
 }finally{globalThis.fetch=real;await c.close()}
});
