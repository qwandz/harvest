// The accountant marks an unreadable area; the client answers with a new photo from the first screen.
import test from 'node:test';import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';import {accountingDay} from '../../src/workflow.js';
const month=accountingDay().slice(0,7);
test('one correction travels from the review screen to the client phone and back',async t=>{
 const b=await openBrowser(t,{port:8157}),{DB,FILES}=b.cabinet;
 const owner=await b.page('owner',SIZES.desktop);await owner.setContent('<body style="background:#fff;font:40px sans-serif"><h1>RAPORT Z 0042</h1><p>TOTAL 123,45</p>');
 const bytes=await owner.screenshot({clip:{x:0,y:0,width:600,height:600}}),fresh=await owner.screenshot({clip:{x:0,y:0,width:620,height:620}});
 const doc=await DB.prepare("SELECT id,object_key,client_id FROM documents WHERE kind='z' LIMIT 1").first();
 await FILES.put(doc.object_key,bytes);await DB.prepare("UPDATE documents SET name='raport-z.png',mime='image/png',status='review',intake_period=? WHERE id=?").bind(month,doc.id).run();
 await owner.goto(b.origin+'/#view=documents');await owner.locator('[data-act="review:'+doc.id+'"]').first().click();
 await owner.getByRole('button',{name:'Solicită corectură'}).click();
 const photo=owner.locator('.correction-photo');await photo.waitFor();const box=await photo.boundingBox();
 await photo.hover({position:{x:20,y:box.height*.55}});await owner.mouse.down();await owner.mouse.move(box.x+box.width-10,box.y+box.height-15,{steps:4});await owner.mouse.up();
 await owner.getByText('Zona marcată va fi văzută de client.').waitFor();
 await owner.getByLabel('Ce trebuie corectat?').fill('Totalul nu se vede');await owner.getByLabel('Confirm comunicarea').check();
 await b.shot(owner,'correction-mark');await owner.locator('#client-correction-form button.btn').last().click();await owner.locator('#client-correction-form').waitFor({state:'detached'});
 assert.ok(JSON.parse((await DB.prepare('SELECT area FROM document_corrections WHERE document_id=?').bind(doc.id).first()).area).y>.4);
 const phone=await b.page('client',SIZES.phone);await phone.goto(b.origin+'/#cabinet');
 // Everything the client needs is above the fold and above the bottom bar.
 for(const name of ['Fotografiază','Din telefon','Trimite o poză nouă','Mesaje cu contabilul']){const x=await phone.getByRole('button',{name}).first().boundingBox();assert.ok(x&&x.y+x.height<=778,name+' '+JSON.stringify(x))}
 await b.noOverflow(phone);await b.shot(phone,'correction-home');
 // Work is collected a month later: what was asked for last month stays one tap away when the month changes.
 const [y,m]=month.split('-').map(Number);await phone.clock.setFixedTime(new Date(Date.UTC(y,m,3,9)));await phone.reload();
 await phone.locator('[data-act="client-month:'+month+'"]').click();await phone.locator('.client-fix-card').waitFor();await b.noOverflow(phone);await b.shot(phone,'correction-last-month');
 await phone.getByRole('button',{name:'Trimite o poză nouă'}).first().click();await phone.locator('.correction-mark').waitFor();await b.shot(phone,'correction-reply');
 await phone.locator('#client-replace-form [name=file]').setInputFiles({name:'raport-clar.png',mimeType:'image/png',buffer:fresh});
 const sent=phone.waitForResponse(r=>r.url().endsWith('/api/documents')&&r.request().method()==='POST');await phone.getByRole('button',{name:'Trimite documentul'}).click();assert.equal((await sent).status(),201);
 await phone.locator('#client-replace-form').waitFor({state:'detached'});await phone.locator('.client-fix-card').waitFor({state:'detached'});
 assert.deepEqual(b.errors,[]);
});
