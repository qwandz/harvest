import test from 'node:test';
import assert from 'node:assert/strict';
import {ANAF_PDF_CODES,ANAF_PDF_BASE,ANAF_DAC9_VALIDATOR,ANAF_PDF_MAX_BYTES,anafPdfEndpoint,
 preflightAnafPdfXml,transformAnafXmlToPdf,validateAnafDac9Xml,inspectAnafPdfContainer,planD406DukLocal} from '../src/anaf-pdf-foundation.js';
const encode=s=>new TextEncoder().encode(s);
const xml=encode('<?xml version="1.0" encoding="UTF-8"?><fictitiousDeclaration>TEST ONLY</fictitiousDeclaration>');
const evidence=await preflightAnafPdfXml(xml);
const sha=bytes=>crypto.subtle.digest('SHA-256',bytes).then(v=>Buffer.from(v).toString('hex'));
const trace='4dd8dac20856486b940c546576d8a47a',uuid='3265f98a-fb7e-4bb9-a7b1-99ce505e61be';
// Test response bytes only. Not an ANAF form, not shipped/rendered as a PDF.
const testPdf=encode('%PDF-1.7\n%TEST ONLY\n%%EOF\n');
function fixture({code='D390',mode='production',action='pdf'}={}){
 const request={code,mode,tenantId:'test-cabinet',companyId:'test-firm',fileId:'test-xml',cui:'123456',sourceVersion:'a'.repeat(64)};
 const config={...request,liveEnabled:true,sourceOwnerVerified:true};
 const consent={...request,purpose:action==='pdf'?'anaf-xml-pdf':'anaf-dac9-validation',explicit:true,consumed:true,sha256:evidence.sha256,
  byteCount:evidence.bytes,confirmedAt:Date.now(),expiresAt:Date.now()+120000};
 return {config,request,consent,xml};
}
function pdfResponse({bytes=testPdf,status=200,headers={}}={}){return new Response(bytes,{status,headers:{'Content-Type':'application/pdf',...headers}});}
const jsonResponse=(data,status=200)=>Response.json(data,{status});
test('official code allowlist and distinct DAC9 endpoints; unsupported never send',async()=>{
 assert.deepEqual(ANAF_PDF_CODES,['C168','D177','D181','D182','D183','D184','D212','D213','D214','D230','D390','D708','N015','N016','S1079','DAC9']);
 for(const code of ANAF_PDF_CODES)assert.equal(anafPdfEndpoint(code),ANAF_PDF_BASE+(code==='DAC9'?'wsdac9transformare/api/v1/transformare':code));
 for(const code of ['D100','D112','D300','D394','D406','d390','../D390','D390?code=D212']){
  assert.throws(()=>anafPdfEndpoint(code),/unsupported_code/);
  await assert.rejects(transformAnafXmlToPdf({...fixture({code}),fetcher:()=>assert.fail('network attempted')}),/unsupported_code/);
 }
 await assert.rejects(validateAnafDac9Xml({...fixture({action:'dac9-validation'}),fetcher:()=>assert.fail('network attempted')}),/unsupported_code/);
});
test('mock has no provider request, no provider result and no synthetic PDF bytes',async()=>{
 for(const [run,opts] of [[transformAnafXmlToPdf,{mode:'mock'}],[validateAnafDac9Xml,{mode:'mock',code:'DAC9',action:'dac9-validation'}]]){
  const r=await run({...fixture(opts),fetcher:()=>assert.fail('mock called transport')});
  assert.equal(r.source,'synthetic-local');assert.equal(r.providerStatus,null);assert.equal(r.transformed,false);
  assert.equal(r.pdfBytes,null);assert.equal(r.pdfSha256,null);assert.equal(r.signed,false);assert.equal(r.filed,false);
 }
});
test('binary response preserved with digest and exact original XML in injected transport',async()=>{
 for(const code of ['D390','DAC9']){
  let count=0;
  const r=await transformAnafXmlToPdf({...fixture({code}),fetcher:(url,options)=>{
   count++;assert.equal(url,anafPdfEndpoint(code));assert.equal(options.method,'POST');assert.equal(options.redirect,'error');
   assert.deepEqual(options.headers,{'Content-Type':'application/xml',Accept:'application/pdf, application/json'});
   assert.deepEqual(options.body,xml);assert.notEqual(options.body,xml);assert.ok(options.signal instanceof AbortSignal);
   return pdfResponse({headers:{'Content-Length':String(testPdf.length),'Content-Disposition':'attachment; filename="not-trusted.pdf"'}});
  }});
  assert.equal(count,1);assert.equal(r.source,'official-response');assert.equal(r.transformed,true);assert.equal(r.containerChecked,true);
  assert.deepEqual(r.pdfBytes,testPdf);assert.equal(r.pdfSha256,await sha(testPdf));assert.equal(r.pdfSize,testPdf.length);
  assert.equal(r.providerStatus,null);assert.equal(r.sourceSha256,evidence.sha256);assert.equal(r.signed,false);assert.equal(r.filed,false);
  assert.equal(Object.hasOwn(r,'filename'),false);
 }
});
test('production gate, immutable scope/version, distinct one-time purpose and exact source',async()=>{
 const f=fixture(),fetcher=()=>assert.fail('network attempted');
 for(const key of ['tenantId','companyId','fileId','cui','code','sourceVersion','mode']){
  const request={...f.request,[key]:key==='sourceVersion'?'b'.repeat(64):'different'};
  await assert.rejects(transformAnafXmlToPdf({...f,request,fetcher}),/scope_not_authorized|unsupported_code/);
 }
 for(const config of [{...f.config,liveEnabled:false},{...f.config,sourceOwnerVerified:false}])
  await assert.rejects(transformAnafXmlToPdf({...f,config,fetcher}),/live_disabled_or_owner_unverified/);
 for(const consent of [{...f.consent,consumed:false},{...f.consent,explicit:false},{...f.consent,purpose:'anaf-xml-validation'},
  {...f.consent,expiresAt:Date.now()-1},{...f.consent,confirmedAt:Date.now()+30000},{...f.consent,expiresAt:Date.now()+500000},
  {...f.consent,sha256:'bad'},{...f.consent,byteCount:0}])
  await assert.rejects(transformAnafXmlToPdf({...f,consent,fetcher}),/consent_required/);
 for(const consent of [{...f.consent,byteCount:evidence.bytes+1},{...f.consent,sha256:'b'.repeat(64)}])
  await assert.rejects(transformAnafXmlToPdf({...f,consent,fetcher}),/file_changed/);
 await assert.rejects(transformAnafXmlToPdf({...f,xml:encode('<other/>'),fetcher}),/file_changed/);
 await assert.rejects(transformAnafXmlToPdf(f),/transport_not_configured/);
});
test('unsafe XML, wrong encoding, multiple roots, invoice or oversized source fail before transport',async()=>{
 const f=fixture(),fetcher=()=>assert.fail('network attempted');
 for(const input of [
  '<!DOCTYPE x [<!ENTITY x SYSTEM "http://example.invalid/">]><x/>','<?xml-stylesheet href="evil"?><x/>','<x/><y/>',
  '<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"/>','<?xml version="1.0" encoding="ISO-8859-1"?><x/>',
  '<x xmlns:foo="http://www.w3.org/2001/XInclude"/>'
 ])await assert.rejects(transformAnafXmlToPdf({...f,xml:encode(input),fetcher}),/unsafe_xml_construct|invalid_xml_shape|unsupported_xml_encoding/);
 for(const invalid of [new Uint8Array(0),new Uint8Array(2*1024*1024+1)])
  await assert.rejects(transformAnafXmlToPdf({...f,xml:invalid,fetcher}),/invalid_xml_size/);
});
test('JSON error redaction and DAC9 distinct validation, both documented trace shapes',async()=>{
 const secret='synthetic taxpayer marker';
 const r=await transformAnafXmlToPdf({...fixture(),fetcher:()=>jsonResponse({stare:'nok',trace_id:trace,Messages:[{message:secret}]})});
 assert.equal(r.providerStatus,'nok');assert.equal(r.messageCount,1);assert.equal(r.traceId,trace);
 assert.equal(r.transformed,false);assert.equal(r.pdfBytes,null);assert.ok(!JSON.stringify(r).includes(secret));
 const f=fixture({code:'DAC9',action:'dac9-validation'});
 for(const trace_id of [trace,uuid]){
  const result=await validateAnafDac9Xml({...f,fetcher:(url,opts)=>{
   assert.equal(url,ANAF_DAC9_VALIDATOR);assert.equal(opts.headers.Accept,'application/json');
   assert.deepEqual(opts.body,xml);return jsonResponse({stare:'ok',trace_id});
  }});
  assert.equal(result.providerStatus,'ok');assert.equal(result.traceId,trace_id);assert.equal(result.filed,false);
 }
 await assert.rejects(validateAnafDac9Xml({...f,fetcher:()=>pdfResponse()}),/unsupported_response/);
 for(const data of [{stare:'ok',trace_id:trace},{stare:'nok',trace_id:secret,Messages:[{message:secret}]},
  {stare:'nok',trace_id:trace,Messages:[]},{stare:'nok',trace_id:trace,Messages:[{unknown:'x'}]}])
  await assert.rejects(transformAnafXmlToPdf({...fixture(),fetcher:()=>jsonResponse(data)}),e=>e.code==='unknown_response'&&!String(e).includes(secret));
});
test('response bounds, unknown media, malformed PDF and redirects fail closed',async()=>{
 const f=fixture();
 for(const [bytes,pattern] of [[encode('invalid data invalid data'),/invalid_pdf_header/],[encode('%PDF-1.7\nno terminator'),/invalid_pdf_eof/],
  [new Uint8Array(ANAF_PDF_MAX_BYTES+1),/response_too_large/]])await assert.rejects(transformAnafXmlToPdf({...f,fetcher:()=>pdfResponse({bytes})}),pattern);
 for(const [headers,pattern] of [[{'Content-Length':String(ANAF_PDF_MAX_BYTES+1)},/response_headers_invalid/],
  [{'Content-Length':'2'},/response_length_mismatch/],[{'Content-Encoding':'gzip'},/response_headers_invalid/],
  [{'Content-Type':'application/octet-stream'},/unsupported_response/]])
  await assert.rejects(transformAnafXmlToPdf({...f,fetcher:()=>pdfResponse({headers})}),pattern);
 for(const [status,pattern] of [[302,/provider_unavailable/],[429,/rate_limited/],[503,/provider_unavailable/]])
  await assert.rejects(transformAnafXmlToPdf({...f,fetcher:()=>pdfResponse({status})}),pattern);
 const redirected=pdfResponse();Object.defineProperty(redirected,'url',{value:'https://example.invalid/'});
 await assert.rejects(transformAnafXmlToPdf({...f,fetcher:()=>redirected}),/unexpected_redirect/);
 await assert.rejects(transformAnafXmlToPdf({...f,fetcher:()=>new Response(new Uint8Array(128*1024+1),{headers:{'Content-Type':'application/json'}})}),/response_too_large/);
 await assert.rejects(transformAnafXmlToPdf({...f,fetcher:()=>new Response('invalid JSON',{headers:{'Content-Type':'application/json'}})}),/invalid_json/);
 assert.throws(()=>inspectAnafPdfContainer(testPdf.subarray(0,2)),/invalid_pdf_size/);
});
test('D406 local DUK plan exactly matches official non-signing command arguments',()=>{
 for(const action of ['validate','pdf']){
  const plan=planD406DukLocal({action,year:2025,month:8});
  assert.equal(plan.program,'java');
  assert.deepEqual(plan.args,['-jar','DUKIntegrator_AnLunaUI.jar',action==='validate'?'-v':'-p','D406','declaratie-D406.xml','$',
   ...(action==='validate'?['$']:['0','0','declaratie-D406.pdf']),'an=2025','luna=8']);
  assert.equal(plan.executed,false);assert.equal(plan.signed,false);assert.equal(plan.filed,false);
 }
 for(const opts of [{action:'sign',year:2025,month:8},{action:'validate',year:'2025; rm -rf .',month:8},{action:'pdf',year:2025,month:13}])
  assert.throws(()=>planD406DukLocal(opts),/invalid_duk_plan/);
});
