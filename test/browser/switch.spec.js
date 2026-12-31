// Every screen with a firm picker: A, B, A on a slow connection ends exactly like A alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
import {WORKSPACE_SECTIONS} from '../../src/workspace-navigation.js';
const routes=WORKSPACE_SECTIONS.flatMap(g=>g.items.map(i=>i[0])),SHARDS=3;
for(let n=0;n<SHARDS;n++)test('fast firm switching, part '+(n+1),{timeout:170000},async t=>{
 const b=await openBrowser(t,{port:8180+n}),page=await b.page('owner',SIZES.desktop),[A,,B]=b.seed.clients,done=[],wrong=[];let slow=0,open=0;
 page.on('request',r=>{if(r.url().includes('/api/'))open++});for(const e of ['requestfinished','requestfailed'])page.on(e,r=>{if(r.url().includes('/api/'))open--});
 const idle=async()=>{let quiet=0;for(let i=0;i<60&&quiet<3;i++){await page.waitForTimeout(40);quiet=open?0:quiet+1}};
 await page.route('**/api/**',async r=>{if(r.request().method()==='GET'&&slow>0){const wait=slow;slow=Math.max(0,slow-300);await new Promise(f=>setTimeout(f,wait))}await r.continue().catch(()=>{})});
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 const pick=()=>page.locator('main select:visible, #workflow-main select:visible').filter({has:page.locator('option[value="'+A.id+'"]')}).first();
 const text=()=>page.evaluate(()=>document.querySelector('#workflow-main').innerText.replace(/\s+/g,' '));
 for(const route of routes.filter((_,i)=>i%SHARDS===n)){
  await page.evaluate(p=>{const x=document.createElement('button');x.dataset.act='nav:'+p;document.querySelector('#workflow-main').append(x);x.click()},route);await idle();
  if(!await pick().count())continue;
  await pick().selectOption(A.id).catch(()=>{});await idle();if(!await pick().count())continue;const want=await text();
  slow=700;await pick().selectOption(B.id).catch(()=>{});if(await pick().count())await pick().selectOption(A.id).catch(()=>{});await page.waitForTimeout(60);await idle();slow=0;
  if(!await pick().count()){wrong.push(route+': picker lost');continue}
  const got=await text();done.push(route);if(got!==want||await pick().inputValue()!==A.id)wrong.push(route+': '+(await pick().inputValue()===A.id?'text differs':'other firm'));
 }
 t.diagnostic(done.length+' screens checked');assert.deepEqual(wrong,[]);assert(done.length>10);
});
