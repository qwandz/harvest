// Opens every accountant screen from its address, on phone and laptop sizes.
// Each size runs in its own process. A screen fails on a script error, horizontal overflow or a load that never ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
import {fakePublicSources} from '../support/public-sources.js';
import {DASHBOARD_NAV} from '../../src/workspace-navigation.js';
const routes=[...new Set(['home','all-tools','accountant-control','platform',...DASHBOARD_NAV.map(x=>x[0])])];
export const sweep=(name,port)=>test('all '+routes.length+' accountant screens open · '+name,async t=>{
 const size=SIZES[name];fakePublicSources(t);
 const b=await openBrowser(t,{port}),problems=[];let next=0;
 const visit=async()=>{
  const page=await b.page('owner',size);page.on('dialog',d=>d.accept());
  while(next<routes.length){
   const route=routes[next++],before=b.errors.length;
   try{
    await page.goto('about:blank');await page.goto(b.origin+'/#view='+route);
    await page.locator('main :is(h1,h2):visible').first().waitFor();
    await page.waitForFunction(()=>!document.querySelector('.module-loading'));
    await page.waitForLoadState('networkidle');
    if(await page.locator('.boot').count())problems.push(route+': boot screen');
    const text=(await page.locator('main').innerText()).trim();if(text.length<80)problems.push(route+': nearly empty');
    if(/\b(undefined|NaN|\[object Object\])\b/.test(text))problems.push(route+': raw value on screen');
    // One screen, one main action. Tabs that show the current choice are not actions.
    const main=await page.evaluate(()=>[...(document.querySelector('#workflow-main')||document.querySelector('main')).querySelectorAll('.btn:not(.secondary)')].filter(e=>e.checkVisibility()&&!e.closest('details:not([open]) > :not(summary),[role=tablist],[data-tabs]')&&!e.matches('[aria-pressed],[aria-current],[aria-selected]')).map(e=>e.innerText.trim()));
    if(main.length>1)problems.push(route+': several main actions: '+main.join(' | '));
    await b.noOverflow(page);await b.shot(page,name+'-'+route);
    // Folded sections count too: nothing may spill out of its button once they are open.
    await b.openFolds(page);const out=await b.spills(page);if(out.length)problems.push(route+': '+out.join(' | '));
   }catch(e){problems.push(route+': '+String(e.message).split('\n')[0])}
   if(b.errors.length>before)problems.push(route+': '+b.errors.slice(before).join(' | '));
  }
 };
 await Promise.all([visit(),visit(),visit()]);
 assert.deepEqual(problems,[]);
});
