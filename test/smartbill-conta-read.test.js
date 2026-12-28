import test from 'node:test';
import assert from 'node:assert/strict';
import {previewSmartBillContaAccount,previewSmartBillContaTransactions} from '../src/smartbill-conta-read.js';

const base='https://conta-api.smartbill.ro/conta/api';
const sample={username:'utilizator-fictiv',password:'parolă:fictivă',companyCui:'12345678',accountSymbol:'401'};
const jwt='ZmljdGl2.ZmljdGl2.ZmljdGl2';
const firm={id:2001,accCompanyId:1001,custCompanyId:2001,name:'Firmă fictivă',cif:'RO12345678'};
const another={id:2002,accCompanyId:1002,custCompanyId:2002,name:'Alte date confidențiale',cif:'87654321'};
const login=(companies=[firm,another])=>({jwt,jwtExpiryDate:'2027-01-27T10:00:00.000',companies,accCompanies:[{id:1001,cif:'22222222'}]});
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const rows=[{id:500,identifier:'401',name:'Furnizori',synthetic:true,hasAnalytics:true},{id:501,identifier:'401.00001',name:'Partener confidențial',synthetic:false,partnerCif:'98765432'}];
function mock(first=login(),second=rows){const calls=[];return {calls,fetcher:async (url,opts)=>{calls.push({url,opts});return response(calls.length===1?first:second)}}}
const expectedContext={accCompanyId:'1001',custCompanyId:'2001',id:'-1'};

test('one fresh login and one read-only synthetic account lookup, selected company only, no secret/ids/analytics returned',async()=>{
 const {calls,fetcher}=mock();
 const result=await previewSmartBillContaAccount(sample,{fetcher});
 assert.deepEqual(result,{kind:'account',found:true,accountSymbol:'401',hasAnalytics:true});
 assert.equal(calls.length,2);assert.equal(calls[0].url,base+'/login');
 assert.equal(calls[0].opts.headers.Authorization,'Basic '+Buffer.from(sample.username+':'+sample.password,'utf8').toString('base64'));
 assert.equal(calls[0].opts.body,undefined);assert.equal(calls[1].url,base+'/custAccounts/search');
 assert.equal(calls[1].opts.headers.Authorization,'Bearer '+jwt);
 assert.deepEqual(JSON.parse(calls[1].opts.body),{...expectedContext,filter:{type:'complete',query:'401'}});
 assert.ok(calls.every(c=>c.opts.method==='POST'&&c.opts.redirect==='error'&&c.opts.signal instanceof AbortSignal));
 assert.doesNotMatch(JSON.stringify(result),/confidențial|12345678|2001|1001|ZmljdGl2/);
});

test('reject missing, duplicate or mismatched authorizations before reading company data',async()=>{
 for(const companies of [[another],[firm,{...firm,accCompanyId:999}], [{...firm,custCompanyId:0}], [firm,{...another,accCompanyId:firm.accCompanyId,custCompanyId:firm.custCompanyId}], [{...firm,accCompanyId:9007199254740993}]]){
  const {calls,fetcher}=mock(login(companies));
  await assert.rejects(previewSmartBillContaAccount(sample,{fetcher}),/firma|Firm|nevalid/);assert.equal(calls.length,1);
 }
 const {calls,fetcher}=mock(login([another]));
 await assert.rejects(previewSmartBillContaAccount({...sample,companyCui:'22222222'},{fetcher}));assert.equal(calls.length,1);
});

test('no transport without explicit injection or invalid input; no arbitrary remote IDs accepted',async()=>{
 await assert.rejects(previewSmartBillContaAccount(sample),/explicit/);
 for(const bad of [{username:'x:y'},{password:'x\n'},{companyCui:'../abc'},{accountSymbol:'401.01'}]){
  const {calls,fetcher}=mock();await assert.rejects(previewSmartBillContaAccount({...sample,...bad},{fetcher}));assert.equal(calls.length,0);
 }
 const {calls,fetcher}=mock();
 await previewSmartBillContaAccount({...sample,accCompanyId:'666',custCompanyId:'777',url:'https://evil.invalid/'},{fetcher});
 assert.deepEqual(JSON.parse(calls[1].opts.body),{...expectedContext,filter:{type:'complete',query:'401'}});
});

test('unknown or ambiguous account safely distinguished from confirmed exact synthetic account',async()=>{
 assert.deepEqual(await previewSmartBillContaAccount(sample,mock(login(),[rows[1]])),{kind:'account',found:false,accountSymbol:'401'});
 for(const list of [[rows[0],rows[0]],[{...rows[0],synthetic:false}],[{...rows[0],id:0}],[{...rows[0],hasAnalytics:null}]]){
  await assert.rejects(previewSmartBillContaAccount(sample,mock(login(),list)),/nevalid/);
 }
});

test('HTTP 401 does not retry credentials; no server errors or secrets echo',async()=>{
 let n=0;
 await assert.rejects(previewSmartBillContaAccount(sample,{fetcher:async()=>++n===1?response(login()):response({jwt,password:sample.password},401)}),e=>e.httpStatus===401&&!e.message.includes(jwt)&&!e.message.includes(sample.password));assert.equal(n,2);
 await assert.rejects(previewSmartBillContaAccount(sample,{fetcher:async()=>{throw Error(sample.password)}}),e=>!e.message.includes(sample.password));
});

