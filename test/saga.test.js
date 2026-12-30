import {test} from 'node:test';import assert from 'node:assert/strict';import {submitSagaBatch,SAGA_IMPORT} from '../src/saga.js';
test('SAGA Web stages XML with explicit manual import and captures rotating token',async()=>{const r=await submitSagaBatch({key:'demo-key-not-real',company:'RO87654321',filename:'F_87654321_multiple_20261226.xml',xml:'<Facturi/>',fetcher:async(url,options)=>{assert.equal(url,SAGA_IMPORT);assert.equal(options.headers['X-Saga-Cod-Fiscal'],'87654321');assert.equal(options.body.get('importAutomat'),'false');assert.equal(await options.body.get('file').text(),'<Facturi/>');return new Response(JSON.stringify({success:true}),{status:200,headers:{'X-Saga-Refresh-Token':'rotated-demo-token'}})}});assert.deepEqual(r,{state:'queued',httpStatus:200,token:'rotated-demo-token',reauthorize:false})});
test('SAGA 207 is ambiguous, no automatic retry',async()=>{const r=await submitSagaBatch({key:'demo-key-not-real',company:'RO87654321',filename:'a.xml',xml:'<Facturi/>',fetcher:async()=>new Response('partial',{status:207})});assert.equal(r.state,'unknown');assert.equal(r.reauthorize,true)});
test('SAGA respects Retry-After and never automatically resubmits the file',async()=>{
 let attempts=0;
 const result=await submitSagaBatch({key:'demo-key-not-real',company:'12345678',filename:'x.xml',xml:'<Facturi/>',fetcher:async()=>{attempts++;return new Response('',{status:429,headers:{'Retry-After':'75'}})}});
 assert.equal(attempts,1);assert.equal(result.retryAfter,75);assert.equal(result.state,'rejected');
});
test('SAGA honors an HTTP-date cooldown and refuses expired keys',async()=>{
 const call=(status,headers)=>submitSagaBatch({key:'demo-key-not-real',company:'12345678',filename:'x.xml',xml:'<Facturi/>',fetcher:async()=>new Response('',{status,headers})});
 const limited=await call(429,{'Retry-After':new Date(Date.now()+120000).toUTCString()});
 assert(limited.retryAfter>110&&limited.retryAfter<=120);
 for(const code of [401,403])assert.equal((await call(code)).reauthorize,true);
});
