// One firm, one month: answer once, fill in D300, sign and file outside, keep the index.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8160],['phone',SIZES.phone,8161]])test('declarations from questions to filing on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size);
 await page.goto(b.origin+'/#view=declaration-queue');await page.locator('.mf-pick').getByLabel('Firma',{exact:true}).selectOption({label:b.seed.clients[0].name});
 await page.locator('.mf-pick').getByLabel('Luna',{exact:true}).fill('2026-12');
 const pick=(label,v)=>page.getByLabel(label).selectOption(v);
 await pick('Este plătitoare de TVA?','Înregistrare normală');await pick('Are salariați?','Da');await pick('Lucrează cu firme din UE?','Nu');await pick('Cum se impozitează?','Microîntreprindere');await pick('Depune SAF-T?','Aplicabil');
 await page.getByRole('button',{name:'Salvează'}).click();await pick('Cât de des depune TVA?','Lunar');await page.getByRole('button',{name:'Salvează'}).click();
 const d300=page.locator('.mf-decl',{hasText:'D300'});await d300.waitFor();assert.equal(await page.locator('.mf-decl').count(),5);
 await b.noOverflow(page);await b.shot(page,'declarations-list-'+name);
 await d300.getByRole('button',{name:'Completează automat'}).click();
 for(const [l,v] of [['Adresa din registru','Str. Exemplu 1'],['Banca','BANCA DEMO'],['IBAN','RO49AAAA1B31007593840000'],['Cod CAEN','6920'],['Pro-rata TVA (%)','0'],['Nume declarant','Exemplu'],['Prenume declarant','Ana'],['Funcția','Administrator']])await d300.getByLabel(l,{exact:true}).fill(v);
 await d300.getByRole('button',{name:'Salvează'}).click();await d300.locator('.mf-table').waitFor();
 await d300.getByText('Neaprobată').waitFor();
 await d300.getByLabel(/neachitată din luna trecută/).fill('0');await d300.getByLabel(/negativă reportată/).fill('0');
 await b.noOverflow(page);await b.shot(page,'declarations-d300-'+name);
 await d300.getByLabel(/Am verificat sumele/).check();await d300.getByRole('button',{name:'Creează declarația'}).click();
 await d300.getByRole('button',{name:'Semnează și depune'}).click();await b.noOverflow(page);await b.shot(page,'declarations-file-'+name);
 const xml=await page.request.get(b.origin+await d300.getByRole('link',{name:'Descarcă fișierul'}).getAttribute('href'));assert.match(await xml.text(),/<declaratie300 /);
 await d300.getByLabel('Index de încărcare').fill('123456789');await d300.getByRole('button',{name:'Am depus'}).click();
 await d300.getByRole('button',{name:'Adaugă recipisa'}).waitFor();assert.deepEqual(b.errors,[]);
});
