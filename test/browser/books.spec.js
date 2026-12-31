// Who keeps the official books: one question, one answer, and the month's costs with their source.
import test from 'node:test';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8184],['phone',SIZES.phone,8185]])test('official books on '+name,async t=>{
 const b=await openBrowser(t,{port,async prepare(cab,seed){const ws=await cab.DB.prepare("SELECT c.workspace_id,u.id AS me FROM clients c JOIN users u ON u.workspace_id=c.workspace_id AND u.role='accountant' WHERE c.id=? LIMIT 1").bind(seed.clients[0].id).first();
  await cab.DB.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,name,kind,status,data,object_key,mime,sha256) VALUES('00000000-0000-4000-8000-000000000001',?,?,?,'upload','bon.png','receipt','approved',?,'k','image/png','s')").bind(ws.workspace_id,seed.clients[0].id,ws.me,JSON.stringify({number:'BON 7',date:'2026-12-09',currency:'RON',net:100,vat:21,total:121,seller:{name:'Papetărie SRL'}})).run()}}),page=await b.page('owner',size);
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 await page.evaluate(()=>{const x=document.createElement('button');x.dataset.act='nav:management';document.querySelector('#workflow-main').append(x);x.click()});
 const box=page.locator('#firm-books-screen');await box.getByLabel('Luna').fill('2026-12');await box.getByLabel('Firmă').selectOption(b.seed.clients[0].id);
 await box.getByText('100,00 lei · 1 poziție').waitFor();await box.getByLabel('Începând cu').fill('2026-01');await box.getByRole('button',{name:'Salvează'}).click();
 await box.getByText('Registrul oficial: SAGA C, din 2026-01.').waitFor();await b.noOverflow(page);await b.shot(page,'books-'+name);
});
