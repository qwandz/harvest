// A pile of receipts handed over at the office, and the same camera in the client's portal.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
const args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'];
const shoot=async(cam,n)=>{await cam.getByRole('button',{name:'Fotografiază actul'}).click();await cam.getByText(n===1?'1 act fotografiat':n+' acte fotografiate').waitFor()};
for(const [name,size,port] of [['desktop',SIZES.desktop,8211],['phone',SIZES.phone,8212]])test('photographing a pile for one client on '+name,async t=>{
 const b=await openBrowser(t,{port,args}),page=await b.page('owner',size),firm=b.seed.clients[1];
 await page.goto(b.origin+'/#cabinet');await page.getByRole('button',{name:'Fotografiază acte'}).click();
 const f=page.locator('#upload-form');await f.waitFor();assert(await f.locator('[name=camera]').isDisabled(),'no photo before a client is chosen');
 await f.getByLabel('Firma').selectOption(firm.id);await b.noOverflow(page);await b.shot(page,'camera-start-'+name);
 await f.locator('.capture-choice').first().click();const cam=page.locator('dialog.cam');await cam.getByText(firm.name).waitFor();
 await shoot(cam,1);await shoot(cam,2);await cam.getByRole('button',{name:'Factură',exact:true}).click();await shoot(cam,3);await page.screenshot({path:(process.env.BROWSER_SHOTS||'/tmp')+'/camera-live-'+name+'.png'});
 await cam.getByRole('button',{name:'Șterge ultima'}).click();await cam.getByText('2 acte fotografiate').waitFor();await shoot(cam,3);
 await cam.getByRole('button',{name:'Gata'}).click();await cam.waitFor({state:'detached'});await f.getByText('3 documente pregătite').waitFor();await b.noOverflow(page);
 await page.locator('#capture-send').click();await page.getByRole('heading',{name:'Lot procesat'}).waitFor();
 const rows=(await b.cabinet.DB.prepare("SELECT client_id,kind,count(*) n FROM documents WHERE name LIKE 'poza-%' GROUP BY 1,2 ORDER BY 2").all()).results;
 assert.deepEqual(rows.map(r=>[r.client_id,r.kind,r.n]),[[firm.id,'invoice',1],[firm.id,'receipt',2]]);assert.deepEqual(b.errors,[]);
});
test('a client photographs several papers in one go on phone',async t=>{
 const b=await openBrowser(t,{port:8213,args}),page=await b.page('client',SIZES.phone);
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:'Trimite documente'}).waitFor();await page.locator('[data-act=client-camera]').first().click();
 const cam=page.locator('dialog.cam');await shoot(cam,1);await shoot(cam,2);await cam.getByRole('button',{name:'Gata'}).click();
 await page.getByRole('button',{name:/Trimite 2 documente/}).click();await page.locator('#capture-send').waitFor({state:'detached'});
 assert.equal((await b.cabinet.DB.prepare("SELECT count(*) n FROM documents WHERE name LIKE 'poza-%' AND kind='receipt'").first()).n,2);assert.deepEqual(b.errors,[]);
});
