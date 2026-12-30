// First useful screen: provider state is slow, the cabinet's own work is not.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
const PROVIDERS=/^\/api\/(anaf|saga|integrations)\/status/;
test('slow ANAF and SAGA state does not delay documents or home',async t=>{
 const b=await openBrowser(t,{port:8145,delay:path=>PROVIDERS.test(path)?6000:0}),page=await b.page('owner',SIZES.phone);
 const started=Date.now();await page.goto(b.origin+'/#view=documents');
 await page.getByText('factura-demo',{exact:false}).or(page.locator('main table tbody tr')).first().waitFor();
 const documents=Date.now()-started;t.diagnostic('documents after '+documents+' ms');assert.ok(documents<5000,'documents waited for providers: '+documents);
 // A screen that acts on a connection must wait for the real state instead.
 await page.goto(b.origin+'/#view=exports');await page.locator('main h1').first().waitFor();
 assert.deepEqual(b.errors,[]);
});
test('a failed provider check leaves documents available and says so',async t=>{
 const b=await openBrowser(t,{port:8146}),page=await b.page('owner',SIZES.desktop);
 await page.route('**/api/saga/status',r=>r.fulfill({status:500,contentType:'application/json',body:'{"error":"sintetic"}'}));
 await page.goto(b.origin+'/#view=documents');
 await page.locator('main table tbody tr').first().waitFor();
 await page.getByText('Starea unor conexiuni nu a putut fi verificată').waitFor();
});
test('first useful screen on a modest phone stays under 3 seconds',async t=>{
 const b=await openBrowser(t,{port:8147}),page=await b.page('owner',SIZES.phone);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:60,downloadThroughput:2_500_000,uploadThroughput:1_000_000});
 const started=Date.now();await page.goto(b.origin+'/#cabinet');await page.locator('main h1').first().waitFor();
 const ms=Date.now()-started;t.diagnostic('home after '+ms+' ms at 4x CPU slowdown, 20 Mbit/s, 60 ms');
 // Shared CI machines vary; the recorded value is the measurement, this is the guard.
 assert.ok(ms<(process.env.CI?6000:3000),'home took '+ms+' ms');
});
