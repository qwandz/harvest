// A headline stays "Necesită lectură" until someone reads the source and writes what changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8204],['phone',SIZES.phone,8205]])test('law sheet on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size),at=new Date(Date.now()-3600000).toISOString(),item=(id,title,src,srcTitle)=>({id:'https://www.anaf.ro/'+id,url:'https://www.anaf.ro/'+id,title,topic:'fiscal',type:'other',relevant:true,publishedAt:at,sourceId:src,sourceTitle:srcTitle,channels:[{id:src,title:srcTitle}]});
 await page.route('**/api/fiscal-news',r=>r.fulfill({json:{items:[item('a','Modificări privind TVA','noutati','Noutăți ANAF'),item('b','Ghid privind contribuțiile sociale','ghiduri','Ghiduri ANAF')],sources:[{id:'noutati',title:'Noutăți ANAF',status:'ok',url:'https://www.anaf.ro/a',checkedAt:at,successAt:at},{id:'ghiduri',title:'Ghiduri ANAF',status:'cached',problem:'format',url:'https://www.anaf.ro/b',checkedAt:at,successAt:at}],truncated:false}}));
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 await page.evaluate(()=>{const x=document.createElement('button');x.dataset.act='nav:fiscal-news';document.querySelector('#workflow-main').append(x);x.click()});
 const cards=page.locator('.briefing-item');await cards.nth(1).waitFor();await page.locator('[data-channel]').selectOption('noutati');assert.equal(await cards.count(),1);await cards.getByText(/Necesită lectură/).waitFor();await b.noOverflow(page);
 await cards.getByRole('button',{name:'Ce se schimbă?'}).click();const f=page.locator('.modal form');await f.getByLabel('Ce fel de sursă este?').selectOption('published');
 await f.getByLabel(/^Actul/).fill('Legea 12/2027');await f.getByLabel(/^Monitorul Oficial, număr/).fill('10/2027');await f.getByLabel(/^Link Monitorul/).fill('https://monitoruloficial.ro/x');await f.getByLabel('Articolul').fill('art. 291');await f.getByLabel('Data publicării').fill('2027-01-05');await f.getByLabel('Se aplică din').fill('2027-02-01');
 await f.getByLabel('Cine este vizat').fill('Plătitori de TVA');await f.getByLabel('Ce este de făcut').fill('Verifică profilul firmei');await f.getByLabel('Am citit sursa').check();await b.noOverflow(page);await b.shot(page,'law-form-'+name);
 await f.getByRole('button',{name:'Salvează fișa'}).click();await cards.getByText(/Publicat oficial · se aplică din 01\.02\.2027/).waitFor();await b.noOverflow(page);await b.shot(page,'law-'+name);assert.deepEqual(b.errors,[]);
});
