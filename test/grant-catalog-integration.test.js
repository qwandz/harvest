import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {getGrantCatalog} from '../src/public-intelligence.js';
import {catalogCards,guideCandidatesHTML} from '../src/intelligence-ui.js';
import {extractGrantGuideEvidence} from '../src/grant-guide-evidence.js';
const now=Date.parse('2026-12-28T12:00:00Z')/1000;
test('new catalogue caches independent source failures; open status ages to unknown, invalid filters denied',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('../migrations/0038_public_intelligence.sql',import.meta.url),'utf8')+';ALTER TABLE public_intelligence_cache ADD COLUMN reason TEXT;');
 const DB={prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args)}}}}};
 let calls=0;
 const fetcher=async url=>{calls++;if(url.includes('api.tech.ec.europa.eu'))return new Response(JSON.stringify({totalResults:1,pageNumber:1,pageSize:20,results:[{language:'en',url:'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/CALL',metadata:{language:['en'],type:['1'],status:['31094502'],identifier:['CALL'],title:['Test'],deadlineDate:['2027-01-31T11:00:00Z']}}]}));if(url.includes('afir.ro'))return new Response('<h2>Fonduri alocate sesiunilor active</h2><p>Momentan nu există nici o sesiune de depunere deschisă.</p>',{headers:{'content-type':'text/html'}});return new Response('failure',{status:503})};
 const first=await getGrantCatalog(DB,{now,fetcher});
 assert.equal(first.sources.length,3);assert.equal(first.sources[2].status,'ok');assert.equal(first.items[0].status,'open');assert.equal(calls,3);
 await getGrantCatalog(DB,{now:now+10,fetcher});assert.equal(calls,3);
 const stale=await getGrantCatalog(DB,{now:now+901,fetcher:async()=>new Response('failure',{status:503})});
 assert.equal(stale.items[0].status,'unknown');assert.equal(stale.sources[2].status,'cached');
 await assert.rejects(()=>getGrantCatalog(DB,{category:'client name',now,fetcher}));
 db.close();
});
test('catalogue separates unknown, escapes public source data and extracts literal candidates without mandatory claims',()=>{
 const data={sources:[],items:[{id:'x',title:'<script>bad</script>',status:'open',deadlines:['2027-01-01T13:00:00Z'],summary:'<img>'},{id:'y',title:'UNKNOWN ITEM',status:'unknown'}]};
 const html=catalogCards(data);assert.doesNotMatch(html,/<script>|<img>|UNKNOWN ITEM/);assert.match(html,/&lt;script&gt;/);assert.match(catalogCards(data,{visibility:'unknown'}),/UNKNOWN ITEM/);
 const result=extractGrantGuideEvidence('Documente: certificatul de înregistrare.');assert.match(guideCandidatesHTML(result),/Linia 1/);
});
