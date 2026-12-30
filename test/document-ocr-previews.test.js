import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {startOcrPrequeue} from '../src/ocr-prequeue.js';import {extractText} from '../src/documents.js';
function adapter(db){return{prepare(s){return{bind(...args){return{first:async()=>db.prepare(s).get(...args)??null,run:async()=>db.prepare(s).run(...args),all:async()=>({results:db.prepare(s).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}}}
test('pre-read uses a scoped lease, caches original-bound text, never modifies documents or accounting status',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const storage=new Map(),env={DB:adapter(db),FILES:{put:async(k,b)=>storage.set(k,new Uint8Array(b)),delete:async k=>storage.delete(k)},BOOTSTRAP_SECRET:'synthetic-ocr-queue-bootstrap-1234',TOKEN_ENCRYPTION_KEY:'synthetic-ocr-queue-test-key-123456789'},origin='https://example.invalid',password='synthetic-ocr-queue-password-42';let ip=0;
 const call=async(path,method='GET',data,cookie='',code=200)=>{const headers={Origin:origin,Cookie:cookie,'CF-Connecting-IP':'192.0.2.'+(++ip%200+1)};if(data&&!(data instanceof FormData))headers['Content-Type']='application/json';const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body:data instanceof FormData?data:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 const p='/accountant/ocr-previews';
 try{
  const a=await call('/setup','POST',{workspace:'Synthetic owner',name:'Owner',username:'ocr-queue-owner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
  const f=await call('/register','POST',{workspace:'Foreign synthetic',name:'Foreign',username:'foreign-ocr-queue',password,password_confirmation:password,pilot_ack:true});
  const c=(await call('/clients','POST',{name:'Synthetic firm',cui:'12345678'},a.cookie,201)).client,fc=(await call('/clients','POST',{name:'Foreign firm',cui:'87654321'},f.cookie,201)).client;
  const invite=await call('/invite','POST',{client_id:c.id,email:'portal@example.invalid'},a.cookie),portal=await call('/invite/redeem','POST',{code:new URL(invite.link).hash.split('=')[1],username:'portal-ocr-queue',name:'Portal',password});
  const upload=async(user,firm,k,kind='receipt')=>{const data=new FormData();data.append('file',new File([new Uint8Array([255,216,255,k,217])],crypto.randomUUID()+'.jpeg',{type:'image/jpeg'}));data.append('kind',kind);data.append('period','2026-12');if(firm)data.append('client_id',firm.id);return call('/documents','POST',data,user.cookie,201)};
  const foreign=await upload(f,fc,1),irrelevant=await upload(a,c,2,'other'),first=await upload(portal,null,3),second=await upload(portal,null,4);
  const original=await call('/documents/'+second.id,'GET',null,a.cookie);
  const claim=()=>call(p+'/claim','POST',{},a.cookie),one=await claim();assert.equal(one.job.id,second.id);assert.equal(one.job.kind,'receipt');assert.equal((await claim()).job,null);assert.equal((await call(p+'/'+second.id,'GET',null,a.cookie)).state,'processing');
  await call(p+'/'+foreign.id,'GET',null,a.cookie,404);await call(p+'/'+second.id,'GET',null,f.cookie,404);await call(p+'/'+second.id,'GET',null,portal.cookie,403);await call(p+'/claim','POST',{},portal.cookie,403);await call(p+'/claim','POST',{},'',401);
  const text='SC TEST SRL\nCUI 12345678\nBON FISCAL NR. 123\n30.12.2026\nTOTAL LEI: 73,34\nTOTAL TVA: 12,73';
  await call(p+'/result','POST',{document_id:second.id,lease:one.job.lease,state:'ready',text},f.cookie,409);
  await call(p+'/result','POST',{document_id:second.id,lease:crypto.randomUUID(),state:'ready',text},a.cookie,409);
  await call(p+'/result','POST',{document_id:second.id,lease:one.job.lease,state:'ready',text},a.cookie);
  const cached=await call(p+'/'+second.id,'GET',null,a.cookie);assert.equal(cached.state,'ready');assert.equal(cached.text,text);assert.deepEqual((await call('/documents/'+second.id,'GET',null,a.cookie)).document,original.document);
  await call(p+'/result','POST',{document_id:second.id,lease:one.job.lease,state:'ready',text},a.cookie,409);
  const two=await claim();assert.equal(two.job.id,first.id);
  await call(p+'/result','POST',{document_id:first.id,lease:two.job.lease,state:'retry'},a.cookie);
  const three=await claim();assert.equal(three.job.id,first.id);assert.notEqual(three.job.lease,two.job.lease);
  await call(p+'/result','POST',{document_id:first.id,lease:two.job.lease,state:'ready',text},a.cookie,409);
  await call(p+'/result','POST',{document_id:first.id,lease:three.job.lease,state:'unreadable'},a.cookie);
  assert.equal((await call(p+'/'+first.id,'GET',null,a.cookie)).state,'unreadable');assert.equal((await claim()).job,null);assert.equal((await call(p+'/'+irrelevant.id,'GET',null,a.cookie)).state,'pending');
  // When reviewed, no background write can change or re-approve it.
  const d=(await call('/documents/'+second.id,'GET',null,a.cookie)).document;
  const parsed=extractText(text,'receipt',null);assert.equal(parsed.total,73.34);
  await call('/documents/'+second.id+'/approve','POST',{data:{...d.data,...parsed,number:'123',date:'2026-12-30',total:73.34,net:60.61,vat:12.73,currency:'RON'},confirm:true},a.cookie);
  assert.equal((await call(p+'/'+second.id,'GET',null,a.cookie)).state,'unavailable');assert.equal((await call('/documents/'+second.id,'GET',null,a.cookie)).document.status,'approved');assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='document.approved'").get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM document_ocr_previews').get().n,2);
 }finally{db.close()}
});
test('background reader waits for active receipt, saves once, pauses for modal and stops on session loss',async()=>{
 const tasks=[],writes=[],reads=[];let active=true,paused=false,resolveRead;
 const queue=startOcrPrequeue({live:()=>active,canStart:()=>!paused,schedule:fn=>{tasks.push(fn);return tasks.length},cancel:()=>{},post:async(path,data)=>{writes.push([path,data]);return path.endsWith('claim')?{job:{id:'doc1',lease:'lease1',kind:'receipt',name:'file.jpeg'}}:{ok:true}},fetchOriginal:async job=>job,makeReader:async()=>({read:async(file,progress,opts)=>{reads.push([file,opts]);return new Promise(r=>resolveRead=r)},close:async()=>{}})});
 const drain=()=>new Promise(r=>setTimeout(r,0));paused=true;tasks.shift()();await drain();assert.equal(writes.length,0);paused=false;tasks.shift()();await drain();assert.equal(reads.length,1);assert.equal(reads[0][1].enhanced,true);
 const wait=queue.waitFor('doc1');resolveRead('receipt text');await wait;assert.equal(writes.filter(x=>x[0].endsWith('result')).length,1);assert.deepEqual(writes.at(-1)[1],{document_id:'doc1',lease:'lease1',state:'ready',text:'receipt text'});
 active=false;queue.stop();tasks.shift()?.();await drain();assert.equal(reads.length,1);
});
