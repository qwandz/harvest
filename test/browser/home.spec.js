// The front page: the main tasks first, photographing papers biggest, one firm never taking over the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8219],['phone',SIZES.phone,8220]])test('main tasks on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size);await page.goto(b.origin+'/#cabinet');
 const tasks=page.locator('.home-tasks'),box=async n=>(await tasks.getByRole('button',{name:n}).boundingBox());await page.locator('.mf-clients .mf-row').first().waitFor();
 const photo=await box('Fotografiază acte'),docs=await box('Verifică actele');assert(photo.width*photo.height>docs.width*docs.height*1.3);assert(photo.y+photo.height<size.height,'visible without scrolling');
 await page.locator('#next-step').getByText('Urmează').waitFor();assert((await page.locator('#next-step').boundingBox()).y>docs.y);await b.noOverflow(page);assert.match(await page.locator('#home-hello').innerText(),/^Bună (dimineața|ziua|seara), Exemplu!\s+\p{L}+, \d{1,2} \p{L}+ 20\d\d$/u);await b.shot(page,'home-'+name);
 await tasks.getByRole('button',{name:'Cere acte'}).click();await page.locator('.mf-papers').waitFor();
 for(const [n,view] of [['Fotografiază acte','document-intake'],['Verifică actele','documents'],['Declarații','declaration-queue'],['Bancă','bank'],['Mesaje','hub']]){
  await page.goto(b.origin+'/#cabinet');await page.reload();await tasks.getByRole('button',{name:n}).click();await page.waitForFunction(v=>document.querySelector('.main')?.dataset.moduleView===v,view)}
 assert.deepEqual(b.errors,[]);
});
