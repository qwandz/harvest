import test from 'node:test';import assert from 'node:assert/strict';
import {catalogDeadline,fetchGrantCatalogPage,parseGrantCatalogPage,refreshGrantCatalogItems} from '../src/grant-catalog-source.js';
import {GRANT_PAGE_SIZE} from '../src/intelligence-catalog.js';
const now=new Date('2027-04-20T12:00:00Z');
const row=(id,deadlines,extra={})=>({language:'en',url:'https://evil.invalid/',metadata:{identifier:[id],title:['Synthetic '+id],type:['1'],status:['31094502'],language:['en'],frameworkProgramme:['42'],deadlineDate:deadlines,...extra}});
const payload=(rows,total=rows.length,page=1)=>({totalResults:total,pageNumber:page,pageSize:GRANT_PAGE_SIZE,results:rows});
test('strict source date and timestamp parsing; midnight source dates are not submission times',()=>{
 assert.deepEqual(catalogDeadline('2027-04-21T00:00:00.000+0000'),{raw:'2027-04-21T00:00:00.000+0000',date:'2027-04-21',utc:null,timezone:'+00:00',precision:'date'});
 assert.equal(catalogDeadline('2027-04-21T17:00:00+0200').utc,'2027-04-21T15:00:00.000Z');
 for(const bad of ['2027-02-30T15:00:00Z','2027-04-21T24:00:00Z','2027-04-21T15:00:00','2027-04-21T15:00:00+14:01'])assert.equal(catalogDeadline(bad).precision,'unknown',bad);
 assert.equal(catalogDeadline('2027-04-21').precision,'date');
});
test('open English grant topic projection, stable IDs, source links and exact page completeness',()=>{
 const rows=[row('ABC-1',['2027-04-21T00:00:00.000+0000'],{descriptionByte:['<p>Source text &amp; evidence</p><script>do not show</script>']}),row('abc-1',[]),row('ABC-2',['2027-04-21T17:00:00+0200']),row('ABC-3',['2027-04-19']),row('ABC-4',['2027-04-20']),row('ABC-5',[]),row('ABC-6',[],{status:['31094501']}),row('ABC-7',[],{type:['2']}),row('ABC-8',[],{language:['ro']}),row('../bad',[])];
 const x=parseGrantCatalogPage(payload(rows),{now});
 assert.deepEqual(x.items.map(i=>i.id),['ABC-1','ABC-2','ABC-4','ABC-5']);
 assert.deepEqual(x.excluded,{nonOpen:3,invalid:1,duplicate:1,past:1});
 assert.equal(x.items[0].url,'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/ABC-1');
 assert.equal(x.items[0].summary,'Source text & evidence');assert.equal(x.items[0].summarySource,'descriptionByte');assert.equal(x.items[0].deadlineUncertain,true);assert.equal(x.items[0].deadline_utc,null);assert.equal(x.items[1].deadline_utc,'2027-04-21T15:00:00.000Z');assert.equal(x.items[2].deadlineState,'unknown');
 const refreshed=refreshGrantCatalogItems(x.items,new Date('2027-04-21T15:00:00Z'));assert.deepEqual(refreshed.map(i=>i.id),['ABC-1','ABC-5']);assert.equal(refreshed[0].deadlineState,'unknown');
 assert.throws(()=>parseGrantCatalogPage(payload(rows,100),{now}));assert.throws(()=>parseGrantCatalogPage(payload(rows),{page:2,now}));
 const p=parseGrantCatalogPage(payload(Array.from({length:20},(_,i)=>row('X-'+i,[])),21),{now});assert.equal(p.nextPage,2);
 assert.equal(parseGrantCatalogPage(payload([row('FINAL',[])],21,2),{page:2,now}).nextPage,null);
});
test('public fixed-category request multipart JSON and pagination only; provider failure rejects',async()=>{
 let requested=0;
 const fetcher=async(url,opts)=>{
  requested++;const u=new URL(url);assert.equal(u.origin,'https://api.tech.ec.europa.eu');assert.equal(u.searchParams.get('apiKey'),'SEDIA');assert.equal(u.searchParams.get('text'),'digitalisation');assert.equal(u.searchParams.get('pageNumber'),'2');assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');
  assert.equal(opts.body.get('query').type,'application/json');assert.deepEqual(JSON.parse(await opts.body.get('query').text()),{bool:{must:[{terms:{type:['1']}},{terms:{status:['31094502']}},{terms:{language:['en']}}]}});
  assert.deepEqual(JSON.parse(await opts.body.get('sort').text()),{field:'deadlineDate',order:'DESC'});
  return Response.json(payload([row('X',[])],21,2));
 };
 const p=await fetchGrantCatalogPage({category:'digital',page:2,fetcher,now});assert.equal(p.items.length,1);assert.equal(requested,1);
 await assert.rejects(fetchGrantCatalogPage({category:'private client',fetcher,now}));assert.equal(requested,1);
 await assert.rejects(fetchGrantCatalogPage({fetcher:async()=>new Response('unavailable',{status:503}),now}));
 await assert.rejects(fetchGrantCatalogPage({fetcher:async()=>new Response('too large',{headers:{'Content-Length':'4000001'}}),now}));
});
