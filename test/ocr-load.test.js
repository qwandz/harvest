import test from 'node:test';
import assert from 'node:assert/strict';
import {freshAddress,loadOcrPart,ocrFailure,OcrLoadError} from '../src/ocr-load.js';
import {startOcrPrequeue} from '../src/ocr-prequeue.js';
const now=()=>Promise.resolve();
test('the reader is asked for twice, then explained in Romanian instead of the browser message',async()=>{
 let n=0;assert.equal(await loadOcrPart(async()=>{if(!n++)throw TypeError('Importing a module script failed.');return 'ok'},now),'ok');
 const e=await loadOcrPart(async()=>{throw TypeError('Importing a module script failed.')},now).catch(e=>e);assert(e instanceof OcrLoadError);assert.match(ocrFailure(e),/nu s-a putut încărca/);
 for(const raw of [TypeError('Load failed'),'Error: abort',undefined,Object.assign(new (class X extends Error{})('Invalid PDF structure.'))])assert.match(ocrFailure(raw),/^Citirea automată nu a reușit/);
 assert.equal(ocrFailure(Error('Original indisponibil.')),'Original indisponibil.');
});
for(const where of ['makeReader','read'])test('a reader that cannot load ('+where+') is not an unreadable photo, and the tab stops claiming',async()=>{
 const tasks=[],writes=[],fail=async()=>{throw new OcrLoadError()};
 startOcrPrequeue({live:()=>true,schedule:f=>{tasks.push(f);return 1},cancel:()=>{},fetchOriginal:async j=>j,makeReader:where==='read'?async()=>({read:fail,close:now}):fail,post:async(p,d)=>{writes.push([p,d]);return p.endsWith('claim')?{job:{id:'d',lease:'l',kind:'receipt',name:'a.jpg'}}:{}}});
 tasks.shift()();await new Promise(r=>setTimeout(r,5));
 assert.deepEqual(writes.at(-1)[1],{document_id:'d',lease:'l',state:'retry'});assert.equal(tasks.length,0);
});
test('a file Chrome refuses to ask for again is asked for under a new address, only on our own site',()=>{
 const e=u=>TypeError('Failed to fetch dynamically imported module: '+u);
 assert.match(freshAddress(e('https://x.ro/assets/ocr-AAAAAAAA.js'),'https://x.ro'),/^https:\/\/x\.ro\/assets\/ocr-AAAAAAAA\.js\?again=\d+$/);
 assert.equal(freshAddress(e('https://y.ro/assets/ocr-AAAAAAAA.js'),'https://x.ro'),null);assert.equal(freshAddress(TypeError('Importing a module script failed.'),'https://x.ro'),null);
});
