// The month's margin opens down to its documents; a firm without the activity leaves the list.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8192],['phone',SIZES.phone,8193]])test('trade margin on '+name,async t=>{
 const b=await openBrowser(t,{port,async prepare(cab,seed){const c=seed.clients[0],x=await cab.DB.prepare("SELECT c.workspace_id AS ws,u.id AS me FROM clients c JOIN users u ON u.workspace_id=c.workspace_id AND u.role='accountant' WHERE c.id=? LIMIT 1").bind(c.id).first();
  const add=(n,number,data)=>cab.DB.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,name,kind,status,data,object_key,mime,sha256) VALUES(?,?,?,?,'upload',?,'invoice','approved',?,?,'application/xml',?)").bind('00000000-0000-4000-8000-00000000000'+n,x.ws,c.id,x.me,number,JSON.stringify({number,date:'2026-12-09',currency:'RON',vat:0,...data}),'k'+n,'s'+n).run();
  await add(1,'V 100',{net:1234567.89,total:1234567.89,seller:{cui:c.cui},buyer:{cui:'9'}});await add(2,'M 7',{net:500,total:500,seller:{cui:'9',name:'Depozit SRL'},buyer:{cui:c.cui},lines:[{account:'371',net:500}]})}}),page=await b.page('owner',size);
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 await page.evaluate(()=>{const x=document.createElement('button');x.dataset.act='nav:retail-tender-review';document.querySelector('#workflow-main').append(x);x.click()});
 const box=page.locator('section',{has:page.getByRole('heading',{name:'Marja lunii'})}).last();await box.getByLabel('Luna').fill('2026-12');await box.getByLabel('Firmă').selectOption(b.seed.clients[0].id);
 await box.getByText('1.234.567,89 lei').first().waitFor();await box.getByLabel('Stoc la început de lună').fill('1.000,00');await box.getByLabel('Stoc la sfârșit de lună').fill('700');await box.getByText('Costul mărfii vândute: 800,00 lei').waitFor();
 await box.getByText(/^Marfă și materiale ·/).click();await box.getByText('Depozit SRL').waitFor();await b.noOverflow(page);await b.shot(page,'trade-'+name);
 await page.getByText('Ce activitate are fiecare firmă').click();await page.getByLabel('Activitatea firmei').selectOption(b.seed.clients[1].id);await page.getByLabel('Producție').check();await page.getByRole('button',{name:'Salvează'}).first().click();
 await page.getByText('1 firmă nu apare aici').waitFor();assert.equal(await box.getByLabel('Firmă').locator('option[value="'+b.seed.clients[1].id+'"]').count(),0);assert.equal(await box.getByLabel('Firmă').locator('option[value="'+b.seed.clients[2].id+'"]').count(),1);
});
