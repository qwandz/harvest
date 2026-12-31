// A new law reaches the accountant: on the news page and in the bell, explained in place.
import test from 'node:test';import assert from 'node:assert/strict';import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8236],['phone',SIZES.phone,8237]])test('verified laws on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size);await page.goto(b.origin+'/#view=fiscal-news');
 const box=page.locator('.law-watch');await box.waitFor();const first=box.locator('.law-item').first();await first.locator('summary').click();await first.getByText('Pe cine privește:').waitFor();assert.match(await first.locator('a').getAttribute('href'),/^https:\/\/static\.anaf\.ro\//);await b.noOverflow(page);await b.shot(page,'laws-'+name);
 assert.deepEqual(b.errors,[]);
});