test('bounds invalid JSON, giant payloads and malformed token/expiry',async()=>{
 for(const fetcher of [async()=>new Response('not JSON',{headers:{'content-type':'application/json'}}),async()=>response({blob:'x'.repeat(500_001)}),async()=>response({...login(),jwt:'not token'}),async()=>response({...login(),jwtExpiryDate:'n/a'})]){
  await assert.rejects(previewSmartBillContaAccount(sample,{fetcher}),/nevalid/);
 }
});

const transaction={accountingDate:'2026-12-14T00:00:00.000',documentId:7000101,id:7500201,completed:true,documentTypeId:1,debitAccountIdentifier:'4111.00001',creditAccountIdentifier:'667',amountInNationalCurrencyProcessed:-50.05,isReversedNote:true,noteType:0,partnerName:'Nu returna',partnerIdentifier:'98765432'};
const page=(rows=[])=>({rows,pagination:{itemCount:rows.length,fetchCount:25,type:'KEYSET_BASED',endKey:rows.length?{empty:false,accountingDate:rows.at(-1).accountingDate,documentId:rows.at(-1).documentId,id:rows.at(-1).id}:{empty:true}}});
const period={...sample,from:'2026-12-01',to:'2026-12-31'};
test('transaction preview uses exact documented read query and bounded dates; raw source signs retained without personal or source IDs',async()=>{
 const {calls,fetcher}=mock(login(),page([transaction]));
 const result=await previewSmartBillContaTransactions(period,{fetcher});
 assert.equal(calls.length,2);assert.equal(calls[1].url,base+'/reporting/transactionsRegistry');
 const body=JSON.parse(calls[1].opts.body);
 assert.deepEqual([body.accCompanyId,body.custCompanyId,body.id],['1001','2001','-1']);
 assert.deepEqual(body.filter.dynamic.value,[{target:'accountingDate',type:'date_in_range',value:{start:'2026-12-01T00:00:00.000',startDate:'2026-12-01T00:00:00.000',end:'2026-12-31T23:59:59.999',endDate:'2026-12-31T23:59:59.999'}}]);
 assert.deepEqual(body.pagination,{fetchCount:25});
 assert.deepEqual(body.displayOptions.orderBy.map(x=>x.fieldName),['accountingDate','documentId','id']);
 assert.ok(!body.displayOptions.columns.some(s=>/partnerName|documentNumber|partnerIdentifier/.test(s)));
 assert.deepEqual(result,{kind:'transactions',from:period.from,to:period.to,pageLimit:25,pageFull:false,rows:[{day:'2026-12-14',completed:true,debitAccount:'4111.00001',creditAccount:'667',sourceAmountBani:-5005,isReversedNote:true,noteType:0,documentTypeId:1}]});
 assert.doesNotMatch(JSON.stringify(result),/Nu returna|98765432|7500201|7000101/);
});

test('full and empty first pages labelled, no automatic pagination',async()=>{
 let list=Array.from({length:25},(_,i)=>({...transaction,id:i+1}));
 const m=mock(login(),page(list));
 const full=await previewSmartBillContaTransactions(period,m);assert.equal(full.pageFull,true);assert.equal(full.rows.length,25);assert.equal(m.calls.length,2);
 const empty=await previewSmartBillContaTransactions(period,mock(login(),page()));assert.deepEqual(empty.rows,[]);assert.equal(empty.pageFull,false);
});

test('malformed totals, duplicates, cursor/order, out of range and overly wide intervals fail closed',async()=>{
 for(const p of [page([{...transaction,amountInNationalCurrencyProcessed:1.234}]),page([transaction,transaction]),page([{...transaction,accountingDate:'2026-11-14T00:00:00.000'}]),page([transaction,{...transaction,id:1}]),{...page([transaction]),pagination:{...page([transaction]).pagination,endKey:{empty:true}}},page([{...transaction,documentId:9007199254740993}])]){
  await assert.rejects(previewSmartBillContaTransactions(period,mock(login(),p)),/nevalid/);
 }
 for(const bad of [{from:'2026-11-01'},{to:'2026-12-32'},{from:'2027-01-01'}]){
  const m=mock();await assert.rejects(previewSmartBillContaTransactions({...period,...bad},m),/interval/);assert.equal(m.calls.length,0);
 }
});

test('JSON lexical amounts are checked before Number rounding, not after it',async()=>{
 const source=JSON.stringify(page([transaction]));
 for(const bad of ['-50.05000000000000000001','-50.050','-5.005e1','"-50.05"','null']){
  let calls=0;
  const fetcher=async()=>++calls===1?response(login()):new Response(source.replace('-50.05',bad),{headers:{'content-type':'application/json'}});
  await assert.rejects(previewSmartBillContaTransactions(period,{fetcher}),/nevalid/);
  assert.equal(calls,2);
 }
 let calls=0;
 const fetcher=async()=>++calls===1?response(login()):new Response(source.replace('-50.05','-50.00'),{headers:{'content-type':'application/json'}});
 const valid=await previewSmartBillContaTransactions(period,{fetcher});
 assert.equal(valid.rows[0].sourceAmountBani,-5000);
});
