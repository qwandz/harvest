import test from 'node:test';import assert from 'node:assert/strict';
import {BRIEFING_SOURCES,parseBriefingRss,fetchBriefingSource} from '../src/briefing-sources.js';
import {BRIEFING_WINDOW_MS,isRecentBriefingItem,parseBriefingPublicationDate} from '../src/briefing-window.js';
const now=new Date('2026-12-28T12:00:00Z');
const feed=(items='')=>'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Synthetic official feed</title>'+items+'</channel></rss>';
const row=(path,date,title='Synthetic &amp; public',host='taxation-customs.ec.europa.eu')=>'<item><title>'+title+'</title><link>https://'+host+'/'+path+'</link><pubDate>'+date+'</pubDate><description>Private irrelevant article body</description></item>';
test('strict publication date and rolling fourteen-day inclusive boundary',()=>{
 assert.equal(BRIEFING_WINDOW_MS,1209600000);
 assert.equal(parseBriefingPublicationDate('Mon, 14 Dec 2026 13:00:00 +0100'),'2026-12-14T12:00:00.000Z');
 assert.equal(parseBriefingPublicationDate('2026-12-14T12:00:00Z'),'2026-12-14T12:00:00.000Z');
 assert.equal(parseBriefingPublicationDate('2026-12-14T12:00+02:00'),'2026-12-14T10:00:00.000Z');
 for(const v of ['2026-12-14','2026-12-14T12:00:00','Mon, 14 Dec 2026 12:00:00 CET','Tue, 14 Dec 2026 12:00:00 GMT','2026-02-30T12:00:00Z','2026-12-14T24:00:00Z','2026-12-14T12:00:00+14:01','2026-12-14T12:00:00.1234Z'])assert.equal(parseBriefingPublicationDate(v),null,v);
 assert(isRecentBriefingItem({publishedAt:'2026-12-14T12:00:00Z'},now));
 assert(!isRecentBriefingItem({publishedAt:'2026-12-14T11:59:59.999Z'},now));
 assert(isRecentBriefingItem({publishedAt:'2026-12-28T12:00:00Z'},now));
 assert(!isRecentBriefingItem({publishedAt:'2026-12-28T12:00:00.001Z'},now));
 assert(!isRecentBriefingItem({publishedAt:'2026-12-28'},now));
 assert(isRecentBriefingItem({publishedAt:'2026-12-14T12:00:00Z'},Math.floor(now.getTime()/1000)));
});
test('RSS projection keeps only metadata, official host, explicit timestamps and recent unique links',()=>{
 const items=parseBriefingRss(feed(
  row('same#old','Mon, 14 Dec 2026 13:00:00 +0100')+
  row('same#new','Sun, 27 Dec 2026 17:00:00 GMT','Latest &amp; correct')+
  row('boundary','2026-12-14T12:00:00Z')+
  row('old','2026-12-14T11:59:59.999Z')+
  row('future','2026-12-28T12:00:00.001Z')+
  row('unknown','2026-12-28')+
  row('evil','2026-12-27T12:00:00Z','Fake','taxation-customs.ec.europa.eu.evil.invalid')+
  row('secret?token=private','2026-12-27T12:00:00Z')
 ),'taxud',{now});
 assert.equal(items.length,2);
 assert.equal(items[0].url,'https://taxation-customs.ec.europa.eu/same');
 assert.equal(items[0].title,'Latest & correct');
 assert.equal(items[0].sourceId,'taxud');
 assert.deepEqual(Object.keys(items[0]).sort(),['id','publishedAt','sourceId','sourceTitle','title','url']);
 assert(!JSON.stringify(items).includes('article body'));
 assert.deepEqual(parseBriefingRss(feed(row('old','2026-12-14T11:59:59Z')),'taxud',{now}),[]);
 assert.deepEqual(parseBriefingRss(feed(),'taxud',{now}),[]);
 for(const xml of ['<!DOCTYPE rss [<!ENTITY x "bad">]>'+feed(),'<!ENTITY x "bad">'+feed(),'<rss><channel>',feed(row('unknown','2026-12-28')),feed('x'.repeat(512001))])assert.throws(()=>parseBriefingRss(xml,'taxud',{now}));
 assert.throws(()=>parseBriefingRss(feed(),'arbitrary',{now}));
});
test('fixed public RSS fetch, bounded bytes, failure isolation and no redirect',async()=>{
 assert.equal(BRIEFING_SOURCES.length,5);
 let calls=0;
 const fetcher=async(url,options)=>{
  calls++;assert.equal(url,'https://taxation-customs.ec.europa.eu/node/2/rss_en');assert.equal(options.redirect,'error');assert.equal(options.body,undefined);assert.equal(options.signal.aborted,false);
  return new Response(feed(row('ok','2026-12-27T12:00:00Z')));
 };
 const good=await fetchBriefingSource('taxud',{fetcher,now});assert.equal(good.status,'ok');assert.equal(good.items.length,1);assert.equal(good.checkedAt,now.toISOString());assert.match(good.licenseNote,/CC BY 4.0/);
 await assert.rejects(fetchBriefingSource('custom',{fetcher,now}));assert.equal(calls,1);
 for(const response of [()=>new Response('error',{status:500}),()=>new Response('oversize',{headers:{'Content-Length':'512001'}}),()=>new Response('x'.repeat(512001)),()=>new Response('<html>not RSS</html>')]){
  const bad=await fetchBriefingSource('taxud',{fetcher:async()=>response(),now});assert.equal(bad.status,'unavailable');assert.deepEqual(bad.items,[]);
 }
});
