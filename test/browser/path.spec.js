// From a firm's row to its problem and back to the same row, month and place on the screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8194],['phone',SIZES.phone,8195]])test('month path on '+name,async t=>{
 const b=await openBrowser(t,{port,async prepare(cab,seed){const c=seed.clients.at(-1),x=await cab.DB.prepare("SELECT c.workspace_id AS ws,u.id AS me FROM clients c JOIN users u ON u.workspace_id=c.workspace_id AND u.role='accountant' WHERE c.id=? LIMIT 1").bind(c.id).first();
  await cab.DB.prepare("INSERT INTO bank_statements(id,workspace_id,client_id,user_id,account,name,format,signature,source,rows,row_count,date_from,date_to,credit,debit) VALUES('00000000-0000-4000-8000-0000000000b1',?,?,?,'RO00TEST','extras-decembrie','csv','x','x',?,1,'2026-12-01','2026-12-31',700,0)").bind(x.ws,c.id,x.me,JSON.stringify([{date:'2026-12-30',cents:700,description:'Încasare fără factură'}])).run()}}),page=await b.page('owner',size),firm=b.seed.clients.at(-1);
 await page.goto(b.origin+'/#cabinet');const month=page.getByLabel('Luna',{exact:true});await month.fill('2026-12');await month.blur();
 const path=page.getByRole('group',{name:'Luna la '+firm.name}),bank=path.getByRole('button',{name:/^Bancă/});await path.locator('[data-path$="|banca"][data-state=todo]').waitFor();
 assert.equal(await path.getByRole('button').count(),5);assert.equal(await page.locator('.mf-path [data-path$="|predare"] .nt-dot').count(),0);await b.noOverflow(page);await b.shot(page,'path-'+name);
 await bank.evaluate(e=>window.scrollBy(0,e.getBoundingClientRect().top-300));const before=await bank.evaluate(e=>e.getBoundingClientRect().top);
 await bank.click();await page.getByText('Încasare fără factură').waitFor();await b.noOverflow(page);
 // News that lands between finding the row and showing it redraws the list; the place must survive that.
 await page.evaluate(()=>{const real=window.requestAnimationFrame;window.requestAnimationFrame=f=>setTimeout(()=>real(f),900)});await page.route('**/api/notifications',async r=>{await new Promise(f=>setTimeout(f,500));await r.continue()});
 await page.getByRole('button',{name:'← Înapoi la '+firm.name+' · 12.2026'}).click();
 await page.waitForFunction(id=>document.activeElement?.dataset.path===id,firm.id+'|banca',{polling:100});assert.equal(await month.inputValue(),'2026-12');
 await page.waitForTimeout(300);const after=await bank.evaluate(e=>e.getBoundingClientRect().top);assert(Math.abs(after-before)<60,'row moved '+(after-before));
 await path.getByRole('button',{name:/^Declarații/}).click();await page.locator('.mf-pick').getByLabel('Firma',{exact:true}).waitFor();assert.equal(await page.locator('.mf-pick').getByLabel('Firma',{exact:true}).inputValue(),firm.id);assert.deepEqual(b.errors,[]);
});
