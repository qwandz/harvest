import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {BNR_URL,parseBnr,getBnrRates} from '../src/bnr.js';
import worker from '../src/worker.js';
const sample=day=>`<?xml version="1.0" encoding="utf-8"?><DataSet xmlns="https://www.bnr.ro/xsd"><Header><Publisher>National Bank of Romania</Publisher><PublishingDate>${day}</PublishingDate><MessageType>DR</MessageType></Header><Body><Subject>Reference rates</Subject><OrigCurrency>RON</OrigCurrency><Cube date="${day}"><Rate currency="EUR">5.1234</Rate><Rate currency="GBP">6.2345</Rate><Rate currency="USD">4.5678</Rate><Rate currency="JPY" multiplier="100">3.0123</Rate></Cube></Body></DataSet>`;
const date='2026-12-24',today='2026-12-27',epoch=Date.parse(today+'T05:00:00Z')/1000;
const adapter=db=>({prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args)}}}}});
const newDB=()=>{const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));return db};
test('BNR exact dated decimal reference rates; weekend date retained; malformed XML rejected',()=>{
 const actual=parseBnr(sample(date),today);
 assert.deepEqual(actual,{day:date,rates:[{currency:'EUR',value:'5.1234'},{currency:'USD',value:'4.5678'},{currency:'GBP',value:'6.2345'}],source:BNR_URL});
 for(const s of [sample('2026-12-28'),sample('2026-02-30'),sample(date).replace('RON','USD'),sample(date).replace('5.1234','-5.1234'),sample(date).replace('currency="EUR"','currency="EUR" multiplier="100"'),sample(date).replace('currency="USD"','currency="GBP"'),sample(date).replace('Reference rates','<!DOCTYPE x>'),'<html>Not BNR</html>'])assert.throws(()=>parseBnr(s,today));
});
test('BNR shared cache refresh lock, exact date, failure and stale fallback',async()=>{
 const db=newDB(),DB=adapter(db);let requests=0;
 const fetcher=async(url,opts)=>{assert.equal(url,BNR_URL);assert.equal(opts.redirect,'error');assert(!opts.headers.Authorization);requests++;return new Response(sample(date))};
 const result=await getBnrRates(DB,{fetcher,now:epoch,today});assert.equal(result.status,'ok');assert.equal(result.day,date);
 assert.equal((await getBnrRates(DB,{fetcher,now:epoch+10,today})).day,date);assert.equal(requests,1);
 const bad=async()=>{requests++;return new Response('fail',{status:503})};
 const fallback=await getBnrRates(DB,{fetcher:bad,now:epoch+1801,today});assert.equal(fallback.status,'cached');assert.equal(fallback.day,date);
 await getBnrRates(DB,{fetcher:bad,now:epoch+1802,today});assert.equal(requests,2);
 const older=await getBnrRates(DB,{fetcher:async()=>new Response(sample('2026-12-23')),now:epoch+2402,today});assert.equal(older.day,date);assert.equal(older.status,'cached');
 const next=await getBnrRates(DB,{fetcher:async()=>new Response(sample('2026-12-28')),now:epoch+86400,today:'2026-12-28'});assert.equal(next.day,'2026-12-28');assert.equal(next.status,'ok');
 db.close();
 const db2=newDB(),DB2=adapter(db2);const unavailable=await getBnrRates(DB2,{fetcher:bad,now:epoch,today});assert.equal(unavailable.status,'unavailable');assert.deepEqual(unavailable.rates,[]);
 db2.close();
});
test('BNR API read-only, accountant authorization, pilot-safe shared public rates',async()=>{
 const db=newDB(),DB=adapter(db);const rates=parseBnr(sample(date),today);
 db.prepare("UPDATE bnr_rates_cache SET payload=?,refresh_after=?,state='ok' WHERE id=1").run(JSON.stringify(rates),Math.floor(Date.now()/1000)+3600);
 db.prepare("INSERT INTO workspaces(id,name,access_mode) VALUES('w','Demo','pilot')").run();
 db.prepare("INSERT INTO clients(id,workspace_id,name,cui) VALUES('c','w','Demo','12345678')").run();
 for(const [id,role,client,char] of [['a','accountant',null,'a'],['b','client','c','b']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash,username) VALUES(?,?,?,?,?,?,?,?)').run(id,'w',client,id+'@example.invalid',id,role,'unused',id+'test');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');
  db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 const req=char=>worker.fetch(new Request('https://demo.example/api/bnr/rates',{headers:char?{Cookie:'harvest_session='+char.repeat(64)}:{}}),{DB});
 assert.equal((await req()).status,401);assert.equal((await req('b')).status,403);
 const res=await req('a');assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');assert.deepEqual(await res.json(),{...rates,status:'ok'});db.close();
});
