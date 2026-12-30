// The month for all firms on one screen: decide, approve, hand over, without opening another page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openBrowser,SIZES} from './support.js';
const xml=readFileSync(new URL('../sample-invoice.xml',import.meta.url),'utf8');
for(const [name,size,port] of [['desktop',SIZES.desktop,8158],['phone',SIZES.phone,8159]])test('month flow, clients and notifications on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size);
 if(name==='desktop')await page.addInitScript(()=>{window.showDirectoryPicker=()=>navigator.storage.getDirectory()});
 await page.goto(b.origin+'/#cabinet');await page.locator('.mf-steps').waitFor();
 const month=xml.match(/<cbc:IssueDate>(\d{4}-\d\d)/)[1];
 await page.getByLabel('Luna',{exact:true}).fill(month);await page.getByLabel('Luna',{exact:true}).blur();
 await page.locator('.mf-body[data-step=teach] form').waitFor();
 await b.noOverflow(page);await b.shot(page,'month-teach-'+name);
 for(const c of b.seed.clients)await page.locator('.mf-clients').getByText(c.name,{exact:true}).waitFor();
 await page.locator('.mf-rule input').first().fill('628');await page.locator('.mf-rule button').first().click();
 await page.locator('.mf-body[data-step=clean]').waitFor();await b.shot(page,'month-clean-'+name);
 await page.getByLabel('Confirm facturile de mai sus').check();await page.getByRole('button',{name:/^Aprobă/}).click();
 await page.locator('.mf-body[data-step=ready]').waitFor();
 if(name==='desktop'){await page.getByRole('button',{name:'Alege folderul SAGA'}).click();await page.getByRole('button',{name:'Schimbă folderul'}).waitFor()}
 await page.getByLabel('Confirm predarea').check();await page.getByRole('button',{name:name==='desktop'?/^Pune în folderul SAGA/:/^Pregătește fișierele/}).click();
 await page.getByRole('link',{name:'Descarcă XML'}).waitFor();await b.noOverflow(page);await b.shot(page,'month-done-'+name);
 if(name==='desktop'){
  const saved=await page.evaluate(async()=>{const root=await navigator.storage.getDirectory(),out=[];for await(const d of root.values())for await(const f of d.values())out.push([d.name,f.name,await (await f.getFile()).text()]);return out});
  assert.equal(saved.length,1);assert.equal(saved[0][0],'87654321 DEMO CLIENT SRL');assert.match(saved[0][1],/\.xml$/);
  const original=await page.request.get(b.origin+await page.getByRole('link',{name:'Descarcă XML'}).getAttribute('href'));assert.equal(saved[0][2],await original.text());
 }
 await page.locator('.nt-bell:visible').click();await page.locator('.nt-panel .nt-row').first().waitFor();
 await b.noOverflow(page);await page.waitForTimeout(300);await b.shot(page,'month-bell-'+name);
 await page.keyboard.press('Escape');await page.locator('.nt-panel').waitFor({state:'detached'});
 assert.deepEqual(b.errors,[]);
});
