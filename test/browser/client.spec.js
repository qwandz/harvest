// The client's main journey on a phone: open the portal, send a document, see it received.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openBrowser,SIZES} from './support.js';
test('client sends a document from the phone and sees it as received',async t=>{
 const b=await openBrowser(t,{port:8149}),page=await b.page('client',SIZES.phone);
 await page.goto(b.origin+'/#cabinet');const title=page.getByRole('heading',{name:'Trimite documente'});await title.waitFor();
 // Regression: this heading was dark on the dark green card.
 assert.equal(await title.evaluate(e=>getComputedStyle(e).color),'rgb(255, 253, 246)');
 await b.noOverflow(page);await b.shot(page,'client-home');
 const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Din telefon'}).click();
 await (await chooser).setFiles({name:'factura-noua.xml',mimeType:'application/xml',buffer:Buffer.concat([readFileSync(new URL('../sample-invoice.xml',import.meta.url)),Buffer.from('\n<!-- alt original -->')])});
 await page.getByLabel('Tipul actelor').selectOption('invoice');await b.noOverflow(page);await b.shot(page,'client-send');
 const sent=page.waitForResponse(r=>r.url().endsWith('/api/documents')&&r.request().method()==='POST');
 await page.locator('#capture-send').click();assert.equal((await sent).status(),201);
 await page.locator('#capture-send').waitFor({state:'detached'});await page.getByText('factura-noua.xml').first().waitFor({state:'attached'});await b.shot(page,'client-sent');
 assert.equal((await b.cabinet.DB.prepare("SELECT count(*) AS n FROM documents WHERE name='factura-noua.xml'").first()).n,1);
 for(const name of ['Acte','Mesaje','Firma','Acasă']){await page.locator('nav').getByRole('button',{name}).last().click();await page.waitForLoadState('networkidle');await b.noOverflow(page);await b.shot(page,'client-'+name)}
 assert.deepEqual(b.errors,[]);
});
