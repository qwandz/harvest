import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {GRANT_CHECKS} from '../src/grant-reviews.js';
import {emptyGrantStudio} from '../src/grant-studio-model.js';

test('Native D1/R2 studio: registered owner, scoped originals, reviewed match, exact forecast, freeze and private manifest',{timeout:90000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'studio-native-db'},r2Buckets:{FILES:'studio-native-files'},host:'127.0.0.1',port:0}));
 try{
  const DB=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),secret='synthetic-studio-bootstrap-42',origin='http://127.0.0.1:8127',env={DB,FILES,BOOTSTRAP_SECRET:secret,TOKEN_ENCRYPTION_KEY:'synthetic_'.repeat(5)};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>DB.prepare(s)));
  let ip=0;
  const call=async(path,{body,cookie,code=200}={})=>{
   const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++ip%250+1)};
   if(cookie)headers.Cookie=cookie;if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const r=await worker.fetch(new Request(origin+'/api'+path,{method:body?'POST':'GET',headers,body}),env);
   assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r;
  };
  const j=async(path,options)=> (await call(path,options)).json();
  const password='Synthetic-studio-42',session=r=>r.headers.get('set-cookie').split(';')[0];
  await call('/setup',{body:{workspace:'Synthetic bootstrap',name:'Bootstrap',username:'studio-bootstrap',email:'bootstrap@example.invalid',secret,password}});
  const signup=async username=>session(await call('/register',{body:{username,workspace:'Cabinet '+username,name:'Synthetic owner',password,password_confirmation:password,pilot_ack:true}}));
  const owner=await signup('studio-owner'),foreign=await signup('studio-peer');
  const add=async(cui,cookie)=> (await j('/clients',{cookie,body:{name:'Synthetic company',cui},code:201})).client;
  const firm=await add('87654321',owner),other=await add('87654322',owner);
  await add('87654323',foreign);
  const today=new Date().toISOString().slice(0,10),deadline=new Date(Date.now()+4*86400000).toISOString().slice(0,10),url='https://ec.europa.eu/synthetic-guide';
  const review=(await j('/grant-reviews/create',{cookie:owner,code:201,body:{client:firm.id,title:'Synthetic funding',source_url:url,deadline,confirm:true}})).id;
  let r=(await j('/grant-reviews',{cookie:owner})).reviews.find(x=>x.id===review);
  const checklist=Object.fromEntries(Object.keys(GRANT_CHECKS).map(k=>[k,{status:'verified',evidence:'Synthetic section'}]));
  await j('/grant-reviews/review',{cookie:owner,code:201,body:{client:firm.id,review,revision:r.revision,deadline,checklist,confirm:true}});
  r=(await j('/grant-reviews',{cookie:owner})).reviews.find(x=>x.id===review);
  const query='?client='+firm.id+'&review='+review,base='/grant-studio';
  const upload=async(client,name)=>{
   const f=new FormData();f.set('client_id',client);f.set('kind','other');f.set('period',today.slice(0,7));f.set('file',new File(['%PDF-1.4\nSynthetic '+name+'\n%%EOF'],name+'.pdf',{type:'application/pdf'}));return j('/documents',{cookie:owner,code:201,body:f});
  };
  const doc=await upload(firm.id,'guide'),cross=await upload(other.id,'unrelated');
  const list=await j(base+'/documents'+query,{cookie:owner});
  assert.equal(list.documents.length,1);assert.equal(list.documents[0].document_id,doc.id);assert.notEqual(doc.id,cross.id);
  const d=list.documents[0],evidence=[{document_id:d.document_id,source_hash:d.source_hash,source_version:d.source_version}];
  await call(base+query,{code:401});await call(base+query,{cookie:foreign,code:404});
  const invite=(await j('/invite',{cookie:owner,body:{client_id:firm.id}})).link;
  const client=session(await call('/invite/redeem',{body:{code:new URL(invite).hash.split('=')[1],username:'studio-client',name:'Synthetic client',password}}));
  await call(base+query,{cookie:client,code:403});
  const data=emptyGrantStudio();
  Object.assign(data.budget.guide,{url,version:'v1',date:'2025-01-01',reviewedDate:today,rateBps:5000,capCents:6000,capRule:'capped',vatRule:'ineligible',rateReference:'p1',capReference:'p2',vatReference:'p3',conditions:'Explicit synthetic conditions',conditionsReference:'p4',verified:true,requirementsComplete:true,currentReviewConfirmed:true,ownWritingRule:'prohibited',ownWritingReference:'p5',evidenceReferences:[doc.id]});
  data.budget.lines=[{id:'l1',label:'Equipment',netCents:15001,vatCents:2850,eligibility:'eligible',reference:'p6',evidenceReferences:[doc.id]}];
  data.forecast={months:[{month:today.slice(0,7),revenueCents:10001,costCents:7000,cashInCents:8000,cashOutCents:5000}],openingCashCents:2000,revenueChangeBps:0,costChangeBps:0,cashInChangeBps:0,cashOutChangeBps:0,assumptions:'Owner estimates'};
  for(const k of Object.keys(data.project))data.project[k]='Owner-entered synthetic notes';
  data.checklist=[{id:'r1',label:'Registration',status:'confirmed',reference:'p8',rationale:'',evidenceReferences:[doc.id]}];
  const save={client:firm.id,review,review_revision:r.revision,revision:null,data,evidence,confirm:true};
  let draft=await j(base+'/save',{cookie:owner,code:201,body:save});
  assert.equal(draft.readiness.budget.grantCents,6000);assert.equal(draft.readiness.forecast.base.profitCents,3001);assert.equal(draft.readiness.forecast.base.closingCashCents,5000);assert.equal(draft.readiness.readyToFreeze,false);
  const freezeBody=()=>({client:firm.id,review,review_revision:r.revision,revision:draft.record.revision,confirm:true});
  await call(base+'/freeze',{cookie:owner,code:409,body:freezeBody()});
  const match={guide_url:url,guide_version:'v1',full_rules_confirmed:true,call_status:'open',source_checked_on:today,deadline_utc:deadline+'T12:00Z',deadline_timezone:'UTC',criteria:Object.keys(GRANT_CHECKS).map(category=>({category,criterion:category,rule_reference:'Synthetic section',status:'met',evidence:'Synthetic document',evidence_reviewed_on:today,reason:''}))};
  await j('/grant-matches',{cookie:owner,code:201,body:{client:firm.id,review,review_revision:r.revision,revision:'',data:match,confirm:true}});
  draft=await j(base+query,{cookie:owner});assert.equal(draft.readiness.readyToFreeze,true);
  const original=(await FILES.list()).objects.find(x=>x.key.endsWith('/'+doc.id));assert.ok(original);
  const obj=await FILES.get(original.key),bytes=await obj.arrayBuffer();await FILES.delete(original.key);
  await call(base+'/freeze',{cookie:owner,code:409,body:freezeBody()});
  await FILES.put(original.key,bytes);
  const frozen=(await j(base+'/freeze',{cookie:owner,code:201,body:freezeBody()})).record.frozen;
  assert.equal(frozen.original_presence_checked,true);assert.equal(frozen.readiness.budget.ownContributionCents,11851);
  const exported=await call(base+'/export'+query,{cookie:owner});assert.match(exported.headers.get('content-disposition'),/attachment/);assert.deepEqual(await exported.json(),frozen);
  await call(base+'/export'+query,{cookie:client,code:403});
  assert.equal((await FILES.list()).objects.length,2);
  assert.deepEqual((await DB.prepare('PRAGMA foreign_key_check').all()).results,[]);
 }finally{await mf.dispose()}
});
