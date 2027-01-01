// From any screen to a link for the accountant: icon, ANAF, one button.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['phone',SIZES.phone,8272],['small',{...SIZES.phone,viewport:{width:320,height:640}},8273],['desktop',SIZES.desktop,8274]])test('connections are one tap away on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size);
 if(name==='small')await page.setViewportSize({width:320,height:640});
 await b.cabinet.post('/anaf/config',{client_id:'synthetic-client-id',client_secret:'synthetic-client-secret'},b.seed.owner);
 await page.goto(b.origin+'/#cabinet');await page.locator('.hc-plug').waitFor();await b.noOverflow(page);await b.shot(page,'conn-home-'+name);
 await page.locator('.hc-plug').click();
 const anaf=page.locator('.connection-tiles [data-connection-family=anaf]');await anaf.getByText('Lipsește certificatul').waitFor();
 await b.noOverflow(page);await b.shot(page,'conn-tiles-'+name);
 await anaf.click();await page.getByRole('button',{name:'Trimite link contabilului'}).click();
 await page.getByLabel('Link de autorizare pentru contabil').waitFor();await b.noOverflow(page);await b.shot(page,'conn-anaf-'+name);
 await page.getByRole('button',{name:'← Conexiuni'}).click();await anaf.getByText('Așteaptă contabilul').waitFor();
 assert.deepEqual(b.errors,[]);
});
