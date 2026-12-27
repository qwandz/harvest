import {test} from 'node:test';import assert from 'node:assert/strict';import {lookupCompany,ANAF_REGISTRY,parseSpvDateTime,SPV_MAX_DAYS} from '../src/anaf-registry.js';
test('ANAF public lookup uses only selected company identifier and look-up day', async()=>{const c=await lookupCompany('RO87654321',{date:'2026-12-26',fetcher:async(url,opt)=>{assert.equal(url,ANAF_REGISTRY);assert.deepEqual(JSON.parse(opt.body),[{cui:87654321,data:'2026-12-26'}]);return new Response(JSON.stringify({found:[{date_generale:{cui:87654321,denumire:'DEMO SRL',adresa:'Demo'},inregistrare_scop_Tva:{scpTVA:true},stare_inactiv:{statusInactivi:false}}]}))}});assert.equal(c.name,'DEMO SRL');assert.equal(c.vat,true);assert.equal(SPV_MAX_DAYS,60);assert.equal(parseSpvDateTime('202612261000').toISOString(),'2026-12-26T08:00:00.000Z')});
test('ANAF notFound JSON is distinct from outage or wrong endpoint',async()=>{
 const opts={date:'2026-12-27'};
 assert.equal(await lookupCompany('1234',{...opts,fetcher:async()=>new Response(JSON.stringify({found:[],notFound:[1234]}),{status:404})}),null);
 await assert.rejects(lookupCompany('1234',{...opts,fetcher:async()=>new Response('<html>not found</html>',{status:404})}),/JSON/);
 await assert.rejects(lookupCompany('1234',{...opts,fetcher:async()=>new Response('',{status:503})}),/HTTP 503/);
 await assert.rejects(lookupCompany('1234',{...opts,fetcher:async()=>{throw Error('private diagnostic')}}),e=>!e.message.includes('private diagnostic')&&e.message.includes('Conexiunea'));
});
test('ANAF request identifies Harvest and requests JSON',async()=>{
 await lookupCompany('1234',{date:'2026-12-27',fetcher:async(_,o)=>{assert.equal(o.headers.Accept,'application/json');assert.match(o.headers['User-Agent'],/Harvest Conta/);return new Response(JSON.stringify({found:[],notFound:[1234]}));}});
});
test('Cloudflare enables fail-closed redirect behavior for all upstream requests',async()=>{
 const {readFileSync}=await import('node:fs');
 const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
 assert.ok(config.compatibility_flags.includes('fetch_redirect_error'));
});
