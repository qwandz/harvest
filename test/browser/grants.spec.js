// Funding: what the guide says on the card, a new guide that clears only what changed, and filing kept apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
import {emptyGrantStudio,calculateGrantStudio} from '../../src/grant-studio-model.js';
const url='https://ec.europa.eu/apel-1';
for(const [name,size,port] of [['desktop',SIZES.desktop,8223],['phone',SIZES.phone,8224]])test('funding on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size),c=b.cabinet,firm=b.seed.clients[0].id;
 await page.route('**/api/grant-catalog?*',r=>r.fulfill({json:{items:[{id:'DIGITAL-1',title:'Digitalizarea firmelor mici',url,status:'open',programme:'Digital',sourceTitle:'Comisia Europeană',deadlines:['2027-01-15T16:00:00Z'],summary:'Rezumat'}],sources:[{id:'x',title:'Sursă',status:'ok',url:'https://ec.europa.eu/'}],totalResults:1,pageSize:20}}));
 await page.goto(b.origin+'/#cabinet');await page.locator('.home-tasks').waitFor();
 const go=async()=>{if(name==='phone'){await page.locator('.hc-menu').click();await page.locator('#mobile-drawer [data-act="nav:grant-finder"]').first().click()}else await page.locator('.workspace-sidebar-nav [data-act="nav:grant-finder"]').click()};await go();await page.getByRole('button',{name:'Caută în toate apelurile publice'}).click();
 const card=page.locator('.grant-discovery-card',{hasText:'Digitalizarea'});await card.getByText('Ghidul nu a fost citit încă în cabinet').waitFor();await card.getByRole('button',{name:'Fișa apelului'}).click();
 const f=page.locator('[data-call-sheet] form');for(const [k,v] of [['Linkul ghidului','https://ec.europa.eu/ghid.pdf'],['Versiunea sau data ghidului','2.0'],['Coduri CAEN eligibile, opțional','6201, 6202'],['Cofinanțarea firmei, opțional','30%'],['Termenul de depunere, cu oră','2027-01-15T17:00']])await f.getByLabel(k).fill(v);
 await f.getByLabel('Fusul orar din ghid').selectOption('Europe/Brussels');await b.noOverflow(page);await b.shot(page,'grant-sheet-'+name);await f.getByLabel('Am citit ghidul, nu doar anunțul').check();await f.getByRole('button',{name:'Salvează fișa'}).click();
 await card.getByText(/ora Bruxelles.*ora României/).waitFor();await card.getByText('6201, 6202').waitFor();await b.noOverflow(page);await b.shot(page,'grant-card-'+name);
 // A saved draft whose guide changes.
 const u=await c.DB.prepare("SELECT id,workspace_id w FROM users WHERE username='contabil'").first(),srev=crypto.randomUUID(),d=emptyGrantStudio();
 await c.json('/grant-reviews/create',{method:'POST',body:{client:firm,title:'Digitalizare',source_url:url,deadline:null,confirm:true},cookie:b.seed.owner,code:201});const {id,revision:rev}=await c.DB.prepare('SELECT id,revision FROM grant_reviews').first();
 Object.assign(d.budget.guide,{url,version:'1',rateBps:7000,rateReference:'p. 3',vatRule:'eligible',vatReference:'p. 5'});d.budget.lines=[{id:'l1',label:'Laptopuri',netCents:500000,vatCents:105000,eligibility:'eligible',reference:'p. 9',evidenceReferences:[]}];
 await c.DB.prepare("INSERT INTO grant_studio(review_id,workspace_id,client_id,review_revision,revision,data,evidence,created_by,changed_by) VALUES(?,?,?,?,?,?,'[]',?,?)").bind(id,u.w,firm,rev,srev,JSON.stringify(d),u.id,u.id).run();
 const open=async()=>{await page.goto(b.origin+'/#cabinet');await page.reload();await page.locator('.home-tasks').waitFor();await go();await page.getByRole('button',{name:'Caută în toate apelurile publice'}).click();await page.locator('.grant-mode-card',{hasText:'Dosare de'}).click();await page.locator('[data-act^="grant-studio-open:"]').first().evaluate(x=>x.click());await page.locator('.grant-studio').waitFor()};
 await open();const box=page.locator('[data-gs-new-guide]');await box.locator('summary').click();await box.getByLabel('Versiunea nouă').fill('2');await box.getByLabel('Procentul de sprijin').check();await box.getByRole('button',{name:'Trec la ghidul nou'}).click();
 assert.equal(await page.locator('[data-gs-path="budget.guide.rateBps"]').inputValue(),'');assert.equal(await page.locator('[data-gs-path="budget.guide.vatReference"]').inputValue(),'p. 5');assert.equal(await page.locator('[data-gs-path="budget.guide.version"]').inputValue(),'2');await b.noOverflow(page);
 // Prepared is not filed: the confirmation is a separate step with its own number.
 await c.DB.prepare('UPDATE grant_studio SET frozen=?,revision=? WHERE review_id=?').bind(JSON.stringify({frozen_revision:srev,review:{id,title:'Digitalizare',source_url:url,revision:rev},readiness:calculateGrantStudio(d),evidence:[]}),crypto.randomUUID(),id).run();
 page.on('dialog',x=>x.accept());await open();await page.locator('[data-gs-act="stage:final"]').first().click();await page.getByText('Dosar pregătit, nedepus.').waitFor();
 await page.getByLabel('Data depunerii').fill('2026-12-01');await page.getByLabel('Portalul sau instituția').fill('MySMIS');await page.getByLabel('Numărul de înregistrare').fill('123/2026');await page.getByLabel('Am în mână confirmarea primită').check();await page.getByRole('button',{name:'Consemnează depunerea'}).click();
 await page.getByText('Depus la 01.12.2026 · MySMIS · nr. 123/2026').waitFor();await b.noOverflow(page);await b.shot(page,'grant-filed-'+name);assert.deepEqual(b.errors,[]);
});
