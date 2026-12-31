// Every screen with a firm picker: A, B, A while B answers late. B's answer carries a marker that must never reach A's screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
import {WORKSPACE_SECTIONS} from '../../src/workspace-navigation.js';
const MARK='RASPUNS-TARZIU-FIRMA-B',routes=WORKSPACE_SECTIONS.flatMap(g=>g.items.map(i=>i[0])),SHARDS=3;
for(let n=0;n<SHARDS;n++)test('fast firm switching, part '+(n+1),{timeout:170000},async t=>{
 const b=await openBrowser(t,{port:8180+n}),page=await b.page('owner',SIZES.desktop),[A,,B]=b.seed.clients,done=[],wrong=[];let late=false,asked=false,open=0;
 page.on('request',r=>{if(r.url().includes('/api/'))open++});for(const e of ['requestfinished','requestfailed'])page.on(e,r=>{if(r.url().includes('/api/'))open--});
 const idle=async()=>{let quiet=0;for(let i=0;i<60&&quiet<3;i++){await page.waitForTimeout(40);quiet=open?0:quiet+1}};
 await page.route('**/api/**',async r=>{if(late&&r.request().method()==='GET'&&r.request().url().includes(B.id)){asked=true;await new Promise(f=>setTimeout(f,500));return r.fulfill({status:409,json:{error:MARK}}).catch(()=>{})}await r.continue().catch(()=>{})});
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 const pick=()=>page.locator('main select:visible, #workflow-main select:visible').filter({has:page.locator('option[value="'+A.id+'"]')}).first();
 const text=()=>page.evaluate(()=>document.querySelector('#workflow-main').innerText.replace(/\s+/g,' '));
 for(const route of routes.filter((_,i)=>i%SHARDS===n)){
  await page.evaluate(p=>{document.querySelector('#toast').textContent='';const x=document.createElement('button');x.dataset.act='nav:'+p;document.querySelector('#workflow-main').append(x);x.click()},route);await idle();
  if(!await pick().count())continue;
  await pick().selectOption(A.id).catch(()=>{});await idle();if(!await pick().count())continue;const want=await text();
  late=true;asked=false;await pick().selectOption(B.id).catch(()=>{});await page.waitForTimeout(30);if(await pick().count()&&await pick().isEnabled())await pick().selectOption(A.id).catch(()=>{});await page.waitForTimeout(580);await idle();late=false;
  if(!asked)continue;done.push(route);const got=await page.evaluate(()=>document.body.innerText);
  // A screen that locks its picker while it reads may show B's answer, but only under B's name.
  const now=await pick().count()?await pick().inputValue():'';if(got.includes(MARK)&&now!==B.id)wrong.push(route+': late answer shown');else if(now===A.id&&await text()!==want)wrong.push(route+': different screen');else if(!now)wrong.push(route+': picker lost');
 }
 t.diagnostic(done.length+' screens checked');assert.deepEqual(wrong,[]);assert(done.length>5);
});
