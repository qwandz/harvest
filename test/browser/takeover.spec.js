// Take over a firm: a gap is named, then fixed, saved, approved and closed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
import {good} from '../takeover-sample.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8178],['phone',SIZES.phone,8179]])test('firm takeover on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size);
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 await page.evaluate(()=>{const x=document.createElement('button');x.dataset.act='nav:harvest-migration';document.querySelector('#workflow-main').append(x);x.click()});
 const box=page.locator('#takeover-screen');await box.getByLabel('Firmă').selectOption(b.seed.clients[0].id);
 await box.getByLabel('Ultima lună închisă').fill(good.period);await box.getByLabel(/Total debitor/).fill(good.control);await box.getByLabel('Balanța',{exact:true}).fill(good.balance);
 await box.getByLabel('Solduri pe parteneri: alege fișierul CSV').setInputFiles({name:'parteneri.csv',mimeType:'text/csv',buffer:Buffer.from(good.partners)});
 await box.getByLabel('Documente neachitate (dacă există)').fill(good.open.replace(';;700',';;650'));await box.getByLabel('Mijloace fixe (dacă există)').fill(good.assets);
 await box.getByRole('button',{name:'Verifică totalurile'}).click();await box.getByText('Documente neachitate, Furnizor').waitFor();await box.getByText('−50,00 lei').waitFor();await b.noOverflow(page);await b.shot(page,'takeover-gap-'+name);
 await box.getByLabel('Documente neachitate (dacă există)').fill(good.open);assert.equal(await box.getByRole('button',{name:'Salvează ciorna'}).count(),0,'edited data must be checked again');
 await box.getByRole('button',{name:'Verifică totalurile'}).click();await box.getByText('Toate totalurile coincid.').waitFor();await box.getByRole('button',{name:'Salvează ciorna'}).click();
 await box.getByRole('button',{name:'Aprobă preluarea'}).click();await box.getByRole('heading',{name:/Aprobată · închisă până la 2026-11/}).waitFor();assert.equal(await box.getByRole('button',{name:'Verifică totalurile'}).count(),0);await b.noOverflow(page);await b.shot(page,'takeover-'+name);
});
