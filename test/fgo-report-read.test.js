import test from 'node:test';
import assert from 'node:assert/strict';
import {previewFgoTrialBalance,previewFgoBankBalanceSummary} from '../src/fgo-report-read.js';

const now=new Date('2026-12-28T20:00:00Z'),serverTimestamp='2026-12-28T22:00:00+02:00';
const input={companyCui:'12345678',token:'fgo_api_v2.FICTIV_TEST',period:'2026-11',confirmRead:true};
const envelope=data=>({data,meta:{timestamp:serverTimestamp,trace:'do-not-expose'}});
const identity=(rights=['contabilitate:citire','solduri:citire'])=>JSON.stringify(envelope({drepturi:rights,expira_la:null}));
const response=(txt,status=200,headers={'content-type':'application/json'})=>new Response(txt,{status,headers});
const mock=(body,{first=identity(),status=200,headers}={})=>{const calls=[];return {now,calls,fetcher:async(url,opts)=>{calls.push({url,opts});return calls.length===1?response(first):response(body,status,headers)}}};
const trial='{"data":{"an":2026,"luna":11,"data_de_la":"2026-01-01","data_pana_la":"2026-11-30","conturi":[{"cont":"4111.001","denumire":"Nume privat","sold_initial_debit":1000.00,"sold_initial_credit":0.00,"rulaje_debitoare":500.01,"rulaje_creditoare":300.00,"sold_final_debit":1200.01,"sold_final_credit":null}]},"meta":{"timestamp":"'+serverTimestamp+'"}}';
const bank='{"data":{"numar_conturi":3,"actualizat_la":"2026-12-28T21:55:00.0000002+02:00","totaluri":[{"valuta":"RON","numar_conturi":2,"total_disponibil":99.99},{"valuta":"EUR","numar_conturi":1,"total_disponibil":1.00}],"conturi":[{"nume":"PRIVATE bank A","iban":"RO_FICTIVE_A","valuta":"RON","sold":100.01,"sursa":"open_banking","actualizat_la":"2026-12-28T21:55:00.0000001+02:00"},{"nume":"PRIVATE bank B","iban":"RO_FICTIVE_B","valuta":"RON","sold":-0.02,"sursa":"manual_sau_extras","actualizat_la":"2026-12-28T21:55:00.0000002+02:00"},{"nume":"PRIVATE EUR","iban":null,"valuta":"EUR","sold":1.00,"sursa":null,"actualizat_la":null}]},"meta":{"timestamp":"'+serverTimestamp+'"}}';

