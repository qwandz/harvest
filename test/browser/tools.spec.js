// Tool pages: picking a firm with a tap opens it, nothing dead stays on screen, the explanation is short.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8252],['phone',SIZES.phone,8253]])test('simple tool pages on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size),firm=b.seed.clients[0];
 for(const [route,ready] of [['sales-rma','Nimic salvat încă.'],['cost-centres','Creează primul centru de cost.'],['stock-counts','Niciun inventar făcut.']]){
  await page.goto('about:blank');await page.goto(b.origin+'/#view='+route);
  const scope=page.locator('.tool-scope'),pick=scope.locator('select').first();await pick.waitFor();
  assert.equal(await scope.locator('.panelhead h2:visible').count(),0,route+': title said twice');
  await page.locator('#workflow-main h1:visible').first().click();await pick.selectOption(firm.id);
  await page.locator('#workflow-main').getByText(ready).first().waitFor();
  assert.equal(await page.locator('.tool-scope').getAttribute('class').then(c=>c.includes('is-open')),true);
  const long=await page.evaluate(()=>[...document.querySelectorAll('#workflow-main .tool-scope :is(p,.notice)')].filter(e=>e.checkVisibility()&&e.innerText.length>200).map(e=>e.innerText));assert.deepEqual(long,[]);
  await b.noOverflow(page);await b.shot(page,route+'-'+name);
 }
 // From the keyboard a choice alone must not open anything: the button does.
 await page.goto('about:blank');await page.goto(b.origin+'/#view=cost-centres');const pick=page.locator('.tool-scope select').first();await pick.waitFor();
 await page.keyboard.press('Tab');await pick.selectOption(firm.id);await page.waitForTimeout(400);assert.equal(await page.getByText('Creează primul centru de cost.').count(),0);
 await page.locator('.tool-scope').getByRole('button',{name:'Deschide luna'}).press('Enter');await page.getByText('Creează primul centru de cost.').waitFor();
 assert.deepEqual(b.errors,[]);
});
