// Details open beside the list and leave the reader where they were; amounts look and copy the same everywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
const LONG='Întreprinderea Individuală Șerbănescu-Ștefănuță Construcții și Amenajări Târgoviște SRL';
for(const [name,size,port] of [['desktop',SIZES.desktop,8201],['phone',SIZES.phone,8202]])test('design rules on '+name,async t=>{
 const b=await openBrowser(t,{port,async prepare(cab,seed){const x=await cab.DB.prepare("SELECT workspace_id ws,id me FROM users WHERE role='accountant' LIMIT 1").first();
  for(let i=0;i<20;i++){const id='00000000-0000-4000-8000-0000000001'+String(i).padStart(2,'0');await cab.DB.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(id,x.ws,i?'Firma '+i+' SRL':LONG,String(30000000+i)).run();
   await cab.DB.prepare("INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,due_date,status,created_by) VALUES(?,?,?,'2026-12','Verifică balanța','2026-12-20','open',?)").bind('t'+i,x.ws,id,x.me).run()}
  const c=seed.clients[0];await cab.DB.prepare("INSERT INTO bank_statements(id,workspace_id,client_id,user_id,account,name,format,signature,source,rows,row_count,date_from,date_to,credit,debit) VALUES('00000000-0000-4000-8000-0000000000b1',?,?,?,'RO00TEST','extras','csv','x','x',?,2,'2026-12-01','2026-12-31',123456789,50000)").bind(x.ws,c.id,x.me,JSON.stringify([{date:'2026-12-30',cents:123456789,description:'Încasare'},{date:'2026-12-30',cents:-50000,description:'Plată'}])).run()}}),page=await b.page('owner',size);
 await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:b.origin});
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 await page.locator('.mf-path').nth(7).waitFor();assert.equal(await page.locator('.mf-path').count(),8);assert.equal(await page.locator('.mf-path').first().getAttribute('aria-label'),'Luna la '+b.seed.clients[0].name);
 const board=page.locator('#today-board');await board.locator('summary').first().click();const lines=board.locator('.hc-line:not(.hc-head)');await lines.nth(12).waitFor();
 const target=lines.nth(12).locator('[data-preview]');await target.scrollIntoViewIfNeeded();const y=await page.evaluate(()=>scrollY);assert(y>300);
 await target.click();const panel=board.locator('.hc-inspect[open]');await panel.waitFor();const box=await panel.boundingBox();if(name==='desktop')assert(box.x>900&&box.width<=430,'side panel');
 await b.shot(page,'design-panel-'+name);await panel.getByRole('button',{name:'Închide'}).click();await panel.waitFor({state:'detached'}).catch(()=>{});assert(Math.abs(await page.evaluate(()=>scrollY)-y)<3,'list moved');
 if(name==='phone'){const at=async s=>(await lines.nth(2).locator(s).boundingBox());assert((await at('[data-preview]')).x<(await at('.hc-date')).x);assert((await at('.hc-date')).y<=(await at('[data-work]')).y)}
 await b.noOverflow(page);
 // The same with a document opened from the month's list.
 const month=page.getByLabel('Luna',{exact:true});await month.fill('2026-12');await month.blur();const bank=page.locator('[data-path="'+b.seed.clients[0].id+'|banca"][data-state=todo]');await bank.click();
 const credit=page.locator('.amount',{hasText:/^1\.234\.567,89/}).last();await credit.waitFor();assert.match(await page.locator('.bank-controls .amount').last().textContent(),/^[-−]500,00/);
 await credit.click();await page.getByText('Sumă copiată: 1234567,89').waitFor();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'1234567,89');
 const font=await page.evaluate(async()=>{await document.fonts.ready;const w=t=>{const e=document.createElement('b');e.style.fontSize='40px';e.textContent=t;document.querySelector('.main').append(e);const n=e.getBoundingClientRect().width;e.remove();return n};return {title:getComputedStyle(document.querySelector('.main h1')).fontFamily,loaded:[...document.fonts].some(f=>f.family.includes('Fraunces')&&f.status==='loaded'),even:Math.abs(w('1111')-w('8888'))}});
 assert.match(font.title,/^"?Fraunces Variable/);assert(font.loaded);assert(font.even<.5,'figures differ in width: '+font.even);
 await b.noOverflow(page);await b.shot(page,'design-bank-'+name);assert.deepEqual(b.errors,[]);
});
