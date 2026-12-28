import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyViesVat} from '../src/vies-read.js';
const soap='http://schemas.xmlsoap.org/soap/envelope/',vies='urn:ec.europa.eu:taxud:vies:services:checkVat:types';
const now=new Date('2026-12-28T22:00:00.000Z');
const input={countryCode:'RO',vatNumber:'00123',confirmLegitimateUse:true};
const env=x=>'<s:Envelope xmlns:s="'+soap+'"><s:Body>'+x+'</s:Body></s:Envelope>';
const answer=(valid='true',country='RO',vat='00123',date='2026-12-28+01:00',optional='<name>FICTIVE &amp; PRIVATE</name><address>PRIVATE ADDRESS</address>')=>'<checkVatResponse xmlns="'+vies+'"><countryCode>'+country+'</countryCode><vatNumber>'+vat+'</vatNumber><requestDate>'+date+'</requestDate><valid>'+valid+'</valid>'+optional+'</checkVatResponse>';
const fault=code=>env('<s:Fault><faultcode>s:Server</faultcode><faultstring>'+code+'</faultstring><detail/></s:Fault>');
const mock=(xml,status=200,headers={'content-type':'text/xml; charset=utf-8'})=>{const calls=[];return {now,calls,fetcher:async(url,opts)=>{calls.push({url,opts});return new Response(xml,{status,headers})}}};

test('fixed official HTTPS SOAP contract, exact ID and source date, no names/addresses',async()=>{
 const m=mock('<?xml version="1.0" encoding="UTF-8"?>'+env(answer()));
 const result=await verifyViesVat(input,m);
 assert.deepEqual(result,{source:'VIES',status:'valid',countryCode:'RO',vatNumber:'00123',requestDate:'2026-12-28+01:00',observedAt:now.toISOString(),httpStatus:200});
 assert.equal(m.calls.length,1);const {url,opts}=m.calls[0];
 assert.equal(url,'https://ec.europa.eu/taxation_customs/vies/services/checkVatService');
 assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');assert.equal(opts.headers.SOAPAction,'""');assert.ok(opts.signal instanceof AbortSignal);
 assert.match(opts.body,/<v:countryCode>RO<\/v:countryCode><v:vatNumber>00123<\/v:vatNumber>/);
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE|FICTIVE/);
});

test('explicit false and XSD boolean 0 are invalid only with matched complete HTTP 200 response',async()=>{
 for(const valid of ['false','0']){
  const r=await verifyViesVat(input,mock(env(answer(valid))));
  assert.equal(r.status,'invalid');
 }
 assert.equal((await verifyViesVat(input,mock(env(answer('1'))))).status,'valid');
 assert.equal((await verifyViesVat(input,mock(env(answer('false')),500))).status,'unavailable');
});

test('namespace prefix variations and xsi nil are safe; optional fields remain discarded',async()=>{
 const xml=env('<v:checkVatResponse xmlns:v="'+vies+'"><v:countryCode>RO</v:countryCode><v:vatNumber>00123</v:vatNumber><v:requestDate>2026-12-28Z</v:requestDate><v:valid>true</v:valid><v:name xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:nil="true"/><v:address/></v:checkVatResponse>');
 assert.equal((await verifyViesVat(input,mock(xml))).status,'valid');
});

