// The way through Harvest: one name per place, everyday tools first, a firm that opens on what is next.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8247],['phone',SIZES.phone,8248]])test('menu, tools, clients and one firm on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size),phone=name==='phone',firm=b.seed.clients[0];
 const look=async shot=>{await page.waitForLoadState('networkidle');await b.noOverflow(page);assert.deepEqual(await b.spills(page),[],shot);await b.shot(page,shot+'-'+name)};
 await page.goto(b.origin+'/#cabinet');await page.locator('.mf-steps,.mf-clients').first().waitFor();await look('flow-home');
 // The same names in the menu and on the page they open.
 const menu=phone?page.locator('#mobile-drawer'):page.locator('.workspace-sidebar-nav');
 if(phone){await page.locator('.hc-menu').click();await b.shot(page,'flow-menu-'+name);await page.locator('#mobile-drawer .close').click()}
 for(const [route,label] of [['documents','Acte'],['bank','Bancă'],['declaration-queue','Declarații'],['exports','Trimite în SAGA'],['hub','Mesaje'],['fiscal-news','Noutăți fiscale'],['connections','Conexiuni'],['clients','Clienți']]){
  const dock=page.locator('.hc-dock [data-act="nav:'+route+'"]');
  if(phone&&await dock.count())await dock.click();else{if(phone)await page.locator('.hc-menu').click();await menu.locator('[data-act="nav:'+route+'"]').click()}
  await page.waitForFunction(r=>document.querySelector('#workflow-main')?.dataset.moduleView===r,route);await page.waitForLoadState('networkidle');
  await page.waitForFunction(()=>[...document.querySelectorAll('#workflow-main h1')].some(h=>h.checkVisibility()));
  assert.deepEqual(await page.locator('#workflow-main h1').evaluateAll(x=>x.filter(h=>h.checkVisibility()).map(h=>h.textContent.trim())),[label]);
 }
 await look('flow-clients');
 await page.locator('#directory-query').fill('zzz');await page.locator('#directory-empty').waitFor();await page.locator('#directory-query').fill(firm.cui);
 await page.locator('.firm-open:visible').click();await page.locator('.firm-steps').waitFor();
 assert.equal(await page.locator('.firm-steps li').count(),5);assert.ok(await page.locator('.firm-steps .btn:not(.secondary)').count()<=1);await look('flow-firm');
 await b.openFolds(page);await look('flow-firm-open');
 await page.locator('.firm-steps button').first().click();await page.waitForFunction(()=>document.querySelector('#workflow-main').dataset.moduleView!=='clients');
 // Search: everyday tools before typing, then any word people use.
 await page.locator('[data-hc-search]').click();const box=page.locator('.hc-finder');await box.waitFor();assert.ok(await box.locator('.hc-results button').count()<=14);await b.shot(page,'flow-finder-'+name);
 await box.locator('input').fill('casa');await box.getByText('Numerar',{exact:true}).waitFor();await box.locator('input').fill('');await box.getByRole('button',{name:/^Toate instrumentele/}).click();
 await page.locator('.tool-group').first().waitFor();assert.equal(await page.locator('.tool-group').count(),12);await look('flow-tools');
 await page.locator('#all-tools-search').fill('bon');await page.getByText('Fotografiază acte',{exact:true}).first().waitFor();await look('flow-tools-search');
 assert.deepEqual(b.errors,[]);
});
