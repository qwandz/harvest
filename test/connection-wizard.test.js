import test from 'node:test';
import assert from 'node:assert/strict';
import {cabinetConnectionState,validateAuthorizationUrl} from '../src/connection-wizard-ui.js';
import {authorizeUrl} from '../src/integrations.js';
const a={encryptionReady:true,configured:false,connected:false,callbackMatches:true},s={configured:true,state:'not_connected',connected:false};
test('cabinet setup never requires firm before saving application or WEB key',()=>{
 assert.match(cabinetConnectionState('anaf',a,[],'').text,/Client ID/);
 assert.match(cabinetConnectionState('saga',s,[],'').text,/cheia WEB/);
 assert.match(cabinetConnectionState('anaf',{...a,configured:true},[],'').text,/certificatul/);
 assert.match(cabinetConnectionState('anaf',{...a,configured:true,connected:true},[],'').text,/alege firma/);
 assert.match(cabinetConnectionState('anaf',{...a,configured:true,connected:true,callbackMatches:false},[],'').text,/Callback URL/);
});
test('stored credential or authorization does not claim firm access; status tied to selected CUI record',()=>{
 const status={...a,configured:true,connected:true},checks=[{provider:'anaf',client_id:'one',state:'verified'},{provider:'saga',client_id:'two',state:'verified'}];
 assert.equal(cabinetConnectionState('anaf',status,checks,'one').tone,'good');assert.equal(cabinetConnectionState('anaf',status,checks,'two').tone,'pending');
 assert.equal(cabinetConnectionState('saga',{...s,connected:true,state:'reauthorize'},checks,'two').tone,'failed');
 assert.equal(cabinetConnectionState('saga',{...s,connected:true,state:'ready'},checks,'two',true).tone,'neutral');
 assert.equal(cabinetConnectionState('anaf',{...status,encryptionReady:false},checks,'one').tone,'pending');
});
test('OAuth navigation permits only exact official endpoint and originating callback, no conflicting destination or missing state',()=>{
 const origin='https://harvest.example.invalid',raw=authorizeUrl({clientId:'dummy-app-id',redirectUri:origin+'/api/anaf/callback'},'synthetic-state');
 assert.equal(validateAuthorizationUrl(raw,origin),raw);
 for(const u of ['https://evil.example.invalid/anaf-oauth2/v1/authorize?state=x',raw.replace('logincert.anaf.ro','logincert.anaf.ro.evil.invalid'),raw.replace('https%3A%2F%2Fharvest.example.invalid','https%3A%2F%2Fevil.example.invalid'),raw.replace('&state=synthetic-state',''),raw+'#fragment',raw+'&redirect_uri=https%3A%2F%2Fevil.invalid',raw.replace('response_type=code','response_type=token')])assert.throws(()=>validateAuthorizationUrl(u,origin));
});

import {connectionOverviewRows} from '../src/connection-studio-ui.js';
test('connection overview omits disconnected providers, reports only saved access without overclaiming firm checks',()=>{
 assert.deepEqual(connectionOverviewRows({anaf:a,saga:s}),[]);
 const actual=connectionOverviewRows({anaf:{...a,configured:true,connected:true},saga:{...s,connected:true,state:'ready'},checks:[{provider:'anaf',client_id:'one',state:'verified'}],savedConnections:[{provider:'fgo',state:'configured',client_id:'one'},{provider:'sorted',state:'connected',client_id:'two',real_enabled:false}]});
 assert.deepEqual(actual.map(x=>x.family),['anaf','saga','provider-fgo','sorted']);
 assert.match(actual[0].detail,/1 firmă verificată/);assert.equal(actual[1].tag,'Cheie salvată');assert.equal(actual[1].tone,'pending');assert.match(actual[3].detail,/transfer real dezactivat/);
 assert.deepEqual(connectionOverviewRows({anaf:{...a,configured:true,connected:true},saga:{...s,connected:true},savedConnections:[{provider:'fgo',state:'verified'}],pilot:true}),[]);
});
test('ANAF diagnostic text uses allowlisted provider code and HTTP status only',async()=>{
 const {describeAnafAttempt}=await import('../src/anaf-auth-diagnostics.js');
 const x=describeAnafAttempt({stage:'failed',reason:'token_http',provider_error:'invalid_client',http_status:401,updated_at:'2026-12-29 22:00:00'});
 assert.match(x.title,/401.*invalid_client/);assert.match(x.message,/Client ID și Client Secret/);assert.equal(x.failed,true);
 const safe=describeAnafAttempt({stage:'failed',reason:'SECRET',provider_error:'<script>PRIVATE</script>',http_status:'TOKEN'});
 assert.doesNotMatch(JSON.stringify(safe),/SECRET|PRIVATE|TOKEN/);
 assert.equal(describeAnafAttempt({stage:'started',reason:'state_missing'}).failed,true);
});