test('no transport for malformed/member/nonconsented input and no arbitrary destination',async()=>{
 for(const bad of [{confirmLegitimateUse:false},{countryCode:'GB'},{countryCode:'GR'},{countryCode:'ZZ'},{vatNumber:'<x>'},{vatNumber:'0'},{vatNumber:'a123'},{vatNumber:'1234567890123'}]){
  const m=mock(env(answer()));const r=await verifyViesVat({...input,...bad},m);
  assert.notEqual(r.status,'valid');assert.notEqual(r.status,'invalid');assert.equal(m.calls.length,0);
 }
 assert.equal((await verifyViesVat(input,{now})).reason,'TRANSPORT_NOT_CONFIGURED');
 const m=mock(env(answer('true','XI','1234')));
 assert.equal((await verifyViesVat({...input,countryCode:'XI',vatNumber:'1234',url:'http://evil.invalid'},m)).status,'valid');
 assert.match(m.calls[0].url,/^https:\/\/ec\.europa\.eu\//);
});

test('ambiguous identity/date/structure/namespace rejects, no false invalid',async()=>{
 for(const bad of [
  env(answer('false','DE')),env(answer('false','RO','123')),env(answer('false','RO','00123','2026-11-28')),
  env(answer('false','RO','00123','2026-12-32')),env(answer('false','RO','00123','2026-12-28+14:20')),
  env(answer('maybe')),env(answer('false').replace('<countryCode>','<countryCode xmlns="urn:evil">')),
  env(answer('false').replace('</vatNumber>','</vatNumber><vatNumber>00123</vatNumber>')),
  env(answer('false').replace('<valid>false</valid>','<valid><inner>false</inner></valid>')),
  env(answer('false').replace('<name>','<name xmlns="urn:evil">')),
  env(answer('false').replace('FICTIVE &amp; PRIVATE','<evil/>')),
  env(answer('false')+answer('false')),env(answer('false')).replace(soap,'urn:evil'),
  '<!DOCTYPE x [<!ENTITY a SYSTEM "https://evil.invalid/">]>'+env(answer('false')),
  env(answer('false')).replace('00123','&missing;'),env(answer('false')).replace('00123','00123<!--x-->'),
  env(answer('false')).replace('<s:Body>','<s:Header><test/></s:Header><s:Body>'),
  env(answer('false'))+env(answer('false')),
 ]){
  const r=await verifyViesVat(input,mock(bad));assert.equal(r.status,'fault',bad);assert.equal(r.reason,'MALFORMED_RESPONSE');assert.ok(!Object.hasOwn(r,'vatNumber'));
 }
});

test('documented SOAP fault codes are distinct from invalid VAT result; arbitrary reason is not echoed',async()=>{
 for(const code of ['GLOBAL_MAX_CONCURRENT_REQ','MS_MAX_CONCURRENT_REQ','GLOBAL_MAX_CONCURRENT_REQ_TIME','MS_MAX_CONCURRENT_REQ_TIME','SERVICE_UNAVAILABLE','MS_UNAVAILABLE','TIMEOUT']){
  assert.deepEqual(await verifyViesVat(input,mock(fault(code),500)),{source:'VIES',status:'unavailable',reason:code,httpStatus:500});
 }
 for(const code of ['INVALID_INPUT','INVALID_REQUESTER_INFO','VAT_BLOCKED','IP_BLOCKED']){
  assert.deepEqual(await verifyViesVat(input,mock(fault(code),500)),{source:'VIES',status:'fault',reason:code,httpStatus:500});
 }
 assert.equal((await verifyViesVat(input,mock(fault('PRIVATE MESSAGE'),500))).reason,'UNKNOWN_SOAP_FAULT');
});

test('network and HTTP service errors, malformed or oversize bodies stay nonresults',async()=>{
 const r=await verifyViesVat(input,{now,fetcher:async()=>{throw Error('SECRET')}});
 assert.deepEqual(r,{source:'VIES',status:'unavailable',reason:'NETWORK_OR_TIMEOUT',httpStatus:null});
 for(const status of [429,503])assert.equal((await verifyViesVat(input,mock('unavailable',status))).status,'unavailable');
 assert.equal((await verifyViesVat(input,mock('html',403))).status,'fault');
 for(const content of [
  mock('x'.repeat(65537)),mock(env(answer()),200,{'content-type':'text/xml','content-length':'999999'}),mock(env(answer()),200,{'content-type':'text/html'}),
 ])assert.equal((await verifyViesVat(input,content)).status,'fault');
});
