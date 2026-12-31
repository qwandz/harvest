import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {BRIEFING_SOURCES} from '../src/briefing-sources.js';
import {ANAF_SOURCES,EU_FUNDING_API,GRANT_PAGE_SIZE,parseAnafRss,parseGrantResponse,getFiscalNews,getGrantPage} from '../src/public-intelligence.js';
const now=Date.parse('2026-12-27T12:00:00Z')/1000;
function newDB(){
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('../migrations/0038_public_intelligence.sql',import.meta.url),'utf8')+';ALTER TABLE public_intelligence_cache ADD COLUMN reason TEXT;');
 return [db,{prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args)}}}}}];
}
const newsItem=(title='Noutăți fiscale',url='https://static.anaf.ro/static/document.pdf',date='Sun, 20 Dec 2026 12:30:00 +0200')=>'<item><title>'+title+'</title><link>'+url+'</link><pubDate>'+date+'</pubDate></item>';
const rss=items=>'<?xml version="1.0"?><rss version="2.0"><channel><title>ANAF</title><pubDate>Sun, 27 Dec 2026 12:00:00 GMT</pubDate>'+items+'</channel></rss>';
const record=(id,date,type='1',status='31094502',url='https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/'+id)=>({url,metadata:{type:[type],status:[status],identifier:[id],title:['<b>Project</b> '+id],frameworkProgramme:['123'],deadlineDate:Array.isArray(date)?date:date?[date]:[],descriptionByte:['Ignored giant HTML']}});
const eu=(results)=>({totalResults:1232,results});
test('ANAF actual item dates, title cleanup, link filtering, RSS dedup and invalid XML',()=>{
 const items=parseAnafRss(rss(newsItem('ANAF &amp; fiscal')+newsItem('duplicate')+newsItem('foreign','https://anaf.ro.evil.test/fake')+newsItem('future','https://anaf.ro/future','Tue, 29 Dec 2026 00:00:00 GMT')),now);
 assert.deepEqual(items,[{id:'https://static.anaf.ro/static/document.pdf',title:'ANAF & fiscal',url:'https://static.anaf.ro/static/document.pdf',publishedAt:'2026-12-20T10:30:00.000Z'}]);
 assert.deepEqual(parseAnafRss(rss(''),now),[]);
 assert.deepEqual(parseAnafRss(rss('<item><title>Nu exista anunturi active, in acest moment. </title></item>'),now),[]);
 for(const input of [rss(newsItem('fake','javascript:alert(1)')),rss(newsItem('bad','https://anaf.ro/bad','Tue, 30 Feb 2026 12:30:00 GMT')),rss(newsItem()).replace('<rss','<!DOCTYPE rss><rss'),'<html>ANAF</html>'])assert.throws(()=>parseAnafRss(input,now));
});
test('Fiscal channels independently cached with honest fallback and duplicate links', async()=>{
 const [db,DB]=newDB();let calls=0;
 const fetcher=async(url,opts)=>{
  calls++;assert(ANAF_SOURCES.some(s=>s.url===url)||BRIEFING_SOURCES.some(s=>s.url===url));assert.equal(opts.redirect,'error');assert(!opts.headers.Authorization);
  return url.endsWith('comunicate')||url.endsWith('noutati')?new Response(rss(newsItem())):new Response('unavailable',{status:503});
 };
 const first=await getFiscalNews(DB,{fetcher,now});
 assert.deepEqual(first.items[0].channels.map(x=>x.id).sort(),['comunicate','noutati']);
 assert.equal(calls,10);assert.equal(first.items.length,1);assert.equal(first.sources.filter(x=>x.status==='ok').length,2);
 assert.equal(first.sources.filter(x=>x.status==='unavailable').length,8);
 await getFiscalNews(DB,{fetcher,now:now+10});assert.equal(calls,10);
 const bad=async()=>new Response('error',{status:503});
 const stale=await getFiscalNews(DB,{fetcher:bad,now:now+7201});
 assert.equal(stale.items.length,1);assert.equal(stale.sources.filter(x=>x.status==='cached').length,2);
 assert.equal(stale.sources[0].successAt,new Date(now*1000).toISOString());
 db.close();
});
test('briefing keeps exact recent publications after independent cache reads; funding news separate and no article content',async()=>{
 const [db,DB]=newDB();
 const boundary=new Date((now-14*86400)*1000).toISOString();
 const fetcher=async(url,opts)=>{
  assert.equal(opts.redirect,'error');assert.equal(opts.body,undefined);
  if(url===BRIEFING_SOURCES.find(s=>s.id==='cinea').url)return new Response(rss(newsItem('Horizon Europe funding call','https://cinea.ec.europa.eu/news/synthetic',boundary)+newsItem('Horizon Europe old call','https://cinea.ec.europa.eu/news/old','2026-12-01T00:00:00Z')));
  if(url===BRIEFING_SOURCES.find(s=>s.id==='taxud').url)return new Response(rss(newsItem('VAT proposal for a directive','https://taxation-customs.ec.europa.eu/news/proposal','2026-12-27T11:00:00Z')));
  if(url===ANAF_SOURCES[0].url)return new Response(rss(newsItem('ANAF fiscal','https://static.anaf.ro/static/document.pdf',boundary)+newsItem('ANAF stale','https://static.anaf.ro/static/old.pdf','2026-12-01T00:00:00Z')));
  return new Response('Unavailable',{status:503});
 };
 const first=await getFiscalNews(DB,{now,fetcher});assert.equal(first.items.length,3);
 assert.equal(first.items.filter(x=>x.topic==='funding').length,1);assert.equal(first.items.find(x=>x.sourceId==='taxud').type,'proposal');assert(first.sources.every(s=>!('items' in s)));
 assert.equal(first.since,boundary);assert.equal(first.windowDays,14);
 const cached=await getFiscalNews(DB,{now:now+1,fetcher:async()=>{throw Error('should not fetch before lease expires')}});
 assert.equal(cached.items.length,1);assert.equal(cached.items[0].sourceId,'taxud');
 const outage=await getFiscalNews(DB,{now:now+7201,fetcher:async()=>new Response('failure',{status:503})});assert.equal(outage.items.length,1);assert.equal(outage.sources.find(s=>s.id==='cinea').status,'cached');
 assert.deepEqual(parseAnafRss(rss(newsItem('ANAF old','https://static.anaf.ro/static/old.pdf','2026-12-01T00:00:00Z')),now),[]);
 db.close();
});
test('EU safe projections, explicit timestamps, stale and closed exclusion, absent deadline distinction',()=>{
 const rows=parseGrantResponse(eu([
  record('LIVE',['2026-12-24T10:00:00.000+0000','2027-02-03T23:59:00.000+0000']),
  record('PAST','2026-01-03T23:59:00.000+0000'),record('MISSING',null,'8','31094501'),
  record('CLOSED','2027-01-03T23:59:00.000+0000','1','31094503'),
  record('TENDER','2027-01-03T23:59:00.000+0000','2'),record('BAD','2027-01-03T23:59:00.000+0000','1','31094502','https://ec.europa.eu.fake.test/'),
  record('UNCLEAR','2027-02-30T23:59:00.000+0000')
 ]),now);
 assert.equal(rows.totalResults,1232);assert.deepEqual(rows.items.map(x=>x.id),['LIVE','MISSING','UNCLEAR']);
 assert.deepEqual(rows.items[0].deadlines,['2027-02-03T23:59:00.000Z']);
 assert.equal(rows.items[0].deadlineUncertain,false);
 assert.equal(rows.items[1].deadlineUncertain,true);
 assert.equal(rows.items[1].status,'forthcoming');
 assert.equal(rows.items[2].deadlineUncertain,true);
 assert(!('descriptionByte' in rows.items[0]));
 assert.throws(()=>parseGrantResponse({totalResults:'100',results:[]},now));
});
test('EU query bounded public categories, API shape, cache and expiry on stale read',async()=>{
 const [db,DB]=newDB();let count=0;
 const fetcher=async(url,opts)=>{
  count++;const u=new URL(url);assert.equal(u.origin+u.pathname,EU_FUNDING_API);
  assert.equal(u.searchParams.get('text'),'digitalisation');assert.equal(u.searchParams.get('pageNumber'),'2');
  assert.equal(u.searchParams.get('pageSize'),String(GRANT_PAGE_SIZE));
  assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');
  assert.deepEqual(JSON.parse(await opts.body.get('query').text()).bool.must,[{terms:{type:['1','8']}},{terms:{status:['31094501','31094502']}}]);
  assert.deepEqual(JSON.parse(await opts.body.get('languages').text()),['en']);
  return new Response(JSON.stringify(eu([record('SHORT','2026-12-27T12:20:00Z'),record('LONG','2027-02-03T23:59:00Z')])));
 };
 const params={category:'digital',page:2,now,fetcher};
 const result=await getGrantPage(DB,params);assert.equal(result.status,'ok');assert.equal(result.items.length,2);
 await getGrantPage(DB,{...params,now:now+10});assert.equal(count,1);
 const cached=await getGrantPage(DB,{...params,now:now+1201});assert.deepEqual(cached.items.map(x=>x.id),['LONG']);assert.equal(count,1);
 const bad=await getGrantPage(DB,{...params,now:now+3601,fetcher:async()=>new Response('outage',{status:503})});
 assert.equal(bad.status,'cached');assert.deepEqual(bad.items.map(x=>x.id),['LONG']);
 await assert.rejects(()=>getGrantPage(DB,{...params,category:'private client name'}));
 await assert.rejects(()=>getGrantPage(DB,{...params,page:101}));
 const no=await getGrantPage(DB,{...params,page:3,fetcher:async()=>new Response('outage',{status:503})});
 assert.equal(no.status,'unavailable');assert.equal(no.totalResults,null);
 db.close();
});
