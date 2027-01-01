// The path the public page promises: visitor, free account, first firm, first request.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8225],['phone',SIZES.phone,8226]])test('visitor to first request on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page(null,size);await page.goto(b.origin+'/');
 const tour=page.locator('[data-tour]');await tour.scrollIntoViewIfNeeded();await page.locator('.tour.is-playing').waitFor();await page.locator('[data-tour-step="1"][aria-current]').waitFor({state:'attached'});await b.noOverflow(page);if(process.env.BROWSER_SHOTS){await page.waitForTimeout(2300);await page.screenshot({path:process.env.BROWSER_SHOTS+'/tour-'+name+'.png'})}await page.locator('[data-tour-step="3"]').click();await page.getByRole('button',{name:'Pornește'}).waitFor();assert.equal(await page.locator('.tour-shot.is-on img').getAttribute('src'),'/ecrane/saga.webp');assert(await page.locator('.tour-shot.is-on img').evaluate(async i=>{await i.decode();return i.naturalWidth===640}));await page.getByText('Ce merge cu programele tale.').waitFor();await page.emulateMedia({reducedMotion:'reduce'});await page.reload();await page.locator('#compatibilitate').waitFor();await b.noOverflow(page);await b.shot(page,'public-'+name);
 await page.getByRole('link',{name:'Creează cont gratuit'}).first().click();await page.locator('[data-signup-next]').click();
 for(const [k,v] of [['workspace','Cabinet Vizitator'],['name','Vizitator Demo'],['username','vizitator'],['password','parola-sintetica-42'],['password_confirmation','parola-sintetica-42']])await page.locator('#signup-form [name="'+k+'"]').fill(v);
 await page.locator('[name="pilot_ack"]').check();await b.noOverflow(page);await page.getByRole('button',{name:'Creează cont gratuit'}).click();
 await page.getByRole('button',{name:'Adaugă firma'}).waitFor();await b.shot(page,'first-home-'+name);
 await page.getByRole('button',{name:'Adaugă firma'}).click();await page.locator('form [name="cui"]').fill('12345674');await page.locator('form [name="name"]').fill('Prima Firma SRL');await b.noOverflow(page);await page.getByRole('button',{name:'Salvează clientul'}).click();await page.getByText('Clienții mei · 1').waitFor();
 // Nobody can be asked before having an account, so the invitation is right there.
 await page.locator('.home-tasks').getByText('Cere acte',{exact:true}).click();await page.getByRole('button',{name:'Invită clientul · Prima Firma SRL'}).click();await b.noOverflow(page);await b.shot(page,'first-invite-'+name);
 await page.getByRole('button',{name:/Generează/}).click();const link=await page.locator('[data-link]').first().getAttribute('data-link');
 const client=await b.page(null,SIZES.phone);await client.goto(link);for(const [k,v] of [['name','Client Demo'],['username','clientnou'],['password','parola-client-4242']])await client.locator('form [name="'+k+'"]').fill(v);await b.noOverflow(client);await client.getByRole('button',{name:/Activează contul/}).click();await client.getByText('Prima Firma SRL').first().waitFor();
 // Back in the cabinet the same button now sends the first request, and the client sees it.
 await page.goto(b.origin+'/#cabinet');await page.reload();await page.locator('.home-tasks').getByText('Cere acte',{exact:true}).click();await page.getByLabel('Bonuri · Prima Firma SRL',{exact:true}).check();await page.getByLabel('Confirm firmele și mesajul').check();await b.noOverflow(page);await b.shot(page,'first-request-'+name);
 await page.getByRole('button',{name:'Trimite la 1 firmă'}).click();await page.getByText('Trimis la 1 firmă.').waitFor();
 await client.reload();const owed=client.locator('[data-act^="client-month:"]'),now=client.getByText('Contabilul așteaptă un act');await owed.or(now).first().waitFor();if(!await now.count()){await b.shot(client,'client-other-month-'+name);await owed.first().click()}await now.waitFor();await client.getByText(/^Bonuri/).first().waitFor();await b.noOverflow(client);await b.shot(client,'client-request-'+name);
 const asked=await b.cabinet.DB.prepare("SELECT count(*) n FROM workflow_tasks t JOIN clients c ON c.id=t.client_id WHERE c.name='Prima Firma SRL' AND t.kind='receipt'").first();assert.equal(asked.n,1);assert.deepEqual(b.errors,[]);
});
