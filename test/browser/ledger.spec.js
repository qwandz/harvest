// From a balance row to the account, then to the document; the file repeats the totals on screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openBrowser,SIZES} from './support.js';
const DOC='00000000-0000-4000-8000-000000000001';
for(const [name,size,port] of [['desktop',SIZES.desktop,8188],['phone',SIZES.phone,8189]])test('balance to document on '+name,async t=>{
 const b=await openBrowser(t,{port,async prepare(cab,seed){const client=seed.clients[0].id,x=await cab.DB.prepare("SELECT c.workspace_id AS ws,u.id AS me FROM clients c JOIN users u ON u.workspace_id=c.workspace_id AND u.role='accountant' WHERE c.id=? LIMIT 1").bind(client).first();
  await cab.DB.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,name,kind,status,data,object_key,mime,sha256) VALUES(?,?,?,?,'upload','bon.png','receipt','approved',?,'k','image/png','s')").bind(DOC,x.ws,client,x.me,JSON.stringify({number:'BON 7',date:'2026-12-09',currency:'RON',net:100,vat:21,total:121,seller:{name:'Papetărie SRL'}})).run();
  const account=async(code,n)=>(await cab.post('/work-accounts',{client,code,name:n,confirm:true},seed.owner,201)).account,a=await account('628','Servicii'),c=await account('401','Furnizori'),l=(k,side)=>({account_id:k.id,account_revision:k.revision,side,amount:'121,00'});
  const s=(await cab.json('/journal-drafts/source?client='+client+'&document='+DOC,{cookie:seed.owner})).source;
  await cab.post('/journal-drafts',{client,entry_date:'2026-12-09',description:'Papetărie',lines:[l(a,'debit'),l(c,'credit')],source:{document_id:DOC,revision:s.revision,digest:s.digest},confirm:true},seed.owner,201)}}),page=await b.page('owner',size);
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 await page.evaluate(()=>{const x=document.createElement('button');x.dataset.act='nav:draft-trial-balance';document.querySelector('#workflow-main').append(x);x.click()});
 await page.locator('#draft-ledger-period').fill('2026-12');await page.locator('#draft-ledger-client').selectOption(b.seed.clients[0].id);await page.getByRole('button',{name:'Calculează situația'}).click();
 const box=page.locator('#draft-ledger-balance'),wait=page.waitForEvent('download');await box.getByRole('button',{name:'Descarcă CSV de control'}).click();
 const csv=readFileSync(await (await wait).path(),'utf8');assert.match(csv,/"TOTAL CONTROL";"";"";"12100";"12100";"0"/);assert.match(csv,/Generat la/);assert.match(await box.innerText(),/121,00/);await b.noOverflow(page);
 await box.locator('.task-row',{hasText:'628 · Servicii'}).getByRole('button',{name:'Vezi pozițiile'}).click();
 const sheet=page.locator('#draft-ledger-activity');await sheet.getByText('2026-12-09 · 121,00 RON').waitFor();await b.noOverflow(page);await b.shot(page,'ledger-'+name);
 await sheet.getByRole('button',{name:'Deschide documentul'}).click();await page.getByText('BON 7').or(page.locator('input[value="BON 7"]')).first().waitFor();
});
