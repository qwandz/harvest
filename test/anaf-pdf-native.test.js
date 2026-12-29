import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {ANAF_PDF_CODES,ANAF_DAC9_VALIDATOR,anafPdfEndpoint} from '../src/anaf-pdf-foundation.js';

test('native D1/R2 ANAF conversion: owner, firm, immutable original/version, gated exact one-use consent, private download',{timeout:90000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'anaf-pdf-native-db'},r2Buckets:{FILES:'anaf-pdf-native-files'},host:'127.0.0.1',port:0}));
 const prior=globalThis.fetch;
 try{
  const DB=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),secret='synthetic-pdf-bootstrap-42',origin='http://127.0.0.1:8162',env={DB,FILES,BOOTSTRAP_SECRET:secret,TOKEN_ENCRYPTION_KEY:'synthetic_'.repeat(5)};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())
   await DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>DB.prepare(s)));
  let ip=0;
  const call=async(path,{body,cookie,code=200}={})=>{
   const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++ip%250+1)};
   if(cookie)headers.Cookie=cookie;
   if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body);}
   const r=await worker.fetch(new Request(origin+'/api'+path,{method:body?'POST':'GET',headers,body}),env);
   if(code!==null)assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r;
  };
  const j=async(path,opts)=>(await call(path,opts)).json(),pass='Synthetic-pdf-42',session=r=>r.headers.get('set-cookie').split(';')[0];
  const owner=session(await call('/setup',{body:{workspace:'Synthetic bootstrap',name:'Bootstrap',username:'pdf-bootstrap',email:'bootstrap@example.invalid',secret,password:pass}}));
  const pilot=session(await call('/register',{body:{username:'pdf-pilot',workspace:'Pilot',name:'Synthetic',password:pass,password_confirmation:pass,pilot_ack:true}}));
  const add=async(cui,cookie)=>(await j('/clients',{cookie,body:{name:'Synthetic firm',cui},code:201})).client;
  const firm=await add('87654321',owner),other=await add('87654323',owner),demo=await add('87654322',pilot);
  const xml='<?xml version="1.0" encoding="UTF-8"?><ExempluFictiv><Marker>DO NOT RETURN</Marker></ExempluFictiv>';
  const testPdf=new TextEncoder().encode('%PDF-1.7\n% injected test response only\n%%EOF\n');
  let calls=[],returnNok=false,changeDuringFetch=null;
  globalThis.fetch=async(raw,opts)=>{
   const u=new URL(typeof raw==='string'?raw:raw.url??raw);
   if(u.hostname==='webservicesp.anaf.ro'){
    assert.ok([anafPdfEndpoint('D390'),anafPdfEndpoint('DAC9'),ANAF_DAC9_VALIDATOR].includes(u.href));
    assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');assert.equal(new TextDecoder().decode(opts.body),xml);
    calls.push(u.href);
    if(changeDuringFetch)await changeDuringFetch();
    if(u.href===ANAF_DAC9_VALIDATOR)return Response.json({stare:'ok',trace_id:'3265f98a-fb7e-4bb9-a7b1-99ce505e61be'});
    if(returnNok)return Response.json({stare:'nok',trace_id:'abcdefabcdefabcdefabcdefabcdefab',Messages:[{message:'DO NOT RETURN'}]});
    return new Response(testPdf,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="private-name.pdf"'}});
   }
   return prior(raw,opts);
  };
  const route='/anaf-pdf/',preview=(cookie,body,code=200)=>j(route+'preview',{cookie,body,code});
  const run=(cookie,body,code=200)=>call(route+'run',{cookie,body,code});
  const mock={client_id:demo.id,mode:'mock',code:'D390',action:'pdf'},production={client_id:firm.id,mode:'production',code:'D390',action:'pdf'};
  const confirmation=(b,p)=>({...b,challenge:p.challenge,sha256:p.sha256,source_version:p.source_version,confirm:true,
   acknowledgement:b.mode==='mock'?'synthetic-no-network':b.action==='pdf'?'original-xml-to-anaf-pdf':'original-xml-to-anaf-dac9-validation',
   ...(b.mode==='production'?{attest_owner:true}:{})});
  const unlock=()=>DB.prepare("DELETE FROM login_attempts WHERE key='anaf-validator-global'").run();

  await call(route+'status',{code:401});
  const status=await j(route+'status',{cookie:owner});
  assert.deepEqual(status.codes,ANAF_PDF_CODES);assert.equal(status.pdfEnabled,false);assert.equal(status.dac9ValidationEnabled,false);
  await call(route+'documents?client_id='+demo.id,{cookie:pilot,code:403});
  await preview(pilot,{...mock,mode:'production',document_id:'example'},403);
  await preview(pilot,{...mock,document_id:'example'},400);
  await preview(pilot,{...mock,client_id:firm.id},404);
  await preview(pilot,{...mock,action:'dac9-validation'},400);
  await preview(pilot,{...mock,code:'D406'},400);
  const invite=(await j('/invite',{cookie:owner,body:{client_id:firm.id,email:'synthetic-client@example.invalid'}})).link;
  const portal=session(await call('/invite/redeem',{body:{code:new URL(invite).hash.split('=')[1],username:'pdf-client',name:'Synthetic client',password:pass}}));
  await call(route+'status',{cookie:portal,code:403});
  const p=await preview(pilot,mock),q=confirmation(mock,p);assert.equal(p.destination,null);assert.equal(p.identity,'not_checked');
  assert.equal(p.canRun,true);assert.match(p.challenge,/^[0-9a-f]{64}$/);
  await run(pilot,{...q,confirm:false},400);await run(pilot,{...q,source_version:'0'.repeat(64)},400);
  const concurrent=await Promise.all([run(pilot,q,null),run(pilot,q,null)]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
  const local=await concurrent.find(r=>r.status===200).json();
  assert.equal(local.source,'synthetic-local');assert.equal(local.transformed,false);assert.equal(local.traceId,null);assert.equal(local.filing,false);assert.equal(calls.length,0);
  const localDac={...mock,code:'DAC9',action:'dac9-validation'},ld=await preview(pilot,localDac);
  assert.equal((await (await run(pilot,confirmation(localDac,ld))).json()).providerStatus,null);
  const expired=await preview(pilot,mock);
  await DB.prepare('UPDATE anaf_pdf_challenges SET created_ms=?,expires_ms=? WHERE hash IS NOT NULL').bind(Date.now()-120000,Date.now()-1000).run();
  await run(pilot,confirmation(mock,expired),409);

  const upload=async(c,contents,name='original.xml')=>{
   const f=new FormData();f.set('client_id',c.id);f.set('kind','other');f.set('file',new File([contents],name,{type:'application/xml'}));return j('/documents',{cookie:owner,body:f,code:201});
  };
  const doc=await upload(firm,xml),unsafe=await upload(firm,'<!DOCTYPE x [<!ENTITY y SYSTEM "file:///tmp/private">]><x>&y;</x>','unsafe.xml');
  const good={...production,document_id:doc.id};
  const listed=await j(route+'documents?client_id='+firm.id,{cookie:owner});assert.equal(listed.documents.length,2);
  assert.doesNotMatch(JSON.stringify(listed),/DO NOT RETURN/);
  assert.equal((await j(route+'documents?client_id='+other.id,{cookie:owner})).documents.length,0);
  await preview(owner,{...good,client_id:other.id},404);
  await preview(owner,{...good,document_id:unsafe.id},422);
  const disabled=await preview(owner,good);assert.equal(disabled.canRun,false);assert.equal(disabled.challenge,null);
  assert.equal(disabled.destination,anafPdfEndpoint('D390'));assert.equal(calls.length,0);
  await run(owner,{...confirmation(good,disabled),challenge:'a'.repeat(64)},403);
  env.ANAF_PDF_ENABLED='true';assert.equal((await preview(owner,good)).canRun,false);
  env.ANAF_PDF_PROD_ENABLED='true';
  const live=await preview(owner,good),request=confirmation(good,live);
  assert.equal(live.canRun,true);await run(owner,{...request,attest_owner:false},400);
  const secondSession=session(await call('/login',{body:{username:'pdf-bootstrap',password:pass}}));
  await run(secondSession,request,409);
  const results=await Promise.all([run(owner,request,null),run(owner,request,null)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const response=results.find(r=>r.status===200),pdfBytes=new Uint8Array(await response.arrayBuffer());
  assert.deepEqual(pdfBytes,testPdf);assert.equal(response.headers.get('content-type'),'application/pdf');
  assert.match(response.headers.get('content-disposition'),/^attachment; filename="ANAF-D390-[a-f0-9]{12}\.pdf"$/);
  assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.get('x-harvest-source-sha256'),live.sha256);
  assert.equal(response.headers.get('x-harvest-source-version'),live.source_version);assert.match(response.headers.get('x-harvest-pdf-sha256'),/^[a-f0-9]{64}$/);
  assert.equal(response.headers.get('x-harvest-filed'),'false');assert.equal(response.headers.get('x-harvest-signed'),'not-checked');assert.equal(calls.length,1);
  const noRetry=await preview(owner,good);await run(owner,confirmation(good,noRetry),429);assert.equal(calls.length,1);
  await unlock();returnNok=true;
  const errPreview=await preview(owner,good),errorResult=await (await run(owner,confirmation(good,errPreview))).json();
  assert.equal(errorResult.providerStatus,'nok');assert.equal(errorResult.messageCount,1);assert.equal(errorResult.transformed,false);
  assert.doesNotMatch(JSON.stringify(errorResult),/DO NOT RETURN/);returnNok=false;
  await unlock();
  const dac={...good,code:'DAC9',action:'dac9-validation'};
  assert.equal((await preview(owner,dac)).canRun,false);
  env.ANAF_DAC9_VALIDATOR_ENABLED='true';assert.equal((await preview(owner,dac)).canRun,false);
  env.ANAF_DAC9_VALIDATOR_PROD_ENABLED='true';
  const dp=await preview(owner,dac),dv=await (await run(owner,confirmation(dac,dp))).json();
  assert.equal(dv.providerStatus,'ok');assert.equal(dv.traceId,'3265f98a-fb7e-4bb9-a7b1-99ce505e61be');assert.equal(dv.filing,false);
  await unlock();const row=await DB.prepare('SELECT object_key FROM documents WHERE id=?').bind(doc.id).first();
  const stale=await preview(owner,good);
  await FILES.put(row.object_key,xml,{httpMetadata:{contentType:'application/xml'}});
  await run(owner,confirmation(good,stale),400); // same bytes but new immutable R2 version
  assert.equal(calls.length,3);
  const changed=await preview(owner,good);changeDuringFetch=()=>DB.prepare("UPDATE documents SET name='changed.xml' WHERE id=?").bind(doc.id).run();
  await run(owner,confirmation(good,changed),409);assert.equal(calls.length,4);changeDuringFetch=null;
  await unlock();const final=await preview(owner,good);
  await FILES.put(row.object_key,'<tampered/>',{httpMetadata:{contentType:'application/xml'}});
  await run(owner,confirmation(good,final),409);assert.equal(calls.length,4);
  const audits=await DB.prepare("SELECT action,target,detail FROM audit WHERE action IN ('anaf.pdf_attempt','anaf.dac9_validation_attempt')").all();
  assert.equal(audits.results.length,4);assert.ok(audits.results.every(a=>a.target===doc.id));
  assert.deepEqual((await DB.prepare('PRAGMA foreign_key_check').all()).results,[]);
 }finally{globalThis.fetch=prior;await mf.dispose();}
});
