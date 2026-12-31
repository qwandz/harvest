// Asset sheet from the empty register to a sale and the comparison with the trial balance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8172],['phone',SIZES.phone,8173]])test('fixed asset sheet on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size),[a,c]=b.seed.clients;
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 const status=await page.evaluate(async client=>(await fetch('/api/work-assets/create',{method:'POST',headers:{'Content-Type':'application/json','X-Harvest':'1'},body:JSON.stringify({client,code:'U-1',name:'Utilaj sintetic',kind:'equipment',confirm:true})})).status,a.id);assert.equal(status,201);
 await page.evaluate(()=>{const x=document.createElement('button');x.dataset.act='nav:asset-depreciation';x.id='go';document.querySelector('#workflow-main').append(x);x.click()});
 const box=page.locator('#asset-books-screen');await box.getByLabel('Situația la').fill('2027-06');
 // A slow answer for the first firm must not replace the second firm's screen.
 let slow=true;await page.route('**/api/asset-books?*',async r=>{if(slow&&r.request().url().includes(a.id)){slow=false;await new Promise(f=>setTimeout(f,1200))}await r.continue().catch(()=>{})});
 await box.getByLabel('Firmă').selectOption(a.id);await box.getByLabel('Firmă').selectOption(c.id);await box.getByText('Firma nu are bunuri.').waitFor();await page.waitForTimeout(1500);assert.equal(await box.getByText('Utilaj sintetic').count(),0);
 await box.getByLabel('Firmă').selectOption(a.id);await box.getByRole('button',{name:'Completează fișa'}).click();
 await box.getByLabel('Pus în funcțiune').fill('2026-01-20');await box.getByLabel('Tip').selectOption('technology');await box.getByLabel('Valoare de intrare, lei').fill('12000');await box.getByLabel('Durata contabilă, luni').fill('24');await box.getByLabel('Cont bun').fill('2131');await box.getByLabel('Cont amortizare').fill('2813');
 assert.equal(await box.getByLabel('Valoare fiscală, lei').inputValue(),'12000');await b.noOverflow(page);await b.shot(page,'asset-form-'+name);
 await box.getByRole('button',{name:'Salvează fișa'}).click();await box.getByText(/În amortizare · contabil 3\.500,00 lei/).waitFor();
 await box.getByText('Compară cu balanța').click();await box.getByLabel('Balanța').fill('2131;12.000,00;0\n2813;0;8.500,00');await box.getByRole('button',{name:'Compară'}).click();await box.getByText('Fișele coincid cu balanța.').waitFor();
 await box.getByRole('button',{name:'Fișa'}).click();await box.getByRole('button',{name:'Adaugă eveniment'}).click();await box.getByLabel('Eveniment').selectOption('sell');await box.getByLabel('Data',{exact:true}).fill('2026-12-10');await box.getByLabel('Preț fără TVA, lei').fill('5000');await box.getByRole('button',{name:'Salvează fișa'}).click();
 await box.getByText(/Vânzare 10\.12\.2026 · valoare rămasă 6\.500,00 lei · pierdere 1\.500,00 lei/).waitFor();await b.noOverflow(page);await b.shot(page,'asset-sold-'+name);
});
