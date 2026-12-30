// The number on the menu leads to the firm, then to its button, then to the work itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8164],['phone',SIZES.phone,8165]])test('notification trail on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size),firm=b.seed.clients[0];let filed=false;
 await page.route('**/api/notifications',async r=>{const x=await r.fetch(),j=await x.json();
  if(!filed){j.items.unshift({id:'due:f',group:'work',urgent:true,title:firm.name+' · D300 · 2026-12',text:'Scadent azi',route:'home',kind:'filing',work:'x',client:firm.id,month:'2026-12'});j.trail.unshift({route:'declaration-queue',act:'client-declarations',client:firm.id,name:firm.name,n:1,urgent:true,month:'2026-12'})}
  return r.fulfill({response:x,json:j})});
 await page.goto(b.origin+'/#cabinet');const next=page.locator('#next-step');await next.getByText('Urmează · urgent').waitFor();
 const menu=page.locator((name==='phone'?'.hc-dock':'.workspace-sidebar-nav')+' [data-trail=declaration-queue]'),row=page.locator('.mf-clients .mf-row',{hasText:firm.name});
 assert.equal(await menu.locator('.nt-dot').textContent(),'1');assert.match(await menu.getAttribute('aria-label'),/Declarații · 1 de văzut/);
 await row.getByRole('button',{name:/^Declarații/}).locator('.nt-dot').waitFor();await row.getByRole('button',{name:/^Documente/}).locator('.nt-dot').waitFor();
 await b.noOverflow(page);await b.shot(page,'trail-home-'+name);
 await menu.click();const path=page.locator('.nt-path');await path.getByRole('button',{name:new RegExp(firm.name)}).click();
 await page.locator('.mf-pick').getByLabel('Firma',{exact:true}).waitFor();assert.equal(await page.locator('.mf-pick').getByLabel('Firma',{exact:true}).inputValue(),firm.id);
 await b.noOverflow(page);await b.shot(page,'trail-declarations-'+name);
 filed=true;await page.goto(b.origin+'/#cabinet');await page.reload();await row.getByRole('button',{name:/^Documente/}).locator('.nt-dot').waitFor();
 assert.equal(await menu.locator('.nt-dot').count(),0);await next.getByRole('button',{name:'Deschide'}).click();
 await page.waitForFunction(()=>document.querySelector('.main')?.dataset.moduleView!=='home');assert.deepEqual(b.errors,[]);
});
