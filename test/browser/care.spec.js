// Missing original, personal data and the 2FA reminder on a real phone screen.
import test from 'node:test';import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
test('owner finds a missing original, restores the identical file and sees held data',async t=>{
 const b=await openBrowser(t,{port:8151,prepare:async(cab,s)=>{await cab.FILES.delete((await cab.DB.prepare('SELECT object_key FROM documents WHERE id=?').bind(s.z).first()).object_key)}});
 for(const [name,size] of Object.entries(SIZES)){
  const page=await b.page('owner',size);await page.goto(b.origin+'/#cabinet');
  await page.getByText('Activează 2FA').first().waitFor();await b.shot(page,'nudge-'+name);
  await page.goto(b.origin+'/#view=recovery-integrity');
  const check=page.getByRole('button',{name:'Verifică originalele'});await check.waitFor();
  if(name==='phone'){
   await check.click();await page.locator('[data-incidents] li').waitFor();
   await page.locator('[data-personal] [data-close]').waitFor();await b.noOverflow(page);await b.shot(page,'care-phone');
   await page.locator('[data-restore]').setInputFiles({name:'gresit.png',mimeType:'image/png',buffer:Buffer.from([1,2])});
   await page.getByText('nu este identic').waitFor();
   await page.locator('[data-restore]:not([disabled])').setInputFiles({name:'z.png',mimeType:'image/png',buffer:Buffer.from(b.seed.png(1))});
   await page.getByText('Niciun incident deschis.').waitFor();
  }else{await page.locator('[data-personal] [data-close]').waitFor();
   const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Inventar pentru jurist'}).click()]);assert.equal(file.suggestedFilename(),'inventar-date-personale.html');
   await b.noOverflow(page);await b.shot(page,'care-desktop')}
 }
 assert.deepEqual(b.errors,[]);
});
