// A missing original is recovered from the second copy with one button.
import test from 'node:test';import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';import worker from '../../src/worker.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8227],['phone',SIZES.phone,8228]])test('recover an original on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size),c=b.cabinet;await worker.scheduled({cron:'*/15 5-23 * * *'},c.env);
 const d=await c.DB.prepare('SELECT object_key,client_id FROM documents ORDER BY id').first();await c.FILES.delete(d.object_key);
 await page.goto(b.origin+'/#view=recovery-integrity');await page.locator('[data-client]').first().selectOption(d.client_id);await page.getByText(/^A doua copie: (\d+) din \1 documente/).waitFor();
 await page.getByRole('button',{name:'Verifică originalele'}).click();await page.getByText('Lipsește din stocare').waitFor();await b.noOverflow(page);await b.shot(page,'copy-'+name);
 await page.getByRole('button',{name:'Recuperează din copie'}).click();await page.getByText('Niciun incident deschis.').waitFor();assert(await c.FILES.head(d.object_key));assert.deepEqual(b.errors,[]);
});
