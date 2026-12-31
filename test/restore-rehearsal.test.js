// The rehearsal itself, on local storage, and its promise to touch only what it created.
import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,cpSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {rehearse,withRemote} from '../scripts/restore-rehearsal.mjs';import {openCabinet} from './support/cabinet.js';
test('database returned to a point and originals rebuilt from the copy: same rows, bytes and rights',{timeout:120000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'harvest-rehearsal-')),live=join(dir,'live'),saved=join(dir,'saved');let cab=await openCabinet({persist:live});
 try{
  // Local storage has no time travel: rows are read at the point and the database file is put back.
  const reopen=async(path,o)=>{await cab.close();cab=await openCabinet({persist:path,migrate:false,...o});return cab};
  const proxy={get DB(){return cab.DB},get FILES(){return cab.FILES},get env(){return cab.env},...Object.fromEntries(['call','json','post','enter'].map(k=>[k,(...a)=>cab[k](...a)]))};
  const r=await rehearse(proxy,{log:()=>{},point:async()=>{await cab.close();cpSync(live,saved,{recursive:true});cab=await openCabinet({persist:live,migrate:false});return saved},
   back:async mark=>{await reopen(mark);for(const o of (await cab.FILES.list()).objects)await cab.FILES.delete(o.key);return cab}});
  assert(r.tables>100);assert.equal(r.documents,4);
 }finally{await cab.close();rmSync(dir,{recursive:true,force:true})}
});
test('only the resources of this run are created and removed, also after a failure',async()=>{
 for(const fail of [false,true]){
  const log=[],call=async(path,{method='GET',body}={})=>{log.push(method+' '+path);return method==='POST'?{name:body.name,jurisdiction:'eu',uuid:'u1'}:null};
  const run=withRemote(call,async()=>{if(fail)throw Error('oprit');return 7},{id:'0123456789ab',wait:()=>{}});
  if(fail)await assert.rejects(run,/oprit/);else assert.equal(await run,7);
  assert.deepEqual(log,['POST /d1/database','POST /r2/buckets','POST /r2/buckets','DELETE /r2/buckets/harvest-rehearsal-0123456789ab','DELETE /r2/buckets/harvest-rehearsal-0123456789ab-copy','DELETE /d1/database/u1']);
 }
 const stuck=async(path,{method,body}={})=>{if(method==='DELETE'&&path.startsWith('/r2'))throw Error('no');return {name:body?.name,jurisdiction:'eu',uuid:'u1'}};
 await assert.rejects(withRemote(stuck,async()=>1,{id:'0123456789ab',wait:()=>{}}),/de șters manual: harvest-rehearsal-0123456789ab, harvest-rehearsal-0123456789ab-copy/);
});