test('actual FGO trial balance uses company-bound identity and exact explicit period; raw lexical decimals, original interval, unknown currency',async()=>{
 const m=mock(trial);const r=await previewFgoTrialBalance(input,m);
 assert.equal(m.calls.length,2);
 assert.equal(m.calls[0].url,'https://api.fgo.ro/v2/identitate');
 assert.equal(m.calls[1].url,'https://api.fgo.ro/v2/balante/balanta-contabila?an=2026&luna=11');
 for(const {opts} of m.calls){assert.equal(opts.method,'GET');assert.equal(opts.headers['Fgo-Cod-Unic'],input.companyCui);assert.equal(opts.headers.Authorization,'Bearer '+input.token);assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store')}
 assert.equal(r.currency,null);assert.equal(r.currencyStatus,'not_in_provider_schema');assert.equal(r.from,'2026-01-01');assert.equal(r.to,'2026-11-30');
 assert.deepEqual(r.rows,[{account:'4111.001',sold_initial_debit:'1000.00',sold_initial_credit:'0.00',rulaje_debitoare:'500.01',rulaje_creditoare:'300.00',sold_final_debit:'1200.01',sold_final_credit:null}]);
 assert.doesNotMatch(JSON.stringify(r),/privat|FICTIV|12345678|do-not-expose/);
});

test('bank summary validates source group counts and exact decimal arithmetic, omits bank/IBAN names, freshness by currency retained',async()=>{
 const m=mock(bank);const r=await previewFgoBankBalanceSummary(input,m);
 assert.equal(m.calls[1].url,'https://api.fgo.ro/v2/solduri-conturi-bancare');
 assert.deepEqual(r,{source:'FGO',kind:'bank-balance-summary',status:'available',serverTimestamp,latestProviderUpdateAt:'2026-12-28T21:55:00.0000002+02:00',accountCount:3,unknownAccountIdentity:true,totals:[
 {currency:'RON',providerTotal:'99.99',accountCount:2,knownCurrencySumMatches:true,oldestKnownUpdateAt:'2026-12-28T21:55:00.0000001+02:00',latestKnownUpdateAt:'2026-12-28T21:55:00.0000002+02:00',missingUpdateCount:0,manualOrUnknownSourceCount:1},
 {currency:'EUR',providerTotal:'1.00',accountCount:1,knownCurrencySumMatches:true,oldestKnownUpdateAt:null,latestKnownUpdateAt:null,missingUpdateCount:1,manualOrUnknownSourceCount:1}
 ]});assert.doesNotMatch(JSON.stringify(r),/PRIVATE|FICTIV|RO_FICTIVE/);assert.ok(!Object.hasOwn(r,'total'));
});

test('explicit unknown currency is not combined with known denominations and no equivalence asserted',async()=>{
 const changed=bank.replaceAll('"EUR"','null');
 const r=await previewFgoBankBalanceSummary(input,mock(changed));
 assert.equal(r.totals[1].currency,null);assert.equal(r.totals[1].knownCurrencySumMatches,null);
});

test('missing exact scope, expired key or refused identity never invokes report',async()=>{
 for(const [fn,right] of [[previewFgoTrialBalance,'solduri:citire'],[previewFgoBankBalanceSummary,'contabilitate:citire']]){
  const m=mock(trial,{first:identity([right])});await assert.rejects(fn(input,m),/dreptul/);assert.equal(m.calls.length,1);
 }
 const m=mock(trial,{first:JSON.stringify(envelope({drepturi:['contabilitate:citire'],expira_la:'2026-12-28T19:59:59Z'}))});
 await assert.rejects(previewFgoTrialBalance(input,m),/expirată/);assert.equal(m.calls.length,1);
 let n=0;
 await assert.rejects(previewFgoTrialBalance(input,{now,fetcher:async()=>{n++;return response('private credentials',403)}}),e=>e.httpStatus===403&&!e.message.includes('credentials'));assert.equal(n,1);
});

test('invalid local period/firm or no explicit confirmation or transport stops before calls',async()=>{
 for(const bad of [{period:'2026-13'},{period:'../'},{companyCui:'RO12345678'},{token:'bad\nsecret'},{confirmRead:false}]){
  const m=mock(trial);await assert.rejects(previewFgoTrialBalance({...input,...bad},m));assert.equal(m.calls.length,0);
 }
 await assert.rejects(previewFgoTrialBalance(input,{now}));
});

test('provider refusal distinguishes missing plan/rights and rate limits; never retries or echoes server payload',async()=>{
 for(const status of [401,403,429,500,503]){
  const m=mock('PRIVATE supplier response',{status,headers:{'content-type':'application/problem+json','Retry-After':'10'}});
  await assert.rejects(previewFgoTrialBalance(input,m),e=>e.httpStatus===status&&e.retryAfterSeconds===10&&!e.message.includes('PRIVATE'));assert.equal(m.calls.length,2);
 }
});

test('exact lexical decimal validation rejects hidden extra precision, exponent and quoted values',async()=>{
 for(const bad of ['1000.0000000000000001','1000.000','1e3','1000','"1000.00"','99999999999999.99']){
  await assert.rejects(previewFgoTrialBalance(input,mock(trial.replace('1000.00',bad))),/nevalid/);
 }
 await assert.rejects(previewFgoBankBalanceSummary(input,mock(bank.replace('99.99','99.99000000000000001'))),/nevalid/);
});

test('mismatches, malformed or oversized response refuse rather than returning fake empty/zero',async()=>{
 for(const altered of [trial.replace('"luna":11','"luna":10'),trial.replace('2026-11-30','2026-11-31'),trial.replace('2026-11-30','2026-10-31'),trial.replace('"cont":"4111.001"','"cont":null'),trial.replace('"conturi":[','"conturi":['+Array(251).fill('{}').join(',')+','), 'x'.repeat(500001)]){
  await assert.rejects(previewFgoTrialBalance(input,mock(altered)),/nevalid/);
 }
 for(const altered of [bank.replace('"numar_conturi":3','"numar_conturi":4'),bank.replace('99.99','100.00'),bank.replaceAll('"EUR"','"RON"'),bank.replace('RO_FICTIVE_B','RO_FICTIVE_A'),bank.replace('"actualizat_la":"2026-12-28T21:55:00.0000002','"actualizat_la":"2026-12-28T21:55:00.0000001'),bank.replace('21:55:00.0000002','23:55:00.0000002')]){
  await assert.rejects(previewFgoBankBalanceSummary(input,mock(altered)),/nevalid/);
 }
});

test('known provider empty list distinguished from null/unknown',async()=>{
 const empty=JSON.stringify(envelope({an:null,luna:null,data_de_la:null,data_pana_la:null,conturi:[]}));
 const noBalance=await previewFgoTrialBalance(input,mock(empty));assert.equal(noBalance.status,'no_balance');assert.equal(noBalance.currency,null);
 await assert.rejects(previewFgoTrialBalance(input,mock(empty.replace('"conturi":[]','"conturi":null'))),/nevalid/);
 const noBank=JSON.stringify(envelope({numar_conturi:0,actualizat_la:null,totaluri:[],conturi:[]}));
 assert.equal((await previewFgoBankBalanceSummary(input,mock(noBank))).status,'no_accounts');
});
