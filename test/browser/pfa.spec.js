// Sole trader: confirm the regime, confirm each category, see that a withdrawal is not deductible.
import test from 'node:test';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8186],['phone',SIZES.phone,8187]])test('sole trader register on '+name,async t=>{
 const b=await openBrowser(t,{port,async prepare(cab,seed){const id=seed.clients[0].id,x=await cab.DB.prepare("SELECT c.workspace_id AS ws,u.id AS me FROM clients c JOIN users u ON u.workspace_id=c.workspace_id AND u.role='accountant' WHERE c.id=? LIMIT 1").bind(id).first(),run=(q,...v)=>cab.DB.prepare(q).bind(...v).run();
  await run("INSERT INTO client_profiles(workspace_id,client_id,legal_form,activity,caen,registration,vat_id,phone,address,source,revision) VALUES(?,?,'pfa','','','','','','','manual','r1')",x.ws,id);
  await run("INSERT INTO cash_workbooks(id,workspace_id,client_id,period,opening,revision,created_by) VALUES('b',?,?,'2026-12',0,'r',?)",x.ws,id,x.me);
  for(const [i,dir,sum,text,ref] of [[1,'in',100000,'Încasare servicii','F1'],[2,'out',30000,'Retragere titular',null]])await run("INSERT INTO cash_work_entries(id,book_id,ordinal,entry_date,direction,amount,description,reference,created_by,kind) VALUES(?,'b',?,'2026-12-02',?,?,?,?,?,'cash')",'e'+i,i,dir,sum,text,ref,x.me)}}),page=await b.page('owner',size);
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 await page.evaluate(()=>{const x=document.createElement('button');x.dataset.act='nav:cashbook';document.querySelector('#workflow-main').append(x);x.click()});
 const box=page.locator('#pfa-register-screen');await box.getByLabel('Luna').fill('2026-12');await box.getByLabel('Firmă').selectOption(b.seed.clients[0].id);
 await box.getByLabel('Regim în 2026').selectOption('real');await box.getByRole('button',{name:'Confirmă regimul'}).click();await box.getByText('2 operațiuni așteaptă categoria.').waitFor();
 await box.getByRole('button',{name:'Confirmă categoriile'}).click();await box.getByText('Nu sunt deductibile').waitFor();await box.locator('.mf-row',{hasText:'Diferența lunii'}).getByText('1.000,00 lei').waitFor();await b.noOverflow(page);await b.shot(page,'pfa-'+name);
});
