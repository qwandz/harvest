// Synthetic whole-cabinet acceptance path using the actual Worker and native D1/R2.
// No existing persistence, external service or production credentials are used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import worker from '../src/worker.js';

test('pilot cabinet: request, receipt, correction, review, client acknowledgement and isolation',{timeout:90000},async()=>{
 const {unstable_splitSqlQuery}=await import('wrangler');
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'pilot-acceptance-db'},r2Buckets:{FILES:'pilot-acceptance-files'},host:'127.0.0.1',port:0}));
 const base='http://127.0.0.1:8127',password='Synthetic-acceptance-42',secret='synthetic-bootstrap-secret-42',period='2026-12';
 try{
  const DB=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),env={DB,FILES,BOOTSTRAP_SECRET:secret,TOKEN_ENCRYPTION_KEY:'synthetic_'.repeat(5)};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>DB.prepare(s)));
  async function api(path,{method='GET',body,cookie,code=200,ip='192.0.2.10'}={}){
   const headers={Origin:base,'CF-Connecting-IP':ip};if(cookie)headers.Cookie=cookie;if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const r=await worker.fetch(new Request(base+'/api'+path,{method,headers,body}),env);assert.equal(r.status,code,path+': '+await r.clone().text());return r;
  }
  const post=(path,body,cookie,code=200,ip)=>api(path,{method:'POST',body,cookie,code,ip});
  const json=async r=>(await r).json();
  const session=r=>r.headers.get('set-cookie').split(';')[0];
  await post('/setup',{workspace:'Synthetic bootstrap',name:'Bootstrap',username:'bootstrap-test',email:'bootstrap@example.invalid',secret,password});
  const signup=async(username,ip)=>session(await post('/register',{username,workspace:'Cabinet '+username,name:'Synthetic owner',password,password_confirmation:password,pilot_ack:true},undefined,200,ip));
  const owner=await signup('acceptance-owner','192.0.2.11'),foreign=await signup('acceptance-peer','192.0.2.12');
  const add=async(name,cui,cookie)=>(await json(post('/clients',{name,cui},cookie,201))).client;
  const a=await add('DEMO CLIENT SRL','87654321',owner),b=await add('SECOND DEMO','87654322',owner),c=await add('FOREIGN DEMO','87654321',foreign);
  assert.notEqual(a.id,c.id);
  const invite=async(firm,username,ip)=>{
   const link=(await json(post('/invite',{client_id:firm.id},owner))).link,code=new URL(link).hash.split('=')[1];
   const client=session(await post('/invite/redeem',{code,username,name:'Synthetic client',password},undefined,200,ip));
   await post('/invite/redeem',{code,username:username+'-again',name:'Duplicate',password},undefined,400,ip);return client;
  };
  const client=await invite(a,'acceptance-client','192.0.2.13'),other=await invite(b,'acceptance-other','192.0.2.14');
  const task=(await json(post('/tasks',{client_id:a.id,period,title:'Factură demonstrativă',note:'PRIVATE INTERNAL SENTINEL',kind:'invoice',due_date:'2027-01-07'},owner,201))).id;
  const check=async cookie=>json(api('/client/checklist?period='+period,{cookie}));
  const state=async()=> (await check(client)).requests.find(x=>x.id===task).state;
  assert.equal(await state(),'waiting');assert.equal((await check(other)).requests.length,0);assert(!JSON.stringify(await check(client)).includes('PRIVATE INTERNAL SENTINEL'));
  const bytes=readFileSync(new URL('./sample-invoice.xml',import.meta.url));
  const upload=()=>{const f=new FormData();f.set('file',new File([bytes],'sample-invoice.xml',{type:'application/xml'}));f.set('kind','invoice');f.set('period',period);f.set('task_id',task);return f};
  const d=await json(post('/documents',upload(),client,201));assert(d.request_linked);assert.equal(await state(),'received');
  const dup=await json(post('/documents',upload(),client,201));assert.equal(dup.id,d.id);assert(dup.duplicate);assert.equal((await FILES.list()).objects.length,1);
  const detail=()=>json(api('/documents/'+d.id,{cookie:owner}));
  const before=await detail();assert.equal(before.document.data.total,121);
  await api('/documents/'+d.id,{cookie:foreign,code:404});await api('/documents/'+d.id+'/file',{cookie:other,code:404});
  await post('/documents/'+d.id+'/approve',{data:before.document.data,confirm:true},client,403);
  await post('/documents/'+d.id+'/reject',{note:'Corectură demonstrativă'},owner);assert.equal(await state(),'correction');
  assert.equal((await check(client)).documents.find(x=>x.id===d.id).correction_message,'Corectură demonstrativă');
  const data=before.document.data;data.lines[0].account='628';data.reverse='no';data.cashVAT='no';
  await api('/documents/'+d.id,{method:'PATCH',body:{data,note:'PRIVATE INTERNAL REVIEW'},cookie:owner});assert.equal(await state(),'received');
  await post('/documents/'+d.id+'/approve',{data,confirm:true},owner);assert.equal(await state(),'verified');
  await api('/tasks/'+task,{method:'PATCH',body:{status:'done'},cookie:owner});
  const checked=await check(client);assert.equal(checked.requests[0].state,'closed');assert.equal(checked.requests[0].counts.verified,1);assert.equal(checked.closed_count,1);assert(!JSON.stringify(checked).includes('PRIVATE INTERNAL REVIEW'));
  const original=await api('/documents/'+d.id+'/file',{cookie:client});assert.deepEqual(Buffer.from(await original.arrayBuffer()),bytes);
  const obligation=(await json(post('/hub/obligations',{client_id:a.id,period,title:'Dovadă de lucru',category:'TVA',due_date:'2027-01-25',amount:'123,45',reference:'Valoare declarată sintetic',confirm:true},owner,201))).id;
  await post('/hub/obligations/'+obligation+'/ack',{confirm:true},other,404);
  await post('/hub/obligations/'+obligation+'/ack',{confirm:true},client);
  const listed=(await json(api('/hub/deliverables?client='+a.id+'&period='+period,{cookie:client}))).obligations[0];
  assert.equal(listed.amount_cents,12345);assert.equal(listed.state,'open');assert(listed.acknowledged_at);assert.equal(listed.confirmed_at,null);
  await post('/hub/obligations/'+obligation+'/state',{state:'paid',confirm:true},client,403);
  await api('/hub/deliverables?client='+a.id+'&period='+period,{cookie:foreign,code:404});
  await post('/logout',{},client);await api('/me',{cookie:client,code:401});assert.deepEqual((await DB.prepare('PRAGMA foreign_key_check').all()).results,[]);
 }finally{await mf.dispose()}
});
