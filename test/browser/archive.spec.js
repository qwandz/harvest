// A document leaves the active folder, comes back, then a test file is deleted for good.
import test from 'node:test';import assert from 'node:assert/strict';import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8234],['phone',SIZES.phone,8235]])test('archive, restore and delete a document on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size),c=b.cabinet;
 const up=await b.seed.upload(b.seed.owner,b.seed.clients[0].id,b.seed.png(77),'poza-test.png','other');
 const row=()=>c.request('/documents/'+up.id,{cookie:b.seed.owner}).then(r=>r.status);
 await page.goto(b.origin+'/#view=documents');await page.locator('main,#app').first().waitFor();
 const open=()=>page.evaluate(id=>{const x=document.createElement('button');x.dataset.act='document-lifecycle:'+id;document.querySelector('#app').append(x);x.click();x.remove()},up.id);
 const list=()=>page.evaluate(()=>{const x=document.createElement('button');x.dataset.act='document-lifecycle-list';document.querySelector('#app').append(x);x.click();x.remove()});
 await page.waitForLoadState('networkidle');await open();const f=page.locator('#lifecycle-archive-form');await f.waitFor();await f.locator('[name=reason]').selectOption('test');await f.locator('[name=confirm]').check();await b.noOverflow(page);await f.locator('button[type=submit]').click();
 await page.getByText(/mutat în arhivă/).waitFor();assert.equal(await row(),404);
 await list();await page.getByText('Document de test').first().waitFor();await b.noOverflow(page);await page.locator('[data-lifecycle-restore]').first().click();const r=page.locator('#lifecycle-confirm');await r.locator('[name=confirm]').check();await r.locator('button[type=submit]').click();
 await page.getByText('Document restaurat.').waitFor();assert.equal(await row(),200);await page.getByText('Niciun act arhivat.').waitFor();
 await page.keyboard.press('Escape');await open();await f.waitFor();await f.locator('[name=reason]').selectOption('test');await f.locator('[name=confirm]').check();await f.locator('button[type=submit]').click();await f.waitFor({state:'detached'});await page.waitForLoadState('networkidle');
 await list();await page.locator('[data-lifecycle-purge]').first().click();await r.locator('[name=confirm]').check();await r.locator('[name=typed]').fill('STERGE DEFINITIV');await r.locator('button[type=submit]').click();
 await page.getByText('Document de test eliminat.').waitFor();assert.equal(await row(),404);assert.deepEqual(b.errors,[]);
});
