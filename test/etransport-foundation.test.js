import test from 'node:test';
import assert from 'node:assert/strict';
import {listETransportNotices, normalizeETransportList} from '../src/etransport-foundation.js';

const token = 'synthetic_only.token-A';
const auth = {service:'anaf-etransport', enabled:true, environment:'test', tenantId:'cabinet-1',
  companyId:'firm-1', cui:'12345678', accessToken:token};
const request = {environment:'test', tenantId:'cabinet-1', companyId:'firm-1', cui:'12345678', days:30};
const row = {cod_decl:12345678, tip:'NOT', stare:'OK', sursa:'A', id_incarcare:'123456789012345678901',
  data_creare:'20261228220000', uit:'secret-uit', pc_cod:'private-party', tr_den:'private-name'};
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {
  status, headers:{'Content-Type':'application/json', ...headers}});
const call = (fetcher, req=request, authorization=auth) => listETransportNotices({authorization, request:req, fetcher});

test('exact test and production GET; defensively minimizes response', async () => {
  for (const environment of ['test','prod']) {
    let count=0;
    const value = await call((url, options) => {
      count++;
      assert.equal(url, 'https://api.anaf.ro/'+environment+'/ETRANSPORT/ws/v1/lista/30/12345678');
      assert.equal(options.method, 'GET');
      assert.equal(options.redirect, 'error');
      assert.equal(options.headers.Authorization,'Bearer '+token);
      assert.equal(options.headers.Accept,'application/json');
      assert.ok(options.signal instanceof AbortSignal);
      return json([row]);
    }, {...request,environment}, {...auth,environment});
    assert.equal(count,1);
    assert.deepEqual(value, {requestedDays:30, environment, verifiedLiveEnvelope:false, notices:[
      {type:'NOT',status:'OK',source:'A',createdAtSource:'20261228220000',uploadId:'123456789012345678901'}
    ]});
    for (const secret of [token,'private-party','private-name','secret-uit'])
      assert.ok(!JSON.stringify(value).includes(secret));
  }
});
test('wrong scope never sends network requests', async () => {
  let calls=0;
  const fetcher=()=>{calls++;return json([])};
  for (const req of [
    {...request,tenantId:'foreign'}, {...request,companyId:'foreign'}, {...request,cui:'87654321'},
    {...request,cui:'123/../../upload'}, {...request,environment:'prod'}, {...request,environment:'other'}
  ]) await assert.rejects(call(fetcher,req), /scope_not_authorized/);
  for (const changed of [
    {...auth,service:'anaf-efactura'}, {...auth,enabled:false}, {...auth,accessToken:'abc\r\ninjection'},
    {...auth,cui:'1234567890123'}, {...auth,tenantId:''}
  ]) await assert.rejects(call(fetcher,request,changed), /scope_not_authorized/);
  assert.equal(calls,0);
});
test('period bound requires integer 1–60, no implicit coercion', async () => {
  let calls=0;
  const fetcher=()=>{calls++;return json([])};
  for (const days of [0,61,1.2,'10',null]) await assert.rejects(call(fetcher,{...request,days}), /invalid_days/);
  assert.equal(calls,0);
  for(const days of [1,60]) assert.equal((await call(fetcher,{...request,days})).requestedDays,days);
  assert.equal(calls,2);
});
test('unknown wrapper, malformed and other-firm responses fail closed', async () => {
  await assert.rejects(call(()=>json({mesaje:[row]})), /unverified_envelope/);
  await assert.rejects(call(()=>json({error:token})), /unverified_envelope/);
  for (const altered of [
    {...row,cod_decl:'99999999'}, {...row,cod_decl:'RO12345678'}, {...row,tip:'UNKNOWN'},
    {...row,tip:'COR'}, {...row,stare:'pending'}, {...row,sursa:'x'}, {...row,data_creare:'arbitrary'},
    {...row,id_incarcare:'1/../upload'}, {...row,id_incarcare:9007199254740992}, {...row,id_incarcare:null}
  ]) await assert.rejects(call(()=>json([row,altered])), /unverified_row/);
  assert.deepEqual(normalizeETransportList([{...row,sursa:'I',id_incarcare:null,tip:'COR',stare:'ERR'}],request.cui),[
    {type:'COR',status:'ERR',source:'I',createdAtSource:'20261228220000',uploadId:null}
  ]);
});
test('redirect and non-success statuses do not expose underlying error bodies', async () => {
  for (const [status,code] of [[302,'provider_unavailable'],[401,'authorization_rejected'],
      [403,'authorization_rejected'],[429,'rate_limited'],[500,'provider_unavailable']]) {
    await assert.rejects(call(()=>json({secret:token},status)), error=>{
      assert.equal(error.code,code); assert.ok(!String(error).includes(token)); return true;
    });
  }
  await assert.rejects(call(()=>{throw new Error(token)}), error=>{
    assert.equal(error.code,'request_failed');assert.ok(!String(error).includes(token));return true;
  });
  const response=json([]);Object.defineProperty(response,'url',{value:'https://evil.invalid'});
  await assert.rejects(call(()=>response),/unexpected_redirect/);
  await assert.rejects(call(undefined),/transport_not_configured/);
});
test('bounded streamed body and row cap, strict JSON', async () => {
  await assert.rejects(call(()=>json([],200,{'Content-Length':String(512*1024+1)})),/unsupported_response/);
  const stream = new ReadableStream({start(controller) {
    controller.enqueue(new Uint8Array(512*1024+1));controller.close();
  }});
  await assert.rejects(call(()=>new Response(stream,{headers:{'Content-Type':'application/json'}})),/response_too_large/);
  await assert.rejects(call(()=>json(Array.from({length:501},()=>row))),/response_too_large/);
  await assert.rejects(call(()=>new Response(token,{headers:{'Content-Type':'text/html'}})),/unsupported_response/);
  await assert.rejects(call(()=>new Response(token,{headers:{'Content-Type':'application/json'}})),/invalid_json/);
});
