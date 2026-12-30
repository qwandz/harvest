import test from 'node:test';import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
test('operator reviews a changed form file and pauses a daily job',async t=>{
 const b=await openBrowser(t,{port:8153}),{DB}=b.cabinet;
 await DB.prepare("INSERT INTO anaf_form_watch(url,code,label,reviewed,observed,changed_at) VALUES('https://static.anaf.ro/x/D300_v12.pdf','D300','PDF · D300_v12.pdf','1','2',CURRENT_TIMESTAMP)").run();
 const phone=await b.page('owner',SIZES.phone);phone.on('dialog',d=>d.accept());
 await phone.goto(b.origin+'/#view=declaration-work');await phone.locator('[data-form-watch] .notice').waitFor({state:'attached'});
 await phone.goto(b.origin+'/#view=platform');await phone.getByRole('button',{name:'Am revizuit'}).waitFor();await b.noOverflow(phone);await b.shot(phone,'platform-phone');
 await phone.getByRole('button',{name:'Am revizuit'}).click();await phone.getByRole('button',{name:'Am revizuit'}).waitFor({state:'detached'});
 await phone.getByRole('button',{name:'Oprește',exact:true}).first().click();await phone.getByRole('button',{name:'Pornește',exact:true}).waitFor();
 assert.deepEqual(b.errors,[]);
});
