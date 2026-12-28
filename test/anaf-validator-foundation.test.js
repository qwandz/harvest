import test from 'node:test';
import assert from 'node:assert/strict';
import {ANAF_VALIDATOR_CODES,validateAnafXml,parseAnafValidation} from '../src/anaf-validator-foundation.js';
const xml = new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?><d390 fictional="true"/>');
const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',xml)),v=>v.toString(16).padStart(2,'0')).join('');
const req={mode:'mock',tenantId:'cab1',companyId:'firm1',fileId:'file1',code:'D390'};
const cfg={...req,liveEnabled:false};
const consent={...req,purpose:'anaf-xml-validation',explicit:true,consumed:true,sha256:hash,
  confirmedAt:Date.now(),expiresAt:Date.now()+120000};
const trace='4dd8dac20856486b940c546576d8a47a';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const check=(fetcher,change={})=>validateAnafXml({config:cfg,request:req,consent,xml,fetcher,...change});
test('official allowlist exactly; unsupported forms cannot send',async()=>{
  assert.deepEqual(ANAF_VALIDATOR_CODES,['C168','D177','D181','D182','D183','D184','D212','D213','D214','D230','D390','D708','N015','N016','S1079']);
  let calls=0;const fetcher=()=>{calls++;return json({stare:'ok',trace_id:trace})};
  for(const code of ['D100','D300','D406','DAC9','d390','../D390','D390?x=1'])
    await assert.rejects(check(fetcher,{request:{...req,code}}),/unsupported_code/);
  assert.equal(calls,0);
});
test('exact original bytes posted only to allowlisted endpoint, no auth or redirect',async()=>{
  const r=await check((url,options)=>{
    assert.equal(url,'https://webservicesp.anaf.ro/decl/validare/rest/v1/D390');
    assert.equal(options.method,'POST');assert.equal(options.redirect,'error');
    assert.deepEqual(options.headers,{'Content-Type':'application/xml',Accept:'application/json'});
    assert.deepEqual(options.body,xml);assert.notEqual(options.body,xml);
    assert.ok(options.signal instanceof AbortSignal);
    return json({stare:'ok',trace_id:trace});
  });
  assert.deepEqual(r,{providerStatus:'ok',messageCount:0,traceId:trace,filed:false,code:'D390',mode:'mock'});
});
test('scope, explicit consumed consent, expiry and separate production gate',async()=>{
  let calls=0;const f=()=>{calls++;return json({stare:'ok',trace_id:trace})};
  for(const request of [{...req,tenantId:'other'},{...req,companyId:'other'},{...req,fileId:'other'}])
    await assert.rejects(check(f,{request}),/scope_not_authorized/);
  for(const c of [{...consent,explicit:false},{...consent,consumed:false},{...consent,purpose:'pdf'},
    {...consent,expiresAt:Date.now()-1},{...consent,confirmedAt:Date.now()+1000},{...consent,expiresAt:Date.now()+1000000},
    {...consent,code:'D212'},{...consent,sha256:'bad'}])
    await assert.rejects(check(f,{consent:c}),/consent_required/);
  await assert.rejects(check(f,{config:{...cfg,mode:'production'},request:{...req,mode:'production'},consent:{...consent,mode:'production'}}),/live_disabled/);
  await assert.rejects(check(f,{xml:new TextEncoder().encode('<different/>')}),/file_changed/);
  assert.equal(calls,0);
});
test('reject unsafe XML, encoding and length before calling provider',async()=>{
  const f=()=>assert.fail('network called');
  for(const data of ['<!DOCTYPE x [<!ENTITY xx SYSTEM "file:///tmp/x">]><x/>',
    '<?xml-stylesheet href="https://other.invalid" ?><x/>','<x xmlns:foo="http://www.w3.org/2001/XInclude"/>'])
    await assert.rejects(check(f,{xml:new TextEncoder().encode(data)}),/unsafe_xml_construct/);
  await assert.rejects(check(f,{xml:new Uint8Array([255])}),/unsupported_xml_encoding/);
  await assert.rejects(check(f,{xml:new TextEncoder().encode('<?xml version="1.0" encoding="ISO-8859-1"?><x/>')}),/unsupported_xml_encoding/);
  for(const xml of [new Uint8Array(0),new Uint8Array(2*1024*1024+1)])
    await assert.rejects(check(f,{xml}),/invalid_xml_size/);
  await assert.rejects(check(f,{xml:new TextEncoder().encode('not xml')}),/invalid_xml_shape/);
});
test('nok is ambiguous; no raw reflected content returned or included in errors',async()=>{
  const privateText='synthetic person example';
  const result=await check(()=>json({stare:'nok',Messages:[{message:privateText}],trace_id:trace}));
  assert.deepEqual(result,{providerStatus:'nok',messageCount:1,traceId:trace,filed:false,code:'D390',mode:'mock'});
  assert.ok(!JSON.stringify(result).includes(privateText));
  for(const data of [{stare:'nok',trace_id:trace},{stare:'ok',trace_id:privateText},{stare:'unknown',trace_id:trace},
    {stare:'ok',trace_id:trace,Messages:[{message:privateText}]}])
    assert.throws(()=>parseAnafValidation(data),e=>e.code==='unknown_response'&&!String(e).includes(privateText));
  await assert.rejects(check(()=>{throw Error(privateText)}),e=>e.code==='request_failed'&&!String(e).includes(privateText));
});
test('provider status, response media, streaming size and redirects fail safely',async()=>{
  for(const [status,code] of [[302,'provider_unavailable'],[401,'provider_unavailable'],[429,'rate_limited'],[500,'provider_unavailable']])
    await assert.rejects(check(()=>json({secret:'fake'},status)),new RegExp(code));
  const response=json({stare:'ok',trace_id:trace});Object.defineProperty(response,'url',{value:'https://evil.invalid'});
  await assert.rejects(check(()=>response),/unexpected_redirect/);
  await assert.rejects(check(()=>new Response('bad',{headers:{'Content-Type':'text/html'}})),/unsupported_response/);
  await assert.rejects(check(()=>new Response('bad',{headers:{'Content-Type':'application/json'}})),/invalid_json/);
  await assert.rejects(check(()=>new Response(new Uint8Array(128*1024+1),{headers:{'Content-Type':'application/json'}})),/response_too_large/);
  await assert.rejects(check(undefined),/transport_not_configured/);
});
